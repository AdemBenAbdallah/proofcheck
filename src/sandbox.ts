import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CouldNotCheckError } from './errors.js';
import { runProcess, whichBinary, type CommandResult } from './lean/toolchain.js';

/**
 * Sandbox for everything that runs code we did not write: building a Lean proof
 * (macros, `#eval`, `run_cmd`, `initialize` and `lakefile.lean` all execute at build
 * time), the Lean inspector that imports the proof, leanchecker, and the
 * AI-written Python counterexample search.
 *
 * Linux: bubblewrap. The whole filesystem is read-only, $HOME and /tmp are empty
 * throwaway tmpfs mounts (so ~/.ssh, browser profiles and tokens are invisible), and so is
 * everything else outside the system's own folders (other disks, /srv, /var, ...),
 * /run is empty too (so the code cannot talk to programs running on your computer,
 * such as the session D-Bus or Docker), environment variables are cut down to a short
 * list (so API keys are invisible), only the work folders listed in `writable` can be
 * written, and the network is off unless `network: true`.
 *
 * If no sandbox is available we refuse to run untrusted code, unless the user
 * explicitly opted out with `--no-sandbox` / PROOFCHECK_NO_SANDBOX=1.
 */

/** The project itself tries something that could reach outside the sandbox, so we do not run it. */
export class UnsafeProjectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeProjectError';
  }
}

export class SandboxUnavailableError extends Error {
  constructor() {
    super(
      'No sandbox is available, so proofcheck will not run this proof: building a Lean file runs the code inside it. ' +
        'Install bubblewrap (`bwrap`, Linux) to check proofs safely, or pass --no-sandbox (or set PROOFCHECK_NO_SANDBOX=1) ' +
        'only for proofs you trust.',
    );
    this.name = 'SandboxUnavailableError';
  }
}

/** What may be written to the empty home folder and the temporary folders, each. They live in memory. */
const TEMP_MB = Math.max(256, Math.min(2048, Math.floor(os.totalmem() / 1024 ** 2 / 16)));

let sandboxDisabled = process.env.PROOFCHECK_NO_SANDBOX === '1';

export function setSandboxDisabled(disabled: boolean): void {
  sandboxDisabled = disabled;
}

export function isSandboxDisabled(): boolean {
  return sandboxDisabled;
}

export function sandboxStatus(): { kind: 'bwrap' | 'none' | 'disabled'; detail: string } {
  if (sandboxDisabled) {
    return { kind: 'disabled', detail: 'Sandbox turned off by the user (--no-sandbox).' };
  }
  const bwrap = process.platform === 'linux' ? whichBinary('bwrap') : null;
  if (bwrap) {
    return {
      kind: 'bwrap',
      detail:
        'bubblewrap: read-only system, empty home folder, no network for the proof, only the work folder writable',
    };
  }
  return { kind: 'none', detail: 'no sandbox available (install bubblewrap)' };
}

