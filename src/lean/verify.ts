import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  SecondCheckResult,
  KernelReplayResult,
  LeanMachineResult,
  ReferenceComparisonResult,
  StaticFlag,
  TheoremInspection,
} from '../types.js';
import { runLakeComparator, runLeanChecker } from './comparator.js';
import { runSecondChecker } from './second-checker.js';
import { CouldNotCheckError } from '../errors.js';
import { isSandboxDisabled, runUntrusted, UnsafeProjectError } from '../sandbox.js';
import {
  PROOF_MODULE,
  REFERENCE_MODULE,
  compareTypesInLean,
  compileAlone,
  compileReference,
  inspectLeanModules,
  type LeanProject,
} from './inspector.js';
import { fetchOtherPackages, importedModules, otherPackageFiles, pathPackages, prepareOfficialPackages, readManifest, sameRepository } from './packages.js';
import { inFreshCopy } from './fresh-copy.js';
import { projectOwnPackages, toolchainPrefix } from './trust.js';
import { collectProjectLeanFiles, scanLeanSource, stripLeanCommentsAndStrings } from './scanner.js';
import {
  detectToolchain,
  getLeanEnv,
  getSafeTmpDir,
  leanModuleName,
  mustNotBeKilled,
  readPinnedToolchain,
  toolchainProblem,
} from './toolchain.js';

export interface LeanVerifyOptions {
  proofPath: string;
  referencePath?: string;
  theoremName?: string;
  onProgress?: (stage: string, detail: string) => void;
}

/** Time for building the proof. Large projects need more than a few minutes. */
const BUILD_TIMEOUT_MINUTES = 30;

function collectSiblingSrcDirs(projectDir: string): string[] {
  const parentDir = path.dirname(path.resolve(projectDir));
  const out: string[] = [];
  for (const name of ['lakefile.toml', 'lakefile.lean']) {
    const lf = path.join(projectDir, name);
    if (!fs.existsSync(lf)) continue;
    const text = withoutComments(lf);
    const re = /\bsrcDir\s*(?::=|=)\s*["']([^"']+)["']/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const raw = m[1];
      if (!raw || path.isAbsolute(raw)) continue;
      const resolved = path.resolve(projectDir, raw);
      // Only allow sibling directories strictly inside the immediate parent folder
      // (e.g. `srcDir = "../formal"` inside the same repository), never outside.
      if (
        resolved !== path.resolve(projectDir) &&
        resolved !== parentDir &&
        resolved.startsWith(parentDir + path.sep) &&
        staysInside(parentDir, resolved) &&
        !resolved.startsWith(path.resolve(projectDir) + path.sep) &&
        fs.existsSync(resolved) &&
        fs.statSync(resolved).isDirectory() &&
        !out.includes(resolved)
      ) {
        if (!sameRepository(projectDir, resolved)) {
          throw new CouldNotCheckError(
            `The project also builds files from ${raw}, outside its own folder. proofcheck only shows it that folder when both are in the same git repository, so this proof was not checked.`,
          );
        }
        out.push(resolved);
      }
    }
  }
  return out;
}

/** Source of a lakefile without its comments. */
function withoutComments(lakefile: string): string {
  const source = fs.readFileSync(lakefile, 'utf8');
  return lakefile.endsWith('.lean') ? stripLeanCommentsAndStrings(source, true) : source.replace(/^\s*#.*$/gm, '');
}

/** False if `p` is a link that leads out of `root`, for example to a private folder. */
function staysInside(root: string, p: string): boolean {
  try {
    return fs.realpathSync(p).startsWith(fs.realpathSync(root) + path.sep);
  } catch {
    return false;
  }
}

/**
 * Refuse a project that could run or read something outside the sandbox. These are
 * mounted into the sandbox or read outside it, so a link to a private file would leak it.
 */
function refuseUnsafeProject(projectDir: string): void {
  const problem = toolchainProblem(projectDir);
  if (problem) throw new UnsafeProjectError(`proofcheck won't run this proof: ${problem}.`);
  for (const name of ['.lake', 'lake-manifest.json']) {
    const p = path.join(projectDir, name);
    if (fs.lstatSync(p, { throwIfNoEntry: false }) && !staysInside(projectDir, p)) {
      throw new UnsafeProjectError(`proofcheck won't run this proof: ${p} is a link that leads out of the project.`);
    }
  }
}

/** Results in another folder than .lake/build would leave old ones there to be read instead. */
function refuseOwnBuildFolder(dirs: string[]): void {
  for (const dir of dirs) {
    for (const name of ['lakefile.toml', 'lakefile.lean']) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      const option = withoutComments(file).match(/\b(?:buildDir|leanLibDir)\b/)?.[0];
      if (option) {
        throw new CouldNotCheckError(
          `${file} sets ${option}. proofcheck only checks projects that build into .lake/build, so this proof was not checked. Remove that line to check it.`,
        );
      }
    }
  }
}

