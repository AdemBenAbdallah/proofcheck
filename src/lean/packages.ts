import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CouldNotCheckError } from '../errors.js';
import { runUntrusted } from '../sandbox.js';
import { collectProjectLeanFiles } from './scanner.js';
import { getLeanEnv, getSafeTmpDir, leanModuleName, readPinnedToolchain, runProcess, whichBinary } from './toolchain.js';

/**
 * Official library packages (Mathlib, Batteries, ...) in a workspace that proofcheck owns.
 *
 * A project brings its own `.lake/packages`, and nothing in there can be believed: the
 * folder called mathlib can hold any code, under any commit, with any compiled files,
 * and a manifest that calls it official. So proofcheck downloads the official packages
 * itself, accepts only commits that are part of the official repository's history,
 * compiles or fetches them in a folder where no code of the proof ever runs, and uses
 * that copy, read-only, in place of the project's.
 */

const OFFICIAL_URL =
  /^https:\/\/github\.com\/(leanprover-community|leanprover)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

export interface ManifestPackage {
  name?: string;
  type?: string;
  url?: string;
  rev?: string;
  subDir?: string | null;
  /** Folder of a local ("path") dependency */
  dir?: string;
  scope?: string;
  configFile?: string;
}

export interface OfficialPackage {
  name: string;
  url: string;
  rev: string;
  scope: string;
}

export interface PackageSet {
  /** Official packages, by name, and where our own copy is */
  official: Map<string, string>;
  /** Human-readable notes on packages that were NOT trusted, and why */
  rejected: string[];
}

export function readManifest(projectDir: string): { packagesDir: string; packages: ManifestPackage[] } | null {
  const file = path.join(projectDir, 'lake-manifest.json');
  if (!fs.existsSync(file)) return null;
  try {
    const m = JSON.parse(fs.readFileSync(file, 'utf8')) as { packagesDir?: string; packages?: ManifestPackage[] };
    const packages = Array.isArray(m.packages) ? m.packages : [];
    return {
      packagesDir: m.packagesDir ?? '.lake/packages',
      // Lake writes a name like doc-gen4 as «doc-gen4», and keeps it in a folder doc-gen4
      packages: packages.map((p) => ({ ...p, name: p.name?.replace(/[«»]/g, '') })),
    };
  } catch {
    return null;
  }
}

/** Split the manifest into packages that claim to be official and the rest. */
export function claimedOfficial(packages: ManifestPackage[]): { claimed: OfficialPackage[]; rejected: string[] } {
  const claimed: OfficialPackage[] = [];
  const rejected: string[] = [];
  for (const pkg of packages) {
    const name = pkg.name ?? '(unnamed)';
    const repo = pkg.url?.match(OFFICIAL_URL);
    if (pkg.type !== 'git') rejected.push(`${name}: a local "${pkg.type}" dependency, treated as part of the proof`);
    else if (!repo) {
      rejected.push(`${name}: fetched from ${pkg.url ?? 'an unknown URL'}, not an official leanprover(-community) repository`);
    } else if (!/^[0-9a-f]{40}$/.test(pkg.rev ?? '') || !/^[A-Za-z0-9_-]+$/.test(name) || pkg.subDir) {
      rejected.push(`${name}: its entry in lake-manifest.json is not a plain pinned commit`);
    } else {
      claimed.push({
        name,
        url: `https://github.com/${repo[1]}/${repo[2]}`,
        rev: pkg.rev!,
        scope: /^[A-Za-z0-9_-]*$/.test(pkg.scope ?? '') ? (pkg.scope ?? '') : '',
      });
    }
  }
  return { claimed, rejected };
}

async function git(args: string[], timeoutMs = 600_000) {
  const bin = whichBinary('git');
  if (!bin) throw new CouldNotCheckError('git is not installed. proofcheck needs it to download the official Lean packages.');
  return runProcess(
    bin,
    ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', ...args],
    { timeoutMs, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: undefined } },
  );
}