function realDir(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

function accountHome(): string {
  try {
    return os.userInfo().homedir;
  } catch {
    return os.homedir();
  }
}

/** Folders directly under / that hold the system itself. Programs need them, and they hold no files of yours. */
const SYSTEM_FOLDERS = new Set([
  'bin', 'sbin', 'lib', 'lib32', 'lib64', 'libx32', 'usr', 'etc', 'opt', 'nix', 'gnu', 'snap',
  'sys', 'proc', 'dev', 'run', 'tmp',
]);

/** Other folders directly under /, such as /home, /mnt, /media, /srv, /var or a /data of your own. */
function otherTopFolders(): string[] {
  return fs
    .readdirSync('/', { withFileTypes: true })
    .filter((e) => e.isDirectory() && !SYSTEM_FOLDERS.has(e.name))
    .map((e) => `/${e.name}`);
}

/** Parts of the system that some Linux versions keep inside one of those other folders. */
function systemElsewhere(): string[] {
  return [
    ...['/opt', '/usr/local', '/etc/ssl/certs'].map(realDir),
    '/var/lib/ca-certificates',
    '/home/linuxbrew/.linuxbrew',
  ].filter((p) => !SYSTEM_FOLDERS.has(p.split('/')[1]));
}

/** Folders that are empty inside the sandbox, though they are part of every system. */
const isHiddenThere = (p: string) => {
  const top = p.split('/')[1];
  return top === 'tmp' || top === 'run' || !SYSTEM_FOLDERS.has(top);
};

const isIn = (p: string, dir: string) => p === dir || p.startsWith(dir.endsWith('/') ? dir : dir + path.sep);

let bwrapHasSize: boolean | undefined;
/** An empty folder in memory. It may not hold more than `mb`, where bubblewrap can limit that. */
function emptyFolder(dir: string, mb: number): string[] {
  if (bwrapHasSize === undefined) {
    const bwrap = whichBinary('bwrap');
    bwrapHasSize = Boolean(bwrap) && spawnSync(bwrap!, ['--help'], { encoding: 'utf8', timeout: 5_000 }).stdout?.includes('--size');
  }
  return [...(bwrapHasSize ? ['--size', String(mb * 1024 * 1024)] : []), '--tmpfs', dir];
}

/** Directories under $HOME the command itself needs to read (its install prefix). */
function programFolders(cmd: string, home: string, visible: string[]): { folders: string[]; args: string[] } {
  const folders: string[] = [];
  const args: string[] = [];
  const resolved = path.isAbsolute(cmd) ? cmd : whichBinary(cmd);
  if (!resolved) return { folders, args };
  const real = realDir(resolved);
  for (const file of new Set([real, resolved])) {
    const hidden = isIn(file, home) || isHiddenThere(file);
    if (!hidden || [...visible, ...folders].some((d) => isIn(file, d))) continue;
    const modules = file.indexOf('/node_modules/');
    const prefix = path.dirname(path.dirname(file));
    if (modules !== -1) {
      folders.push(file.slice(0, modules + '/node_modules'.length));
    } else if (path.basename(path.dirname(file)) === 'bin' && !isIn(home, prefix) && prefix !== path.join(home, '.local') && prefix.split('/').length > 2) {
      // the install prefix, e.g. ~/.local/share/mise/installs/python/3.13.1
      folders.push(prefix);
    } else if (file === real) {
      // ~/bin and ~/.local/bin: the folder above holds much more than this program
      args.push('--ro-bind-try', file, file);
    } else {
      args.push('--symlink', real, file);
    }
  }
  return { folders, args };
}

/**
 * Environment variables the proof's code may see. Everything else is dropped: a shell
 * often holds API keys and tokens, and the proof could print them into the report.
 */
const SANDBOX_ENV = new Set([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TERM', 'LANG', 'LANGUAGE', 'TZ', 'TMPDIR',
  'ELAN_HOME', 'ELAN_TOOLCHAIN',
  'LEAN_PATH', 'LEAN_SRC_PATH', 'LEAN_SYSROOT', 'LEAN_CC', 'LEAN_NUM_THREADS',
  'LAKE_HOME', 'LAKE_NO_CACHE', 'MATHLIB_CACHE_DIR', 'XDG_CACHE_HOME',
  'LD_LIBRARY_PATH', 'NIX_LD', 'NIX_LD_LIBRARY_PATH',
]);
/** Only needed by the one step that uses the network (fetching the Mathlib cache). */
const SANDBOX_NETWORK_ENV = new Set([
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'ALL_PROXY',
  'SSL_CERT_FILE', 'SSL_CERT_DIR', 'CURL_CA_BUNDLE', 'GIT_SSL_CAINFO', 'NIX_SSL_CERT_FILE',
]);

export function sandboxEnv(env: NodeJS.ProcessEnv, network = false): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (
      SANDBOX_ENV.has(name) ||
      name.startsWith('LC_') ||
      (network && SANDBOX_NETWORK_ENV.has(name.toUpperCase()))
    ) {
      out[name] = value;
    }
  }
  return out;
}

/**
 * Hide /run. Its sockets belong to programs outside the sandbox (session D-Bus,
 * Docker, ...). A read-only mount and no network do not stop code from connecting to
 * them, and some of them will start any program for the caller.
 */
function hideRunArgs(network: boolean): string[] {
  const out: string[] = [];
  for (const dir of new Set(['/run', realDir('/var/run')])) {
    if (fs.existsSync(dir)) out.push(...emptyFolder(dir, 1));
  }
  // NixOS keeps its programs here
  out.push('--ro-bind-try', '/run/current-system', '/run/current-system');
  if (network) {
    // /etc/resolv.conf is often a link into /run; without it, no name can be looked up
    const resolv = realDir('/etc/resolv.conf');
    if (resolv.startsWith('/run/')) out.push('--ro-bind-try', resolv, resolv);
  }
  return out;
}

export interface UntrustedRunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  stdin?: string;
  timeoutMs?: number;
  /** Folders the code may write to (created if missing). */
  writable?: string[];
  /** Extra folders it may read (the system's own folders are already readable). */
  readable?: string[];
  /** Allow network access (only for fetching the Mathlib cache). */
  network?: boolean;
  /** Folders inside a writable folder that must stay read-only (mounted last). */
  readOnlyInside?: string[];
  /** Folders to show at another place, read-only (mounted last). */
  mounts?: Array<{ from: string; to: string }>;
  /** Code from the official packages only: no limit on memory and disk */
  official?: boolean;
}

