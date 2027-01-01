import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ToolchainStatus {
  elanPath: string | null;
  leanPath: string | null;
  lakePath: string | null;
  leancheckerPath: string | null;
  bwrapPath: string | null;
  leanVersion: string | null;
  hasLakeComparator: boolean;
  hasLakeCheck: boolean;
}

export function whichBinary(name: string, extraDirs: string[] = []): string | null {
  const pathEnv = process.env.PATH ?? '';
  const dirs = [
    ...extraDirs,
    path.join(os.homedir(), '.elan', 'bin'),
    ...pathEnv.split(path.delimiter).filter(Boolean),
  ];
  for (const dir of dirs) {
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // keep searching
    }
  }
  return null;
}

export function getLeanEnv(): NodeJS.ProcessEnv {
  const elanBin = path.join(os.homedir(), '.elan', 'bin');
  const curPath = process.env.PATH ?? '';
  const nextPath = curPath.includes(elanBin)
    ? curPath
    : `${elanBin}${path.delimiter}${curPath}`;
  return {
    ...process.env,
    PATH: nextPath,
  };
}

export function getSafeTmpDir(): string {
  const dir = path.join(os.homedir(), '.cache', 'proofcheck', 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** An official Lean release. Anything else (a fork, a pull request build, a folder) is a stranger's program. */
const OFFICIAL_TOOLCHAIN =
  /^(?:leanprover\/lean4(?:-nightly)?:)?(?:stable|beta|nightly|nightly-\d{4}-\d{2}-\d{2}(?:-rev\d+)?|v?\d+\.\d+\.\d+(?:-rc\d+)?)$/;

/**
 * elan picks the Lean version from the nearest `lean-toolchain` file, looking upwards
 * from the folder it is started in. That file can name a fork on GitHub, which elan
 * downloads and runs, or a folder inside the project. Returns what is wrong, or null.
 */
export function toolchainProblem(startDir: string): string | null {
  for (let dir = path.resolve(startDir); ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'lean-toolchain');
    if (fs.existsSync(file)) {
      // Never follow a link: it could show a private file to the proof
      if (fs.lstatSync(file).isSymbolicLink()) return `${file} is a link to another file`;
      const name = fs.readFileSync(file, 'utf8').trim();
      if (!OFFICIAL_TOOLCHAIN.test(name)) {
        return `${file} asks for ${JSON.stringify(name.slice(0, 80))}, which is not an official Lean release`;
      }
      // elan tries the name as a folder first
      if (fs.existsSync(path.join(dir, name))) {
        return `${path.join(dir, name)} would be run in place of the official Lean release with that name`;
      }
      return null;
    }
    if (fs.existsSync(path.join(dir, 'leanpkg.toml'))) {
      return `${path.join(dir, 'leanpkg.toml')} is the old Lean 3 project format`;
    }
    if (path.dirname(dir) === dir) return null;
  }
}

/** The project's Lean version as an explicit setting, so elan never reads the project's files. */
export function pinnedToolchainFor(startDir: string): NodeJS.ProcessEnv {
  for (let dir = path.resolve(startDir); ; dir = path.dirname(dir)) {
    const name = readPinnedToolchain(dir);
    if (name) return OFFICIAL_TOOLCHAIN.test(name) ? { ELAN_TOOLCHAIN: name } : {};
    if (path.dirname(dir) === dir) return {};
  }
}

/** A folder with nothing from any project in it, to start Lean programs in outside the sandbox. */
export function neutralDir(): string {
  const dir = path.join(getSafeTmpDir(), 'empty');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function detectToolchain(projectDir?: string): ToolchainStatus {
  const env = { ...getLeanEnv(), ...(projectDir ? pinnedToolchainFor(projectDir) : {}) };
  const cwd = neutralDir();
  const elanPath = whichBinary('elan');
  const leanPath = whichBinary('lean');
  const lakePath = whichBinary('lake');
  const bwrapPath = whichBinary('bwrap');

  let leanVersion: string | null = null;
  let leancheckerPath: string | null = null;
  let hasLakeComparator = false;
  let hasLakeCheck = false;

  if (leanPath) {
    try {
      leanVersion = execFileSync(leanPath, ['--version'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 10_000,
      }).trim();
    } catch {
      leanVersion = null;
    }
  }

  if (elanPath) {
    try {
      const actualLean = execFileSync(elanPath, ['which', 'lean'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 10_000,
      }).trim();
      const tcBinDir = path.dirname(actualLean);
      leancheckerPath =
        whichBinary('leanchecker', [tcBinDir]) ??
        whichBinary('lean4checker', [tcBinDir]);
    } catch {
      leancheckerPath = whichBinary('leanchecker') ?? whichBinary('lean4checker');
    }
  } else {
    leancheckerPath = whichBinary('leanchecker') ?? whichBinary('lean4checker');
  }

  if (lakePath) {
    try {
      const help = execFileSync(lakePath, ['--help'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 10_000,
      });
      hasLakeComparator = /\bcomparator\b/.test(help);
      hasLakeCheck = /\bcheck\b/.test(help);
    } catch {
      // ignore
    }
  }

  return {
    elanPath,
    leanPath,
    lakePath,
    leancheckerPath,
    bwrapPath,
    leanVersion,
    hasLakeComparator,
    hasLakeCheck,
  };
}

export function readPinnedToolchain(projectDir: string): string | null {
  const tcFile = path.join(projectDir, 'lean-toolchain');
  if (fs.existsSync(tcFile)) {
    const content = fs.readFileSync(tcFile, 'utf8').trim();
    return content || null;
  }
  return null;
}

/** True if the project gets Mathlib as a package (a folder of its own called `Mathlib` does not count). */
export function projectUsesMathlib(projectDir: string): boolean {
  const manifest = path.join(projectDir, 'lake-manifest.json');
  if (fs.existsSync(manifest)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifest, 'utf8')) as {
        name?: string;
        packages?: Array<{ name?: string }>;
      };
      return m.name === 'mathlib' || (m.packages ?? []).some((p) => p.name === 'mathlib');
    } catch {
      // fall through to the lakefile
    }
  }
  for (const name of ['lakefile.lean', 'lakefile.toml']) {
    const full = path.join(projectDir, name);
    if (fs.existsSync(full)) {
      const content = fs.readFileSync(full, 'utf8');
      if (/\brequire\b/.test(content) && /\bmathlib\b/i.test(content)) return true;
    }
  }
  return false;
}

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** A program that prints more than this is stopped. */
const MAX_OUTPUT_CHARS = 64 * 1024 * 1024;

