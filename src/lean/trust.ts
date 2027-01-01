import fs from 'node:fs';
import path from 'node:path';
import { getLeanEnv, neutralDir, pinnedToolchainFor, runProcess, whichBinary } from './toolchain.js';

/**
 * Decide which compiled Lean code is TRUSTED library code by where its .olean file
 * lives on disk, never by its module name. A proof that ships its own
 * `Mathlib/Data/Nat/Prime/Defs.lean` is local code like any other file, and its
 * definitions must be shown to the judges.
 *
 * Trusted roots:
 *  - the Lean toolchain itself (Init, Std, Lean, Lake)
 *  - Lake packages pinned in lake-manifest.json that are fetched from the official
 *    leanprover / leanprover-community GitHub organisations, checked out at exactly
 *    the pinned commit with no modified tracked files.
 */

const OFFICIAL_URL =
  /^https:\/\/github\.com\/(leanprover-community|leanprover)\/[A-Za-z0-9_.-]+?(\.git)?\/?$/;

export interface TrustedRoots {
  roots: string[];
  /** Human-readable notes on packages that were NOT trusted, and why. */
  rejectedPackages: string[];
}

function real(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

async function toolchainPrefix(projectDir: string): Promise<string | null> {
  const lean = whichBinary('lean');
  if (!lean) return null;
  // Started away from the project: elan would otherwise run whatever program the
  // project's `lean-toolchain` file points at, outside the sandbox.
  const res = await runProcess(lean, ['--print-prefix'], {
    cwd: neutralDir(),
    env: { ...getLeanEnv(), ...pinnedToolchainFor(projectDir) },
    timeoutMs: 60_000,
  });
  const out = res.stdout.trim().split(/\r?\n/).pop()?.trim();
  return res.code === 0 && out ? out : null;
}

function readGitHead(pkgDir: string): string | null {
  try {
    const head = fs.readFileSync(path.join(pkgDir, '.git', 'HEAD'), 'utf8').trim();
    if (/^[0-9a-f]{40}$/.test(head)) return head;
    const m = head.match(/^ref:\s*(\S+)/);
    if (!m) return null;
    const refFile = path.join(pkgDir, '.git', m[1]);
    if (fs.existsSync(refFile)) return fs.readFileSync(refFile, 'utf8').trim();
    const packed = path.join(pkgDir, '.git', 'packed-refs');
    if (fs.existsSync(packed)) {
      for (const line of fs.readFileSync(packed, 'utf8').split(/\r?\n/)) {
        const [sha, ref] = line.split(' ');
        if (ref === m[1]) return sha;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function trackedFilesClean(pkgDir: string): Promise<boolean> {
  const git = whichBinary('git');
  if (!git) return false;
  // Run git sandboxed and with every config hook that could execute code disabled
  // (a hostile package can set core.fsmonitor in its .git/config).
  const { runUntrusted } = await import('../sandbox.js');
  const res = await runUntrusted(
    git,
    [
      '-c', 'core.fsmonitor=false',
      '-c', 'core.hooksPath=/dev/null',
      '--no-optional-locks',
      '-C', pkgDir,
      'status', '--porcelain', '--untracked-files=no',
    ],
    { timeoutMs: 120_000, readable: [pkgDir] },
  );
  return res.code === 0 && res.stdout.trim() === '';
}

export async function computeTrustedRoots(projectDir: string): Promise<TrustedRoots> {
  const roots: string[] = [];
  const rejectedPackages: string[] = [];

  const prefix = await toolchainPrefix(projectDir);
  if (prefix) roots.push(real(prefix));

  const manifestPath = path.join(projectDir, 'lake-manifest.json');
  if (!fs.existsSync(manifestPath)) return { roots, rejectedPackages };

  let manifest: {
    packagesDir?: string;
    packages?: Array<{ name?: string; type?: string; url?: string; rev?: string; dir?: string }>;
  };
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    rejectedPackages.push('lake-manifest.json could not be parsed; no package is trusted');
    return { roots, rejectedPackages };
  }

  const packagesDir = manifest.packagesDir ?? '.lake/packages';
  for (const pkg of manifest.packages ?? []) {
    const name = pkg.name ?? '(unnamed)';
    if (pkg.type !== 'git') {
      rejectedPackages.push(`${name}: a local "${pkg.type}" dependency, treated as part of the proof`);
      continue;
    }
    if (!pkg.url || !OFFICIAL_URL.test(pkg.url)) {
      rejectedPackages.push(`${name}: fetched from ${pkg.url ?? 'an unknown URL'}, not an official leanprover(-community) repository`);
      continue;
    }
    const pkgDir = path.resolve(projectDir, packagesDir, name);
    if (!fs.existsSync(pkgDir)) {
      rejectedPackages.push(`${name}: not downloaded at ${pkgDir}`);
      continue;
    }
    const head = readGitHead(pkgDir);
    if (!head || !pkg.rev || head !== pkg.rev) {
      rejectedPackages.push(`${name}: checked-out commit ${head ?? '?'} differs from the pinned ${pkg.rev ?? '?'}`);
      continue;
    }
    if (!(await trackedFilesClean(pkgDir))) {
      rejectedPackages.push(`${name}: its source files were modified locally`);
      continue;
    }
    roots.push(real(pkgDir));
  }
  return { roots, rejectedPackages };
}

/**
 * `lake exe cache get` needs the network, and Lake runs every `lakefile.lean` it loads.
 * Returns why this project could run its own code in that step, or null if only
 * official packages take part.
 */
export async function networkStepProblem(projectDir: string): Promise<string | null> {
  if (fs.existsSync(path.join(projectDir, 'lakefile.lean'))) {
    return 'its `lakefile.lean` is a program that would run with it';
  }
  let toml: string;
  let manifest: {
    packagesDir?: string;
    packages?: Array<{ name?: string; type?: string; url?: string; subDir?: string | null; configFile?: string }>;
  };
  try {
    toml = fs.readFileSync(path.join(projectDir, 'lakefile.toml'), 'utf8');
    manifest = JSON.parse(fs.readFileSync(path.join(projectDir, 'lake-manifest.json'), 'utf8'));
  } catch {
    return 'it has no readable `lakefile.toml` and `lake-manifest.json`';
  }
  // The project could define its own program called `cache`; a backslash could hide the name
  if (/cache/i.test(toml) || toml.includes('\\')) {
    return 'its `lakefile.toml` may define its own `cache` program';
  }
  if ((manifest.packagesDir ?? '.lake/packages') !== '.lake/packages') {
    return 'its packages are kept in an unusual folder';
  }
  for (const pkg of manifest.packages ?? []) {
    const name = pkg.name ?? '(unnamed)';
    if (
      pkg.type !== 'git' ||
      !OFFICIAL_URL.test(pkg.url ?? '') ||
      pkg.subDir ||
      !/^[A-Za-z0-9_.-]+$/.test(name) ||
      !['lakefile.lean', 'lakefile.toml'].includes(pkg.configFile ?? 'lakefile.lean')
    ) {
      return `its package \`${name}\` is not an official one`;
    }
  }
  // Official packages that are already here must be unmodified (missing ones are downloaded fresh)
  const { rejectedPackages } = await computeTrustedRoots(projectDir);
  const changed = rejectedPackages.find((r) => !r.includes(': not downloaded at '));
  return changed ? `of this package: ${changed}` : null;
}
