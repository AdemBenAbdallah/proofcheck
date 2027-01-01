import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CouldNotCheckError } from '../errors.js';
import { claimedOfficial, packagesDirOf, packagesRoot, readManifest, withLock } from './packages.js';

/**
 * A project is checked in a copy of its sources that proofcheck makes, without the compiled
 * files it may bring along in `.lake`. So what is checked is what the source says, and
 * nothing is written in the project itself.
 *
 * The copy is named after its content. Checking the same project again reuses what was
 * compiled from it; a change anywhere means a new copy.
 */
export interface FreshCopy {
  /** Where the folder above the project would be */
  root: string;
  /** Path in the copy of a path in the project */
  inCopy(file: string): string;
  /** Any text with paths of the copy, with the real ones put back */
  restore(text: string): string;
  /** Copy a package from the project that turned out not to be the official one. False if it is not there. */
  addPackage(name: string): boolean;
}

const KEEP = 5;
const MAX_BYTES = 2 * 1024 ** 3;
const TRUST = 'To check your own project as it is, set PROOFCHECK_TRUST_PROJECT_PACKAGES=1.';

interface Entry {
  from: string;
  /** Relative to the root of the copy */
  to: string;
  size: number;
  link?: string;
}

/** The files of a folder, without compiled files and the history of the project. */
function listFiles(from: string, to: string, skip: Set<string>, keepGit = false): Entry[] {
  const out: Entry[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(dir, e.name);
      if (e.name === '.lake' || e.name === 'node_modules' || (e.name === '.git' && !keepGit) || skip.has(p)) continue;
      const target = path.join(rel, e.name);
      if (e.isDirectory()) walk(p, target);
      else if (e.isSymbolicLink()) out.push({ from: p, to: target, size: 0, link: fs.readlinkSync(p) });
      else if (e.isFile()) out.push({ from: p, to: target, size: fs.lstatSync(p).size });
    }
  };
  walk(from, to);
  return out;
}

function copyFiles(entries: Entry[], root: string): void {
  for (const e of entries) {
    const target = path.join(root, e.to);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (e.link !== undefined) fs.symlinkSync(e.link, target);
    else {
      fs.copyFileSync(e.from, target, fs.constants.COPYFILE_FICLONE);
      // A read-only file would stop Lake from updating it, and us from removing the copy
      fs.chmodSync(target, fs.statSync(e.from).mode | 0o200);
    }
  }
}

function contentKey(entries: Entry[], parts: string[]): string {
  const hash = crypto.createHash('sha256');
  for (const p of parts) hash.update(`${p}\0`);
  for (const e of entries) {
    // History only matters for which commit is checked out
    if (e.to.includes('/.git/') && !e.to.endsWith('/.git/HEAD')) continue;
    hash.update(`${e.to}\0${e.link ?? ''}\0${e.size}\0`);
    if (e.link === undefined) hash.update(fs.readFileSync(e.from));
  }
  return hash.digest('hex').slice(0, 20);
}

/** Remove the copies that were not used for the longest time. */
function removeOld(folder: string): void {
  const copies = fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => ({ dir: path.join(folder, e.name), used: fs.statSync(path.join(folder, e.name)).mtimeMs }))
    .sort((a, b) => b.used - a.used);
  for (const { dir } of copies.slice(KEEP)) {
    if (!fs.existsSync(`${dir}.lock`)) fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function inFreshCopy<T>(
  projectDir: string,
  neighbours: string[],
  toolchain: string,
  onProgress: ((stage: string, detail: string) => void) | undefined,
  fn: (copy: FreshCopy) => Promise<T>,
): Promise<T> {
  const project = path.resolve(projectDir);
  const parent = path.dirname(project);
  const manifest = readManifest(project);
  const packagesDir = manifest ? packagesDirOf(project, manifest.packagesDir) : undefined;
  const official = new Set(claimedOfficial(manifest?.packages ?? []).claimed.map((p) => p.name));

  const skip = new Set(packagesDir ? [packagesDir] : []);
  const entries: Entry[] = [];
  for (const dir of [project, ...neighbours.map((n) => path.resolve(n)).filter((n) => !n.startsWith(project + path.sep))]) {
    entries.push(...listFiles(dir, path.relative(parent, dir), skip));
  }
  const packageFiles = (name: string): Entry[] => {
    const from = path.join(packagesDir!, name);
    return fs.existsSync(from) ? listFiles(fs.realpathSync(from), path.relative(parent, from), new Set(), true) : [];
  };
  for (const p of manifest?.packages ?? []) {
    if (p.type === 'git' && p.name && /^[A-Za-z0-9_-]+$/.test(p.name) && !official.has(p.name)) entries.push(...packageFiles(p.name));
  }
  const bytes = entries.reduce((sum, e) => sum + e.size, 0);
  if (bytes > MAX_BYTES) {
    throw new CouldNotCheckError(
      `The project holds ${(bytes / 1024 ** 3).toFixed(1)} GB of files besides its compiled ones, too much to check in a copy. ${TRUST}`,
    );
  }

  const folder = path.join(path.dirname(packagesRoot()), 'builds');
  fs.mkdirSync(folder, { recursive: true });
  const root = path.join(folder, contentKey(entries, [project, toolchain]));
  return withLock(root, onProgress, async () => {
    const ready = path.join(root, '.git');
    if (!fs.existsSync(ready)) {
      fs.rmSync(root, { recursive: true, force: true });
      copyFiles(entries, root);
      const pinned = path.join(root, path.relative(parent, project), 'lean-toolchain');
      if (!fs.existsSync(pinned)) fs.writeFileSync(pinned, `${toolchain}\n`);
      // Marks the copy as complete, and its folders as parts of one repository
      fs.mkdirSync(ready);
    }
    fs.utimesSync(root, new Date(), new Date());
    removeOld(folder);
    const restore = (text: string) => text.split(root).join(parent);
    try {
      return await fn({
        root,
        inCopy: (file) => path.join(root, path.relative(parent, path.resolve(file))),
        restore,
        addPackage: (name) => {
          const files = packageFiles(name);
          if (files.length === 0) return false;
          fs.rmSync(path.join(root, path.relative(parent, path.join(packagesDir!, name))), { recursive: true, force: true });
          copyFiles(files, root);
          return true;
        },
      });
    } catch (err) {
      // Whatever went wrong may have left something behind: start afresh the next time
      fs.rmSync(root, { recursive: true, force: true });
      if (err instanceof Error) err.message = restore(err.message);
      throw err;
    }
  });
}