function realPath(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

/** The toolchain's folder as seen outside and inside the sandbox, where ~/.elan is never a link. */
function toolchainRoots(prefix: string): string[] {
  const elan = path.join(os.homedir(), '.elan');
  const real = realPath(prefix);
  const inside = real.startsWith(realPath(elan) + path.sep) ? path.join(elan, path.relative(realPath(elan), real)) : real;
  return Array.from(new Set([path.resolve(prefix), real, inside]));
}

function referenceIsFile(ref: string | undefined): boolean {
  return Boolean(ref) && fs.existsSync(ref!) && fs.statSync(ref!).isFile();
}

function isLeanProjectDir(p: string): boolean {
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) return false;
  return (
    fs.existsSync(path.join(p, 'lakefile.toml')) ||
    fs.existsSync(path.join(p, 'lakefile.lean'))
  );
}

function findEnclosingLeanProject(filePath: string): string | null {
  let dir = path.dirname(path.resolve(filePath));
  for (let i = 0; i < 6; i++) {
    if (isLeanProjectDir(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function fileToModuleName(rootDir: string, filePath: string): string {
  const rel = path.relative(rootDir, path.resolve(filePath));
  return rel
    .replace(/\.lean$/, '')
    .split(path.sep)
    .join('.');
}

/** Folders that module names start from: the project itself and every `srcDir` in its lakefile. */
function sourceRoots(projectDir: string, siblingSrcDirs: string[]): string[] {
  const roots = [path.resolve(projectDir), ...siblingSrcDirs];
  for (const name of ['lakefile.toml', 'lakefile.lean']) {
    const lakefile = path.join(projectDir, name);
    if (!fs.existsSync(lakefile)) continue;
    for (const m of withoutComments(lakefile).matchAll(/\bsrcDir\s*:?=\s*["']([^"']+)["']/g)) {
      const dir = path.resolve(projectDir, m[1]);
      if (dir.startsWith(path.resolve(projectDir) + path.sep)) roots.push(dir);
    }
  }
  // Deepest first: `src/Foo.lean` is the module `Foo`, not `src.Foo`
  return Array.from(new Set(roots)).sort((x, y) => y.length - x.length);
}

/**
 * Which compiled module each source file became. Files that are not part of the build
 * (scratch files, scripts) have none and are left out.
 */
export function mapCompiledModules(
  projectDir: string,
  files: string[],
  siblingSrcDirs: string[] = [],
): Map<string, string> {
  const lib = path.join(projectDir, '.lake', 'build', 'lib', 'lean');
  const roots = sourceRoots(projectDir, siblingSrcDirs);
  const map = new Map<string, string>();
  for (const file of files) {
    for (const root of roots) {
      if (!path.resolve(file).startsWith(root + path.sep)) continue;
      const mod = fileToModuleName(root, file);
      if (!fs.existsSync(path.join(lib, `${mod.split('.').join(path.sep)}.olean`))) continue;
      const other = map.get(mod);
      if (other && fs.readFileSync(other, 'utf8') !== fs.readFileSync(file, 'utf8')) {
        // Picking one could hide what the real source does
        throw new CouldNotCheckError(
          `Two different files could be the source of the module ${mod}: ${other} and ${file}. Rename or remove the one that is not part of the project, then check again.`,
        );
      }
      if (!other) map.set(mod, file);
      break;
    }
  }
  return map;
}

/**
 * Pick the theorem to check. A compiled file lists its theorems in hash order, not in
 * the order they were written, so "the last one" has to go by source line. Theorems that
 * Lean generates by itself (`Point.mk.injEq`, ...) are never the main one.
 */
export function selectMainTheorem(
  theorems: TheoremInspection[],
  requestedName?: string,
  primaryFile?: string,
): TheoremInspection | undefined {
  if (theorems.length === 0) return undefined;
  if (requestedName) {
    const exact = theorems.find((t) => t.name === requestedName);
    if (exact) return exact;
    const suffix = theorems.find((t) => t.name.endsWith(`.${requestedName}`));
    if (suffix) return suffix;
  }
  const primary = primaryFile ? path.resolve(primaryFile) : undefined;
  const inPrimary = theorems.filter((t) => t.file && path.resolve(t.file) === primary);
  let pool = inPrimary.length > 0 ? inPrimary : theorems;
  let written = pool.filter((t) => t.writtenInSource);
  if (inPrimary.length === 0) {
    // No main file: lines only compare within one file, so take the last file that has one
    const last = (written.length > 0 ? written : pool).at(-1)!;
    pool = pool.filter((t) => t.module === last.module);
    written = written.filter((t) => t.module === last.module);
  }
  // Convention in Lean files: helper lemmas come first, the main theorem is last
  return (written.length > 0 ? written : pool).reduce((best, t) =>
    (t.line ?? 0) >= (best.line ?? 0) ? t : best,
  );
}

/**
 * Prepare a standalone `.lean` file in a temporary Lake project so we can run
 * full `lake build`, `leanchecker`, Lean MetaM inspection, and `lake comparator`.
 */
function prepareStandaloneWorkspace(
  leanFile: string,
  toolchain: string,
): {
  workDir: string;
  mainModule: string;
  moduleFileMap: Map<string, string>;
  copiedFiles: string[];
  extraRefFiles: Array<{ relPath: string; content: string }>;
} {
  const tmpRoot = getSafeTmpDir();
  const workDir = fs.mkdtempSync(path.join(tmpRoot, 'lean-single-'));
  const srcDir = path.dirname(path.resolve(leanFile));
  const rawBase = path.basename(leanFile, '.lean').replace(/[^A-Za-z0-9_]/g, '_');
  // Never the name of a library: Init.lean would be built as a part of Lean itself
  const mainModule = /^[A-Z]/.test(rawBase) && !/^(?:Init|Std|Lean|Lake|Mathlib|Batteries)$/.test(rawBase)
    ? rawBase
    : `Proof_${rawBase}`;

  const moduleFileMap = new Map<string, string>();
  const copiedFiles: string[] = [];
  const extraLibs: string[] = [mainModule];
  const extraRefFiles: Array<{ relPath: string; content: string }> = [];

  const mainSource = fs.readFileSync(leanFile, 'utf8');
  fs.writeFileSync(path.join(workDir, `${mainModule}.lean`), mainSource, 'utf8');
  moduleFileMap.set(mainModule, path.resolve(leanFile));
  copiedFiles.push(path.resolve(leanFile));

  // Copy any local sibling imported `.lean` files referenced by the standalone file
  const visited = new Set<string>();
  const queue = importedModules(mainSource);
  while (queue.length > 0) {
    const mod = queue.shift()!;
    if (visited.has(mod)) continue;
    visited.add(mod);
    const relPath = mod.split('.').join(path.sep) + '.lean';
    const candidate = path.join(srcDir, relPath);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile() && staysInside(srcDir, candidate)) {
      const content = fs.readFileSync(candidate, 'utf8');
      const dest = path.join(workDir, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, content, 'utf8');
      moduleFileMap.set(mod, candidate);
      copiedFiles.push(candidate);
      extraRefFiles.push({ relPath, content });
      const topLib = mod.split('.')[0];
      if (!extraLibs.includes(topLib)) extraLibs.push(topLib);
      for (const subImp of importedModules(content)) {
        if (!visited.has(subImp)) queue.push(subImp);
      }
    }
  }

  const libBlock = extraLibs
    .map((name) => `[[lean_lib]]\nname = "${name}"`)
    .join('\n\n');

  fs.writeFileSync(path.join(workDir, 'lean-toolchain'), `${toolchain}\n`, 'utf8');
  fs.writeFileSync(
    path.join(workDir, 'lakefile.toml'),
    `name = "proofcheck_tmp"\nversion = "0.1.0"\ndefaultTargets = ["${mainModule}"]\n\n${libBlock}\n`,
    'utf8',
  );

  return {
    workDir,
    mainModule,
    moduleFileMap,
    copiedFiles,
    extraRefFiles,
  };
}

function getDefaultToolchainString(statusVersion: string | null): string {
  const m = statusVersion?.match(/version\s+(\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?)/);
  if (m) return `leanprover/lean4:v${m[1]}`;
  return 'leanprover/lean4:v4.36.0';
}

/** Every text in a result, changed by `fn`. */
function mapTexts<T>(value: T, fn: (text: string) => string): T {
  if (typeof value === 'string') return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapTexts(v, fn)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapTexts(v, fn)])) as T;
  }
  return value;
}