/**
 * Whether `rev` is part of the repository's main branch or tags.
 * Asking git for the commit directly would not do: GitHub serves the commits of every
 * fork under the official address.
 */
export async function isInHistory(repoDir: string, rev: string): Promise<boolean> {
  const res = await git(['-C', repoDir, 'rev-list', 'refs/remotes/origin/HEAD', '--tags']);
  return res.code === 0 && res.stdout.split('\n').includes(rev);
}

/** Download one package at its pinned commit. False when the commit is not an official one. */
async function fetchPackage(pkg: OfficialPackage, dir: string): Promise<boolean> {
  if (fs.existsSync(dir)) return true;
  const tmp = `${dir}.part`;
  fs.rmSync(tmp, { recursive: true, force: true });
  // History without the files of every version: small and quick, even for Mathlib
  const clone = await git(['clone', '--quiet', '--filter=tree:0', '--no-checkout', pkg.url, tmp]);
  if (clone.code !== 0) {
    throw new CouldNotCheckError(
      `Could not download ${pkg.name} from ${pkg.url}, so this proof was not checked: ${clone.stderr.trim().slice(0, 300)}`,
    );
  }
  if (!(await isInHistory(tmp, pkg.rev))) {
    fs.rmSync(tmp, { recursive: true, force: true });
    return false;
  }
  const checkout = await git(['-C', tmp, 'checkout', '--quiet', '--detach', pkg.rev]);
  if (checkout.code !== 0) {
    throw new CouldNotCheckError(
      `Could not download ${pkg.name} at commit ${pkg.rev.slice(0, 12)}: ${checkout.stderr.trim().slice(0, 300)}`,
    );
  }
  fs.renameSync(tmp, dir);
  return true;
}

/** Module names imported by Lean source text. */
export function importedModules(source: string): string[] {
  const out: string[] = [];
  for (const line of source.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:public\s+)?(?:meta\s+)?import\s+(?:all\s+)?([^\s-][^\s]*)/);
    if (m) out.push(m[1].replace(/[«»]/g, ''));
  }
  return out;
}

/** The project's folder for packages. A manifest may not point it outside the project. */
export function packagesDirOf(projectDir: string, packagesDir: string): string {
  const root = fs.realpathSync(projectDir);
  const dir = path.resolve(root, packagesDir);
  let existing = dir;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  if (!dir.startsWith(root + path.sep) || !(fs.realpathSync(existing) + path.sep).startsWith(root + path.sep)) {
    throw new CouldNotCheckError(`The project keeps its packages outside its own folder (${packagesDir}), which proofcheck does not allow.`);
  }
  return dir;
}