export function runProcess(
  cmd: string,
  args: string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    stdin?: string;
    timeoutMs?: number;
  } = {},
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd,
      env: options.env ?? getLeanEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer =
      options.timeoutMs && options.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill('SIGTERM');
            setTimeout(() => {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
            }, 2000);
          }, options.timeoutMs)
        : null;

    // Decode as one stream: a character like ∀ can be split over two chunks
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let tooMuch = false;
    const stopIfTooMuch = () => {
      if (tooMuch || stdout.length + stderr.length <= MAX_OUTPUT_CHARS) return;
      tooMuch = true;
      child.kill('SIGKILL');
    };
    child.stdout.on('data', (chunk: string) => {
      if (!tooMuch) stdout += chunk;
      stopIfTooMuch();
    });
    child.stderr.on('data', (chunk: string) => {
      if (!tooMuch) stderr += chunk;
      stopIfTooMuch();
    });
    // A program may exit without reading its input; its exit code tells the rest
    child.stdin.on('error', () => {});

    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      resolve({
        code: 127,
        stdout,
        stderr: stderr + (err?.message ? `\n${err.message}` : ''),
        timedOut,
      });
    });

    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({
        code: timedOut ? 124 : (code ?? 1),
        stdout,
        stderr: tooMuch ? `${stderr}\nStopped: it printed more than ${MAX_OUTPUT_CHARS / 1024 / 1024} MB.` : stderr,
        timedOut,
      });
    });

    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