export function buildBwrapArgs(
  cmd: string,
  args: string[],
  options: UntrustedRunOptions,
): string[] {
  const home = os.homedir();
  // $HOME can point elsewhere (account switchers do that): hide the real home folder too
  const homes = new Set([home, accountHome()].filter((h) => h !== '/' && fs.existsSync(h)));
  const b: string[] = [
    '--ro-bind', '/', '/',
    '--dev', '/dev',
    ...emptyFolder('/dev/shm', TEMP_MB),
    '--proc', '/proc',
    ...emptyFolder('/tmp', TEMP_MB),
    ...hideRunArgs(options.network === true),
    ...otherTopFolders().flatMap((d) => emptyFolder(d, 1)),
    ...[...homes].flatMap((h) => emptyFolder(h, TEMP_MB)),
    ...systemElsewhere().flatMap((d) => ['--ro-bind-try', d, d]),
    '--unshare-pid',
    '--unshare-ipc',
    '--unshare-uts',
    '--die-with-parent',
    '--new-session',
  ];
  if (!options.network) b.push('--unshare-net');

  const shown = [path.join(home, '.elan'), ...(process.env.ELAN_HOME ? [process.env.ELAN_HOME] : []), ...(options.readable ?? [])];
  const program = programFolders(cmd, home, shown);
  const ro = new Set<string>([...shown, ...program.folders]);
  for (const r of ro) {
    b.push('--ro-bind-try', r, r);
    const real = realDir(r);
    if (real !== r) b.push('--ro-bind-try', real, real);
  }
  b.push(...program.args);
  for (const w of options.writable ?? []) {
    try {
      fs.mkdirSync(w, { recursive: true });
    } catch {
      // ignore
    }
    b.push('--bind', w, w);
    const real = realDir(w);
    if (real !== w) b.push('--bind', real, real);
  }
  for (const r of options.readOnlyInside ?? []) {
    if (fs.existsSync(r)) b.push('--ro-bind', r, r);
  }
  for (const m of options.mounts ?? []) b.push('--ro-bind', m.from, m.to);
  if (options.cwd) b.push('--chdir', options.cwd);
  b.push('--', cmd, ...args);
  return b;
}

/**
 * Run a command that executes untrusted code. Throws SandboxUnavailableError when
 * no sandbox exists and the user did not opt out.
 */
export async function runUntrusted(
  cmd: string,
  args: string[],
  options: UntrustedRunOptions = {},
): Promise<CommandResult> {
  const status = sandboxStatus();
  if (status.kind === 'none') {
    throw new SandboxUnavailableError();
  }
  const limitUse = options.official ? undefined : (options.writable ?? []);
  // Only the folders the caller names are visible/writable; temp files go to the
  // sandbox's own empty /tmp.
  const res =
    status.kind === 'disabled'
      ? await runProcess(cmd, args, { ...options, limitUse })
      : await runProcess(whichBinary('bwrap')!, buildBwrapArgs(cmd, args, options), {
          env: { ...sandboxEnv(options.env ?? process.env, options.network), TMPDIR: '/tmp' },
          stdin: options.stdin,
          timeoutMs: options.timeoutMs,
          limitUse,
        });
  if (res.stopped) throw new CouldNotCheckError(`The proof was stopped and not checked: it ${res.stopped}.`);
  return res;
}

/**
 * Sandbox for the AI CLIs that have file-reading tools (codex, gemini, opencode).
 * A written proof can ask the reviewer to read files and quote them; inside this
 * sandbox the home folder is empty except for the CLI's own install and config
 * folders, so there is nothing private to read. Network stays on: the CLI has to
 * reach its AI service. Claude is run with no tools at all, so it needs no sandbox.
 */
export function agentSandboxDirs(agent: 'codex' | 'gemini' | 'opencode'): {
  readable: string[];
  writable: string[];
} {
  const home = os.homedir();
  const h = (...p: string[]) => path.join(home, ...p);
  // Where CLIs and their runtimes are installed (no secrets in these)
  const readable = [
    h('.local', 'bin'),
    h('.local', 'share', 'mise'),
    h('.config', 'mise'),
    h('.config', 'nvm'),
    h('.nvm'),
    h('.bun'),
    h('.cache', '.bun'),
    h('.npm-global'),
    h('.local', 'state', 'omarchy', 'agent-accounts', 'bin'),
  ];
  const writable: string[] = [];
  if (agent === 'codex') {
    writable.push(process.env.CODEX_HOME ?? h('.codex'));
  } else if (agent === 'gemini') {
    writable.push(h('.gemini'));
  } else {
    writable.push(
      h('.config', 'opencode'),
      h('.local', 'share', 'opencode'),
      h('.local', 'state', 'opencode'),
      h('.cache', 'opencode'),
    );
  }
  return { readable, writable: writable.filter((d) => fs.existsSync(d)) };
}

export async function runAgentSandboxed(
  agent: 'codex' | 'gemini' | 'opencode',
  cmd: string,
  args: string[],
  options: { stdin?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv; writable?: string[] },
): Promise<CommandResult> {
  const status = sandboxStatus();
  const dirs = agentSandboxDirs(agent);
  // Always an empty folder: started in the proof's folder, the CLI would load settings from there
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'proofcheck-agent-'));
  try {
    if (status.kind !== 'bwrap' || process.env.PROOFCHECK_AGENT_SANDBOX === '0') {
      return await runProcess(cmd, args, { ...options, cwd: workDir });
    }
    const bwrap = whichBinary('bwrap')!;
    return await runProcess(
      bwrap,
      buildBwrapArgs(cmd, args, {
        cwd: workDir,
        network: true,
        readable: dirs.readable,
        writable: [
          workDir,
          ...dirs.writable,
          ...(agent === 'codex' && options.env?.CODEX_HOME ? [options.env.CODEX_HOME] : []),
          ...(options.writable ?? []),
        ],
      }),
      { env: options.env, stdin: options.stdin, timeoutMs: options.timeoutMs },
    );
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