/** Download packages from elsewhere that the project pins but does not have yet. They stay part of the proof. */
export async function fetchOtherPackages(
  projectDir: string,
  onProgress?: (stage: string, detail: string) => void,
): Promise<void> {
  const manifest = readManifest(projectDir);
  if (!manifest || manifest.packages.length === 0) return;
  const dir = packagesDirOf(projectDir, manifest.packagesDir);
  const official = new Set(claimedOfficial(manifest.packages).claimed.map((p) => p.name));
  for (const pkg of manifest.packages) {
    const { name, url, rev } = pkg;
    if (!name || official.has(name) || pkg.type !== 'git') continue;
    if (!/^[A-Za-z0-9_-]+$/.test(name) || !/^https:\/\//.test(url ?? '') || !/^[0-9a-f]{40}$/.test(rev ?? '')) continue;
    const target = path.join(dir, name);
    if (fs.existsSync(target)) continue;
    onProgress?.('lean-packages', `Downloading ${name} from ${url}...`);
    fs.mkdirSync(dir, { recursive: true });
    // Under another name until it is complete: a second run, or one that was stopped
    // halfway, must never find half a package
    const part = fs.mkdtempSync(path.join(dir, `.${name}-`));
    try {
      const clone = await git(['clone', '--quiet', '--no-checkout', url!, part]);
      const checkout = clone.code === 0 ? await git(['-C', part, 'checkout', '--quiet', '--detach', rev!]) : clone;
      if (checkout.code !== 0) {
        throw new CouldNotCheckError(`Could not download the package ${name} from ${url}: ${checkout.stderr.trim().slice(0, 300)}`);
      }
      if (!fs.existsSync(target)) fs.renameSync(part, target);
    } finally {
      fs.rmSync(part, { recursive: true, force: true });
    }
  }
}

/**
 * Whether a folder outside the project belongs to it: both lie in one git repository, like
 * `lean/` and `formal/` of the same paper. A downloaded project could otherwise name any
 * folder next to it, and its code could read that.
 */
export function sameRepository(projectDir: string, other: string): boolean {
  const project = fs.realpathSync(projectDir);
  const target = fs.realpathSync(other);
  if (target.startsWith(project + path.sep)) return true;
  // A .git in the project itself does not count: what lies outside is not part of it
  if (fs.existsSync(path.join(project, '.git')) || fs.existsSync(path.join(target, '.git'))) return false;
  for (let dir = path.dirname(project); dir !== path.dirname(dir) && dir !== fs.realpathSync(os.homedir()); dir = path.dirname(dir)) {
    if (!fs.existsSync(path.join(dir, '.git'))) continue;
    const inside = path.relative(dir, target);
    return !inside.startsWith('..') && !inside.split(path.sep).some((part) => part.startsWith('.'));
  }
  return false;
}

/**
 * Folders of the local ("path") packages the project uses. Their files are shown to the
 * build, so like a `srcDir` they may only be in the project or next to it in the same repository.
 */
export function pathPackages(projectDir: string): string[] {
  const out: string[] = [];
  const real = (p: string) => (fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p)) + path.sep;
  const around = real(path.dirname(path.resolve(projectDir)));
  for (const pkg of readManifest(projectDir)?.packages ?? []) {
    if (pkg.type !== 'path' || !pkg.dir) continue;
    const dir = path.resolve(projectDir, pkg.dir);
    const isPackage = ['lakefile.toml', 'lakefile.lean'].some((f) => fs.existsSync(path.join(dir, f)));
    if (!isPackage || real(dir) === around || !real(dir).startsWith(around) || !real(path.join(dir, '.lake')).startsWith(around) || !sameRepository(projectDir, dir)) {
      throw new CouldNotCheckError(
        `The project uses the local package ${pkg.name ?? ''} in ${pkg.dir}. proofcheck only reads such packages inside the project, or next to it in the same git repository, so this proof was not checked.`,
      );
    }
    out.push(dir);
  }
  return out;
}

/** Lean files of the packages that are part of the proof. */
export function otherPackageFiles(projectDir: string): string[] {
  const manifest = readManifest(projectDir);
  if (!manifest) return [];
  const official = new Set(claimedOfficial(manifest.packages).claimed.map((p) => p.name));
  return manifest.packages
    .filter((p) => /^[A-Za-z0-9_-]+$/.test(p.name ?? '') && !official.has(p.name!) && p.type === 'git')
    .flatMap((p) => collectProjectLeanFiles(path.resolve(projectDir, manifest.packagesDir, p.name!)));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const LOCK_BEAT_MS = 5_000;
const LOCK_STALE_MS = 30_000;

/**
 * Only one proofcheck at a time prepares a workspace; the others wait for it. The one at
 * work renews the lock file all the time, so a lock that was left behind is soon noticed.
 */
export async function withLock<T>(
  dir: string,
  onProgress: ((stage: string, detail: string) => void) | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  const lock = `${dir}.lock`;
  for (let waited = false; ; waited = true) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    if (!waited) onProgress?.('lean-packages', 'Waiting for another proofcheck that works on the same files...');
    const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > LOCK_STALE_MS) fs.rmSync(lock, { force: true });
    else await sleep(500);
  }
  const beat = setInterval(() => {
    try {
      fs.utimesSync(lock, new Date(), new Date());
    } catch {
      // gone; nothing to renew
    }
  }, LOCK_BEAT_MS);
  const onSignal = (signal: NodeJS.Signals) => {
    fs.rmSync(lock, { force: true });
    for (const s of ['SIGINT', 'SIGTERM'] as const) process.off(s, onSignal);
    process.kill(process.pid, signal);
  };
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, onSignal);
  try {
    return await fn();
  } finally {
    for (const s of ['SIGINT', 'SIGTERM'] as const) process.off(s, onSignal);
    clearInterval(beat);
    fs.rmSync(lock, { force: true });
  }
}