export async function ensureMathlibCache(
  projectDir: string,
  onProgress?: (stage: string, detail: string) => void,
): Promise<{ attempted: boolean; ok: boolean; output: string }> {
  if (!projectUsesMathlib(projectDir)) {
    return { attempted: false, ok: true, output: '' };
  }
  if (fs.existsSync(path.join(projectDir, '.lake', 'packages', 'mathlib', '.lake', 'build', 'lib', 'lean', 'Mathlib.olean'))) {
    return { attempted: false, ok: true, output: 'Mathlib is already built' };
  }
  const lakePath = whichBinary('lake');
  if (!lakePath) {
    return { attempted: false, ok: false, output: 'lake not found on PATH' };
  }
  // This is the only step with the network on, so none of the project's own code may run in it
  const { networkStepProblem } = await import('./trust.js');
  const problem = await networkStepProblem(projectDir);
  if (problem) {
    const { isSandboxDisabled, UnsafeProjectError } = await import('../sandbox.js');
    if (!isSandboxDisabled()) {
      throw new UnsafeProjectError(
        `This project still needs Mathlib's ready-made files, but proofcheck won't give it the network: ${problem}. ` +
          'If you trust the project, run `lake exe cache get` in it yourself and try again. ' +
          "If you don't, copy only its .lean files into a project of your own.",
      );
    }
  }
  onProgress?.('lean-cache', 'Fetching cached Mathlib build via `lake exe cache get`...');
  const { runUntrusted } = await import('../sandbox.js');
  const res = await runUntrusted(lakePath, ['exe', 'cache', 'get'], {
    cwd: projectDir,
    network: true,
    writable: [projectDir, path.join(os.homedir(), '.cache', 'mathlib')],
    timeoutMs: 300_000,
  });
  return {
    attempted: true,
    ok: res.code === 0,
    output: (res.stdout + '\n' + res.stderr).trim(),
  };
}

export function formatGuidedLeanSetup(status: ToolchainStatus): string {
  const lines: string[] = [];
  lines.push('Lean 4 Toolchain Setup Guide');
  lines.push('============================');
  lines.push('');
  if (status.leanPath && status.lakePath) {
    lines.push(`✓ Lean detected: ${status.leanVersion ?? status.leanPath}`);
    lines.push(`✓ Lake detected: ${status.lakePath}`);
    lines.push(`✓ elan detected: ${status.elanPath ?? 'not found (recommended)'}`);
    lines.push(
      status.leancheckerPath
        ? `✓ leanchecker detected: ${status.leancheckerPath}`
        : '! leanchecker not detected in active toolchain (update to Lean >= 4.11 or install lean4checker)',
    );
    lines.push(
      status.hasLakeComparator
        ? `✓ lake comparator available (bwrap: ${status.bwrapPath ?? 'not installed'})`
        : '• lake comparator not built into this toolchain (proofcheck will use its built-in Lean MetaM comparator)',
    );
  } else {
    lines.push('✗ Lean 4 / elan is not installed on this machine.');
    lines.push('');
    lines.push('To verify Lean 4 proofs locally, install elan (the official Lean version manager):');
    lines.push('');
    lines.push('  macOS / Linux:');
    lines.push('    curl https://elan.lean-lang.org/elan-init.sh -sSf | sh');
    lines.push('');
    lines.push('  Windows (PowerShell):');
    lines.push('    Invoke-WebRequest -Uri https://elan.lean-lang.org/elan-init.ps1 -OutFile elan-init.ps1; .\\elan-init.ps1');
    lines.push('');
    lines.push('Then restart your shell (or add ~/.elan/bin to PATH) and re-run:');
    lines.push('    proofcheck setup-lean');
  }
  lines.push('');
  lines.push('Mathlib Projects:');
  lines.push('  When checking a Mathlib project, proofcheck automatically runs `lake exe cache get`');
  lines.push('  to download prebuilt Mathlib .olean caches instead of compiling from scratch.');
  return lines.join('\n');
}