export async function verifyLeanProof(options: LeanVerifyOptions): Promise<LeanMachineResult> {
  const proof = path.resolve(options.proofPath);
  const isDir = fs.existsSync(proof) && fs.statSync(proof).isDirectory();
  const projectDir = isDir ? (isLeanProjectDir(proof) ? proof : null) : findEnclosingLeanProject(proof);
  if (!projectDir || process.env.PROOFCHECK_TRUST_PROJECT_PACKAGES === '1') return checkLeanProof(options);

  refuseUnsafeProject(projectDir);
  const neighbours = [...collectSiblingSrcDirs(projectDir), ...pathPackages(projectDir)];
  refuseOwnBuildFolder([projectDir, ...pathPackages(projectDir)]);
  const toolchain =
    readPinnedToolchain(projectDir) ?? getDefaultToolchainString(detectToolchain(projectDir).leanVersion);
  return inFreshCopy(projectDir, neighbours, toolchain, options.onProgress, async (copy) =>
    mapTexts(
      await checkLeanProof({
        ...options,
        proofPath: copy.inCopy(proof),
        onProgress: (stage, detail) => options.onProgress?.(stage, copy.restore(detail)),
        hasPackage: copy.addPackage,
      }),
      copy.restore,
    ),
  );
}

async function checkLeanProof(
  options: LeanVerifyOptions & { hasPackage?: (name: string) => boolean },
): Promise<LeanMachineResult> {
  const start = Date.now();
  const absPath = path.resolve(options.proofPath);
  const isDir = fs.existsSync(absPath) && fs.statSync(absPath).isDirectory();
  refuseUnsafeProject(isDir ? absPath : path.dirname(absPath));
  const enclosingProject = isDir ? null : findEnclosingLeanProject(absPath);
  if (enclosingProject) refuseUnsafeProject(enclosingProject);
  const status = detectToolchain(isDir ? absPath : path.dirname(absPath));

  if (!status.leanPath || !status.lakePath) {
    throw new CouldNotCheckError(
      'Lean 4 is not installed, so this proof was not checked. Run `proofcheck setup-lean` to see how to install it.',
    );
  }

  if (options.referencePath && !referenceIsFile(options.referencePath) && /[\\/]|\.lean$/i.test(options.referencePath)) {
    throw new CouldNotCheckError(`Reference file not found: ${options.referencePath}`);
  }

  let projectDir: string;
  let cleanupDir: string | null = null;
  let referenceDir: string | undefined;
  let proofDir: string | undefined;
  /** Undo what we had to put in the project for the time of the check */
  const undo: Array<() => void> = [];
  const cleanUp = () => {
    for (const step of undo.splice(0).reverse()) {
      try {
        step();
      } catch {
        // something else was put there; leave it
      }
    }
    for (const dir of [cleanupDir, referenceDir, proofDir]) {
      try {
        if (dir) fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  };
  const onSignal = (signal: NodeJS.Signals) => {
    cleanUp();
    for (const s of ['SIGINT', 'SIGTERM'] as const) process.off(s, onSignal);
    process.kill(process.pid, signal);
  };
  let targetModules: string[] = [];
  let moduleFileMap = new Map<string, string>();
  let filesToScan: string[] = [];
  let primaryFile: string | undefined;
  let pinnedToolchain: string;
  let extraRefFiles: Array<{ relPath: string; content: string }> = [];

  if (isDir && isLeanProjectDir(absPath)) {
    projectDir = absPath;
    pinnedToolchain =
      readPinnedToolchain(projectDir) ??
      getDefaultToolchainString(status.leanVersion);
    filesToScan = collectProjectLeanFiles(projectDir);
    // Prefer Main or project-named module as primary if present
    const mainCandidate = filesToScan.find(
      (f) => path.basename(f).toLowerCase() === 'main.lean',
    );
    primaryFile = mainCandidate;
  } else {
    const enclosing = enclosingProject;
    if (enclosing) {
      projectDir = enclosing;
      pinnedToolchain =
        readPinnedToolchain(projectDir) ??
        getDefaultToolchainString(status.leanVersion);
      filesToScan = collectProjectLeanFiles(projectDir);
      if (!filesToScan.includes(absPath)) filesToScan.push(absPath);
      primaryFile = absPath;
    } else {
      pinnedToolchain = getDefaultToolchainString(status.leanVersion);
      const prep = prepareStandaloneWorkspace(
        absPath,
        pinnedToolchain,
      );
      projectDir = prep.workDir;
      cleanupDir = prep.workDir;
      targetModules = [prep.mainModule];
      moduleFileMap = prep.moduleFileMap;
      filesToScan = prep.copiedFiles;
      primaryFile = absPath;
      extraRefFiles = prep.extraRefFiles;
    }
  }

  const siblingSrcDirs = cleanupDir === null ? collectSiblingSrcDirs(projectDir) : [];
  for (const sdir of siblingSrcDirs) {
    for (const f of collectProjectLeanFiles(sdir)) {
      if (!filesToScan.includes(f)) filesToScan.push(f);
    }
  }

  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, onSignal);
  try {
    const localPackages = cleanupDir === null ? pathPackages(projectDir) : [];
    for (const dir of localPackages) {
      for (const f of collectProjectLeanFiles(dir)) if (!filesToScan.includes(f)) filesToScan.push(f);
    }
    if (cleanupDir === null) refuseOwnBuildFolder([projectDir, ...localPackages]);

    // 1. Static source scan across ALL project / locally imported `.lean` files
    options.onProgress?.('lean-scan', `Scanning ${filesToScan.length} Lean file(s) for cheats and overrides...`);
    let staticFlags: StaticFlag[] = [];
    for (const f of filesToScan) {
      const src = fs.readFileSync(f, 'utf8');
      staticFlags.push(...scanLeanSource(src, f));
    }

    await fetchOtherPackages(projectDir, options.onProgress);
    if (cleanupDir !== null) {
      const own = new Set(Array.from(moduleFileMap.keys()));
      const foreign = filesToScan
        .flatMap((f) => importedModules(fs.readFileSync(f, 'utf8')))
        .find((m) => !own.has(m) && !/^(?:Init|Std|Lean|Lake)(?:\.|$)/.test(m));
      if (foreign) {
        throw new CouldNotCheckError(
          `This file imports ${foreign}, which is neither next to it nor part of Lean itself. Put the file in a Lake project that has that package (for Mathlib: \`lake new myproof math\`) and check it there.`,
        );
      }
    }
    // 2. Our own copy of the official packages (Mathlib, ...), mounted read-only over
    // whatever the project has in their place. Packages from elsewhere are part of the
    // proof and compile in the project itself.
    const trustProject = process.env.PROOFCHECK_TRUST_PROJECT_PACKAGES === '1';
    const packages = trustProject
      ? await projectOwnPackages(projectDir)
      : await prepareOfficialPackages(
          projectDir,
          pinnedToolchain,
          () => [
            ...filesToScan,
            ...(referenceIsFile(options.referencePath) ? [options.referencePath!] : []),
            ...otherPackageFiles(projectDir),
          ].map((f) => fs.readFileSync(f, 'utf8')),
          options.onProgress,
          options.hasPackage,
        );
    const prefix = await toolchainPrefix(projectDir);
    const project: LeanProject = {
      dir: projectDir,
      official: packages.official,
      trustedRoots: [...(prefix ? toolchainRoots(prefix) : []), ...packages.official.values()],
    };
    const packagesDir = path.resolve(projectDir, readManifest(projectDir)?.packagesDir ?? '.lake/packages');
    // A package folder can be a link to a copy that several projects share
    const mounts = Array.from(packages.official, ([name, from]) => ({ from, to: realPath(path.join(packagesDir, name)) }));
    for (const m of mounts) {
      if (fs.existsSync(m.to)) continue;
      if (isSandboxDisabled()) {
        // Nothing can be mounted, so lend the project a link to our copy
        fs.mkdirSync(path.dirname(m.to), { recursive: true });
        fs.symlinkSync(m.from, m.to);
        undo.push(() => fs.unlinkSync(m.to));
      } else {
        // A mount needs a folder to sit on. Lake must not find it empty afterwards.
        fs.mkdirSync(m.to, { recursive: true });
        undo.push(() => fs.rmdirSync(m.to));
      }
    }
    options.onProgress?.('lean-build', `Building with pinned toolchain (${pinnedToolchain})...`);
    // In your own copy of a project, the proof may only write build results. It must not
    // change files that run later outside the sandbox, such as git hooks or editor settings.
    const lakeDir = path.join(projectDir, '.lake');
    const packageGitDirs = fs.existsSync(packagesDir)
      ? fs.readdirSync(packagesDir).map((p) => path.join(packagesDir, p, '.git')).filter((p) => staysInside(projectDir, p))
      : [];
    // Lake wants to create a missing manifest, but may not write in the project: lend it an
    // empty one.
    const manifestPath = path.join(projectDir, 'lake-manifest.json');
    if (cleanupDir === null && !fs.existsSync(manifestPath)) {
      if (['lakefile.toml', 'lakefile.lean'].some((f) => fs.existsSync(path.join(projectDir, f)) && /\brequire\b/.test(fs.readFileSync(path.join(projectDir, f), 'utf8')))) {
        throw new CouldNotCheckError('The project uses packages but has no lake-manifest.json, so their versions are unknown. Run `lake update` in it first.');
      }
      fs.writeFileSync(manifestPath, JSON.stringify({ version: 7, packagesDir: '.lake/packages', packages: [] }), 'utf8');
      undo.push(() => fs.rmSync(manifestPath, { force: true }));
    }
    const lakeBuild = async (targets: string[]) => {
      const res = await runUntrusted(status.lakePath!, ['build', ...targets], {
        cwd: projectDir,
        readable: cleanupDir !== null ? [] : [projectDir, ...siblingSrcDirs, ...localPackages],
        writable: cleanupDir !== null ? [projectDir] : [lakeDir, ...localPackages.map((d) => path.join(d, '.lake'))],
        mounts,
        readOnlyInside: [
          ...packageGitDirs,
          path.join(projectDir, 'lake-manifest.json'),
          path.join(projectDir, 'lean-toolchain'),
        ],
        env: { ...getLeanEnv(), TMPDIR: getSafeTmpDir() },
        timeoutMs: BUILD_TIMEOUT_MINUTES * 60_000,
      });
      mustNotBeKilled(res);
      return res;
    };
    const oneFileOfProject = cleanupDir === null && !isDir;
    let buildRes = await lakeBuild(
      oneFileOfProject ? [path.relative(projectDir, absPath)] : targetModules,
    );
    let buildOutput = [buildRes.stdout, buildRes.stderr].filter(Boolean).join('\n').trim();
    if (
      oneFileOfProject &&
      buildRes.code !== 0 &&
      /^error: (?:unknown|no such|could not find|invalid) /m.test(buildRes.stderr)
    ) {
      // A scratch file that no library of the project covers: build the project for its
      // imports, then compile the file on its own.
      buildRes = await lakeBuild([]);
      buildOutput = [buildRes.stdout, buildRes.stderr].filter(Boolean).join('\n').trim();
      if (buildRes.code === 0) {
        const alone = await compileAlone(project, absPath, PROOF_MODULE, BUILD_TIMEOUT_MINUTES * 60_000);
        proofDir = alone.dir;
        targetModules = [PROOF_MODULE];
        buildRes = { code: alone.code, timedOut: alone.timedOut, stdout: alone.output, stderr: '' };
        buildOutput = alone.output;
      }
    }

    if (buildRes.timedOut) {
      throw new CouldNotCheckError(
        `The Lean build did not finish in ${BUILD_TIMEOUT_MINUTES} minutes, so this proof was not checked. proofcheck compiles a project from its source. If this is your own project and it is already built, set PROOFCHECK_TRUST_PROJECT_PACKAGES=1 to use its compiled files.`,
      );
    }
    // The sandbox itself failed to start (for example Ubuntu 24.04 blocks bubblewrap by default)
    if (buildRes.code !== 0 && /^bwrap: /m.test(buildRes.stderr)) {
      throw new CouldNotCheckError(
        `The sandbox could not start, so this proof was not checked: ${buildRes.stderr.trim().slice(0, 300)}`,
      );
    }
    if (buildRes.code !== 0 && /read-only file system/i.test(buildOutput)) {
      throw new CouldNotCheckError(
        `The build wants to write outside the .lake folder, which proofcheck does not allow, so this proof was not checked:\n${buildOutput.slice(-600)}`,
      );
    }
    if (buildRes.code !== 0) {
      return {
        toolchain: pinnedToolchain,
        built: false,
        buildOutput,
        allTheorems: [],
        staticFlags,
        kernelReplay: {
          tool: 'none',
          ran: false,
          passed: false,
          output: 'Skipped: Lean build failed.',
        },
        passedMachineChecks: false,
        machineVerdictReason: 'Lean build failed with compilation/type errors.',
        durationMs: Date.now() - start,
      };
    }

    if (cleanupDir === null) {
      moduleFileMap = mapCompiledModules(projectDir, filesToScan, siblingSrcDirs);
      if (proofDir) {
        moduleFileMap.set(PROOF_MODULE, absPath);
      } else if (isDir) {
        // A compiled file can be older than its source: `lake build` only looks at the
        // default targets. Build each one by name, and leave out what does not build.
        const build = async (mods: string[]) => {
          const res = await lakeBuild(mods.map((m) => `+${leanModuleName(m)}`));
          if (res.code === 0) buildOutput += `\n${res.stdout}\n${res.stderr}`;
          return res.code === 0;
        };
        const compiled = Array.from(moduleFileMap.keys());
        if (compiled.length > 0 && !(await build(compiled))) {
          for (const m of compiled) if (!(await build([m]))) moduleFileMap.delete(m);
        }
        targetModules = Array.from(moduleFileMap.keys());
      } else {
        targetModules = Array.from(moduleFileMap).filter(([, f]) => f === absPath).map(([m]) => m);
      }
      if (targetModules.length === 0) {
        throw new CouldNotCheckError(
          'The project built, but none of its own Lean files is part of that build, so nothing was checked. Look at `defaultTargets` and `lean_lib` in the lakefile.',
        );
      }
    }

    for (const dir of localPackages) {
      for (const [m, f] of mapCompiledModules(dir, collectProjectLeanFiles(dir))) {
        if (!moduleFileMap.has(m)) moduleFileMap.set(m, f);
      }
    }

    // Lean itself reports every declaration that uses sorry, including `example`s,
    // which never reach the compiled environment.
    const sorryWarnings = Array.from(new Set(buildOutput.split(/\r?\n/)))
      .filter((l) => /declaration uses ['`]sorry['`]/.test(l));
    for (const w of sorryWarnings) {
      const named = w.match(/([^\s:]+\.lean):\d+:\d+:/)?.[1];
      staticFlags.push({
        kind: 'sorry',
        severity: 'fatal',
        file: cleanupDir === null && named && !proofDir ? path.resolve(projectDir, named) : (primaryFile ?? projectDir),
        line: Number(w.match(/:(\d+):\d+:/)?.[1] ?? 1),
        snippet: w.trim().slice(0, 200),
        message: 'Lean reported that a declaration uses `sorry` (for example through `stop` or an `example`).',
      });
    }

    // 4. Kernel environment inspection (#print axioms equivalent + explicit kernel types + local defs + env checks)
    options.onProgress?.('lean-inspect', 'Inspecting kernel axioms, desugared types, and local definitions...');
    const inspection = await inspectLeanModules({
      project,
      targetModules,
      moduleFileMap,
      extraModuleDirs: proofDir ? [proofDir] : [],
    });

    // Only files that are part of this proof count against it: a scratch file elsewhere in
    // the project may well hold a `sorry`. If some compiled file has no source we can
    // find, keep every flag.
    const usedModules = new Set([...targetModules, ...inspection.untrustedModules]);
    const usedFiles = new Set(Array.from(usedModules, (m) => moduleFileMap.get(m)));
    const withoutSource = Array.from(usedModules).filter(
      (m) => !moduleFileMap.has(m) && !inspection.packageModules.includes(m),
    );
    const unusedFiles = withoutSource.length > 0 ? [] : filesToScan.filter((f) => !usedFiles.has(f));
    staticFlags = staticFlags.filter((f) => !unusedFiles.includes(f.file));

    // Fold kernel-detected violations into staticFlags if not already present
    for (const v of inspection.trustedCodeViolations) {
      const alreadyFlagged = staticFlags.some(
        (f) => f.kind === v.kind && f.snippet.includes(v.name),
      );
      if (!alreadyFlagged) {
        staticFlags.push({
          kind: v.kind,
          severity: 'fatal',
          file: primaryFile ?? projectDir,
          line: 1,
          snippet: v.name,
          message: `Kernel environment check: ${v.detail}`,
        });
      }
    }

    // A reference file is compiled on its own. Its theorem name also says which theorem
    // of the proof to compare, unless the user named one.
    let reference: TheoremInspection | undefined;
    if (referenceIsFile(options.referencePath)) {
      referenceDir = await compileReference(project, options.referencePath!);
      const refInspection = await inspectLeanModules({
        project,
        targetModules: [REFERENCE_MODULE],
        moduleFileMap: new Map([[REFERENCE_MODULE, path.resolve(options.referencePath!)]]),
        extraModuleDirs: [referenceDir],
      });
      const names = refInspection.theorems;
      reference =
        names.find((t) => t.name === options.theoremName) ??
        selectMainTheorem(names, undefined, options.referencePath);
      if (!reference) {
        throw new CouldNotCheckError(`The reference file ${options.referencePath} contains no theorem to compare with.`);
      }
    }
    const requested =
      options.theoremName ??
      (inspection.theorems.some((t) => t.name === reference?.name) ? reference?.name : undefined);
    const mainTheorem = selectMainTheorem(inspection.theorems, requested, primaryFile);

    // 5. Kernel replay via `leanchecker` (merged lean4checker)
    options.onProgress?.('lean-replay', 'Replaying compiled .olean files through leanchecker...');
    // Every untrusted module is replayed, not just the main one: a local helper file
    // could otherwise carry a declaration that was never kernel-checked.
    const replayModules = Array.from(new Set([...targetModules, ...inspection.untrustedModules]));
    const kernelReplay: KernelReplayResult = inspection.withoutInit
      ? {
          tool: 'none',
          ran: false,
          passed: false,
          output:
            "This proof does not use all of Lean's own basic library (Init). It could then change how Lean's kernel computes with numbers, so its result cannot be trusted. Remove \"prelude\" from the file, or import Init.",
        }
      : inspection.replayError
        ? { tool: 'lean-kernel', ran: true, passed: false, output: `The kernel did not accept the compiled proof: ${inspection.replayError}` }
        : await runLeanChecker(project, replayModules, proofDir ? [proofDir] : []);

    // 6. Optional reference formal statement comparison
    let referenceComparison: ReferenceComparisonResult | undefined;
    let referenceError: unknown;
    if (options.referencePath && mainTheorem) {
      options.onProgress?.('lean-reference', 'Comparing proved theorem term-by-term against reference statement...');
      try {
        const common = {
          project,
          solution: mainTheorem,
          referenceSourceLabel: options.referencePath,
          proofDir,
        };
        if (referenceDir && reference) {
          referenceComparison = await compareTypesInLean({
            ...common,
            referenceDir,
            referenceTheorem: reference.name,
            referenceIndex: reference.index,
          });
          // For a single file, also ask Lean's official `lake comparator`. It needs the
          // same names on both sides, private ones included; both checks have to agree.
          if (referenceComparison.matched && !referenceComparison.otherNames && cleanupDir !== null && primaryFile && reference.name === mainTheorem.name) {
            const official = await runLakeComparator({
              challengeSource: fs.readFileSync(options.referencePath, 'utf8'),
              solutionSource: fs.readFileSync(primaryFile, 'utf8'),
              theoremName: mainTheorem.name,
              toolchain: pinnedToolchain,
              extraFiles: extraRefFiles,
            });
            if (official.available && official.result) {
              referenceComparison = {
                ...referenceComparison,
                tool: 'lake-comparator',
                matched: official.result.matched,
                diffSummary: `${official.result.diffSummary}\n${referenceComparison.diffSummary}`,
              };
            }
          }
        } else {
          // Not a file: the name of a theorem the proof can import (e.g. from Mathlib)
          referenceComparison = await compareTypesInLean({
            ...common,
            referenceTheorem: options.referencePath,
          });
        }
      } catch (err) {
        // Reported below, and only if the proof itself is otherwise fine
        referenceError = err;
      }
    }

    // 7. Determine machine check pass/fail (strictly deterministic, zero LLM involvement)
    const fatalFlags = staticFlags.filter((f) => f.severity === 'fatal');
    let passedMachineChecks = true;
    let machineVerdictReason: string | undefined;

    if (
      options.theoremName &&
      mainTheorem &&
      mainTheorem.name !== options.theoremName &&
      !mainTheorem.name.endsWith(`.${options.theoremName}`)
    ) {
      // Never check a different theorem than the one asked for
      passedMachineChecks = false;
      machineVerdictReason = `The requested theorem \`${options.theoremName}\` was not found in the compiled proof, so nothing was checked against your claim.`;
    } else if (!mainTheorem) {
      passedMachineChecks = false;
      machineVerdictReason =
        'No theorem or lemma declaration was found in the target Lean file/project.';
    } else if (mainTheorem.hasSorryAx) {
      passedMachineChecks = false;
      machineVerdictReason = `Theorem \`${mainTheorem.name}\` depends on \`sorryAx\` (an unproven sorry/admit, possibly in an imported file).`;
    } else if (mainTheorem.disallowedAxioms.length > 0) {
      passedMachineChecks = false;
      machineVerdictReason = `Theorem \`${mainTheorem.name}\` uses disallowed axiom(s): ${mainTheorem.disallowedAxioms.join(', ')}.`;
    } else if (fatalFlags.length > 0) {
      passedMachineChecks = false;
      const kinds = Array.from(new Set(fatalFlags.map((f) => f.kind))).join(', ');
      machineVerdictReason = `Detected forbidden proof/trusted-code construct(s): ${kinds}.`;
    } else if (kernelReplay.ran && !kernelReplay.passed) {
      passedMachineChecks = false;
      machineVerdictReason = `Kernel replay (${kernelReplay.tool}) rejected the compiled proof.`;
    } else if (referenceComparison && !referenceComparison.matched) {
      passedMachineChecks = false;
      machineVerdictReason = `Reference formal statement mismatch detected by ${referenceComparison.tool}.`;
    }

    if (passedMachineChecks && referenceError) throw referenceError;
    // Without the replay, a declaration could have skipped the kernel. Never a pass.
    let incomplete = passedMachineChecks && !kernelReplay.ran ? kernelReplay.output : undefined;

    // 8. A second opinion from a checker that is not Lean's own
    let secondCheck: SecondCheckResult | undefined;
    if (passedMachineChecks && !incomplete && mainTheorem) {
      options.onProgress?.('lean-second-check', 'Checking the theorem again with nanoda, which shares no code with Lean...');
      secondCheck = await runSecondChecker(project, mainTheorem, proofDir ? [proofDir] : []);
      if (secondCheck.ran && !secondCheck.accepted) {
        incomplete =
          "Lean's own kernel accepted the proof, but the second checker (nanoda) did not. One of the two is wrong, so a person has to look at this proof.";
      } else if (secondCheck.failed === 'stopped' || (secondCheck.failed && staticFlags.some((f) => f.kind === 'runs_code'))) {
        // A proof could do this on purpose, so that only Lean's own kernel looks at it
        incomplete = `Lean's own kernel accepted the proof, but the second checker (nanoda) could not check it: ${secondCheck.output}`;
      }
    }

    if (!passedMachineChecks && packages.rejected.length > 0) {
      machineVerdictReason = `${machineVerdictReason ?? 'Machine checks failed.'} These packages were not trusted as library code, so their contents were checked like the proof's own files: ${packages.rejected.join('; ')}.`;
    }

    return {
      toolchain: pinnedToolchain,
      built: true,
      buildOutput,
      mainTheorem,
      allTheorems: inspection.theorems,
      staticFlags,
      kernelReplay,
      secondCheck,
      referenceComparison,
      passedMachineChecks: passedMachineChecks && !incomplete,
      incomplete,
      unusedFiles,
      packagesNotTrusted: packages.rejected,
      packagesBelieved: trustProject ? Array.from(packages.official.keys()) : [],
      machineVerdictReason: incomplete ?? machineVerdictReason,
      durationMs: Date.now() - start,
    };
  } finally {
    for (const s of ['SIGINT', 'SIGTERM'] as const) process.off(s, onSignal);
    cleanUp();
  }
}
