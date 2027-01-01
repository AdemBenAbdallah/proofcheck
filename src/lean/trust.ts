import fs from 'node:fs';
import path from 'node:path';
import { claimedOfficial, readManifest } from './packages.js';
import { getLeanEnv, neutralDir, pinnedToolchainFor, runProcess, whichBinary } from './toolchain.js';

/**
 * Decide which compiled Lean code is TRUSTED library code by where its .olean file
 * lives on disk, never by its module name. A proof that ships its own
 * `Mathlib/Data/Nat/Prime/Defs.lean` is local code like any other file, and its
 * definitions must be shown to the judges.
 *
 * Trusted roots:
 *  - the Lean toolchain itself (Init, Std, Lean, Lake)
 *  - proofcheck's own copy of the official leanprover / leanprover-community packages
 *    (see packages.ts). Nothing in the project's own `.lake` is trusted.
 */

function real(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

export async function toolchainPrefix(projectDir: string): Promise<string | null> {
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

/**
 * For PROOFCHECK_TRUST_PROJECT_PACKAGES=1 only: the official packages as they lie in the
 * project, if they are at the pinned commit with unmodified sources. Their compiled files,
 * and the commit itself, are believed, so this is for your own projects.
 */
export async function projectOwnPackages(projectDir: string): Promise<{ official: Map<string, string>; rejected: string[] }> {
  const manifest = readManifest(projectDir);
  const official = new Map<string, string>();
  const { claimed, rejected } = claimedOfficial(manifest?.packages ?? []);
  for (const pkg of claimed) {
    const dir = path.resolve(projectDir, manifest!.packagesDir, pkg.name);
    if (!fs.existsSync(dir)) rejected.push(`${pkg.name}: not downloaded at ${dir}`);
    else if (readGitHead(dir) !== pkg.rev) rejected.push(`${pkg.name}: its commit differs from the pinned ${pkg.rev}`);
    else if (!(await trackedFilesClean(dir))) rejected.push(`${pkg.name}: its source files were modified locally`);
    else official.set(pkg.name, real(dir));
  }
  return { official, rejected };
}