/** Where the workspaces live: next to proofcheck's other files, and reused between runs. */
export function packagesRoot(): string {
  return path.join(path.dirname(getSafeTmpDir()), 'packages');
}

/**
 * Get our own copy of the official packages a project pins, with the modules that
 * `sources` import compiled.
 */
export async function prepareOfficialPackages(
  projectDir: string,
  toolchain: string,
  sources: () => string[],
  onProgress?: (stage: string, detail: string) => void,
  /** Whether the project has this package itself, asked when it is not the official one */
  hasPackage?: (name: string) => boolean,
): Promise<PackageSet> {
  const manifest = readManifest(projectDir);
  const official = new Map<string, string>();
  if (!manifest) {
    const broken = fs.existsSync(path.join(projectDir, 'lake-manifest.json'));
    return { official, rejected: broken ? ['lake-manifest.json could not be read; no package is trusted'] : [] };
  }
  const { claimed, rejected } = claimedOfficial(manifest.packages);
  if (claimed.length === 0) return { official, rejected };

  claimed.sort((a, b) => a.name.localeCompare(b.name));
  const key = crypto.createHash('sha256').update(JSON.stringify([toolchain, claimed])).digest('hex').slice(0, 20);
  const ws = path.join(packagesRoot(), key);
  fs.mkdirSync(ws, { recursive: true });

  await withLock(ws, onProgress, async () => {
    const pkgDir = (name: string) => path.join(ws, '.lake', 'packages', name);
    const accepted: OfficialPackage[] = [];
    fs.mkdirSync(path.join(ws, '.lake', 'packages'), { recursive: true });
    onProgress?.('lean-packages', `Official packages: ${claimed.map((p) => p.name).join(', ')} (downloaded once per version)`);
    for (const pkg of claimed) {
      if (await fetchPackage(pkg, pkgDir(pkg.name))) accepted.push(pkg);
      else if (!(hasPackage ? hasPackage(pkg.name) : fs.existsSync(path.resolve(projectDir, manifest.packagesDir, pkg.name)))) {
        throw new CouldNotCheckError(
          `The project pins ${pkg.name} at commit ${pkg.rev.slice(0, 12)}, which is not part of the main branch or a release of ${pkg.url}, and does not include it. So this proof was not checked.`,
        );
      } else {
        rejected.push(
          `${pkg.name}: commit ${pkg.rev.slice(0, 12)} is not part of the main branch or a release of ${pkg.url}, so it is not the official package`,
        );
      }
    }
    if (accepted.length === 0) {
      fs.rmSync(ws, { recursive: true, force: true });
      return;
    }

    const configFile = (name: string) =>
      fs.existsSync(path.join(pkgDir(name), 'lakefile.lean')) ? 'lakefile.lean' : 'lakefile.toml';
    fs.writeFileSync(path.join(ws, 'lean-toolchain'), `${toolchain}\n`);
    fs.writeFileSync(
      path.join(ws, 'lakefile.toml'),
      `name = "proofcheck_packages"\n${accepted
        .map((p) => `\n[[require]]\nname = "${p.name}"\n${p.scope ? `scope = "${p.scope}"\n` : ''}git = "${p.url}"\nrev = "${p.rev}"\n`)
        .join('')}`,
    );
    fs.writeFileSync(
      path.join(ws, 'lake-manifest.json'),
      JSON.stringify(
        {
          version: '1.1.0',
          packagesDir: '.lake/packages',
          packages: accepted.map((p) => ({
            url: p.url,
            type: 'git',
            subDir: null,
            scope: p.scope,
            rev: p.rev,
            name: leanModuleName(p.name),
            manifestFile: 'lake-manifest.json',
            inputRev: p.rev,
            inherited: false,
            configFile: configFile(p.name),
          })),
          name: 'proofcheck_packages',
          lakeDir: '.lake',
        },
        null,
        1,
      ),
    );

    // Only what the proof imports: all of Mathlib would be several GB
    const wanted = new Map<string, string>();
    for (const source of sources()) {
      for (const mod of importedModules(source)) {
        const rel = `${mod.split('.').join(path.sep)}.lean`;
        const owner = accepted.find((p) => fs.existsSync(path.join(pkgDir(p.name), rel)));
        if (owner) wanted.set(mod, owner.name);
      }
    }
    await compileModules(ws, wanted, onProgress);
    // Lake wants this folder in every package, also when none of its modules is used, and
    // cannot make it once our copy is mounted read-only
    for (const p of accepted) fs.mkdirSync(path.join(pkgDir(p.name), '.lake'), { recursive: true });
    for (const p of accepted) official.set(p.name, fs.realpathSync(pkgDir(p.name)));
  });
  return { official, rejected };
}

async function compileModules(
  ws: string,
  wanted: Map<string, string>,
  onProgress?: (stage: string, detail: string) => void,
): Promise<void> {
  const done = path.join(ws, 'compiled.json');
  const before = new Set<string>(fs.existsSync(done) ? (JSON.parse(fs.readFileSync(done, 'utf8')) as string[]) : []);
  const missing = Array.from(wanted.keys()).filter((m) => !before.has(m)).sort();
  if (missing.length === 0) return;
  const lake = whichBinary('lake');
  if (!lake) throw new CouldNotCheckError('Lake is not installed.');
  const env = { ...getLeanEnv(), ELAN_TOOLCHAIN: readPinnedToolchain(ws) ?? undefined };

  const targets = missing.map((m) => `+${leanModuleName(m)}`);
  const upToDate = await runUntrusted(lake, ['build', '--no-build', ...targets], {
    cwd: ws,
    env,
    official: true,
    writable: [ws],
    timeoutMs: 600_000,
  });
  let cacheOutput = '';
  const fromMathlib = missing.filter((m) => wanted.get(m) === 'mathlib');
  if (upToDate.code !== 0 && fromMathlib.length > 0) {
    onProgress?.('lean-cache', 'Fetching compiled Mathlib files with `lake exe cache get`...');
    // The only step with a network. No file of the proof is in reach here.
    const res = await runUntrusted(lake, ['exe', 'cache', 'get', ...fromMathlib], {
      cwd: ws,
      env,
      network: true,
      official: true,
      writable: [ws, path.join(os.homedir(), '.cache', 'mathlib')],
      timeoutMs: 1_800_000,
    });
    if (res.code !== 0) cacheOutput = `${res.stdout}\n${res.stderr}`.trim();
  }
  if (upToDate.code !== 0) {
    onProgress?.('lean-packages', `Compiling what was not ready yet (${missing.length} imported module(s))...`);
  }
  const build = upToDate.code === 0 ? upToDate : await runUntrusted(lake, ['build', ...targets], {
    cwd: ws,
    env,
    official: true,
    writable: [ws],
    timeoutMs: 3_600_000,
  });
  if (build.code !== 0) {
    const out = `${build.stdout}\n${build.stderr}`.trim();
    throw new CouldNotCheckError(
      `The official packages could not be prepared, so this proof was not checked.\n${(cacheOutput || out).slice(-800)}`,
    );
  }
  fs.writeFileSync(done, JSON.stringify([...before, ...missing].sort()));
}
