import fs from 'node:fs';
import path from 'node:path';
import type {
  LeanMachineResult,
  ReferenceComparisonResult,
  StaticFlag,
  TheoremInspection,
} from '../types.js';
import { runLakeComparator, runLeanChecker } from './comparator.js';
import { CouldNotCheckError } from '../errors.js';
import { runUntrusted, UnsafeProjectError } from '../sandbox.js';
import {
  REFERENCE_MODULE,
  compareTypesInLean,
  compileAlone,
  compileReference,
  inspectLeanModules,
  type LeanProject,
} from './inspector.js';
import { fetchOtherPackages, importedModules, otherPackageFiles, prepareOfficialPackages, readManifest } from './packages.js';
import { projectOwnPackages, toolchainPrefix } from './trust.js';
import { collectProjectLeanFiles, scanLeanSource } from './scanner.js';
import {
  detectToolchain,
  getLeanEnv,
  getSafeTmpDir,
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

const PROOF_MODULE = 'ProofcheckProof';

function collectSiblingSrcDirs(projectDir: string): string[] {
  const parentDir = path.dirname(path.resolve(projectDir));
  const out: string[] = [];
  for (const name of ['lakefile.toml', 'lakefile.lean']) {
    const lf = path.join(projectDir, name);
    if (!fs.existsSync(lf)) continue;
    const text = fs.readFileSync(lf, 'utf8');
    const re = /\bsrcDir\s*(?::=|=)\s*"([^"]+)"/g;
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
        out.push(resolved);
      }
    }
  }
  return out;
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

function realPath(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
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
    for (const m of fs.readFileSync(lakefile, 'utf8').matchAll(/\bsrcDir\s*:?=\s*"([^"]+)"/g)) {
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
      if (!map.has(mod) && fs.existsSync(path.join(lib, `${mod.split('.').join(path.sep)}.olean`))) {
        map.set(mod, file);
        break;
      }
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

function extractLeanImports(source: string): string[] {
  const imports: string[] = [];
  for (const line of source.split(/\r?\n/)) {
    const m = line.match(/^\s*import\s+([A-Za-z0-9_.]+)/);
    if (m) imports.push(m[1]);
  }
  return imports;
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
  const mainModule = /^[A-Z]/.test(rawBase)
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
  const queue = extractLeanImports(mainSource);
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
      for (const subImp of extractLeanImports(content)) {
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

export async function verifyLeanProof(
  options: LeanVerifyOptions,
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
  const emptyDirs: string[] = [];
  let lentManifest: string | undefined;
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

  try {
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
        );
    const prefix = await toolchainPrefix(projectDir);
    const project: LeanProject = {
      dir: projectDir,
      official: packages.official,
      trustedRoots: [...(prefix ? [realPath(prefix)] : []), ...packages.official.values()],
    };
    const packagesDir = path.resolve(projectDir, readManifest(projectDir)?.packagesDir ?? '.lake/packages');
    const mounts = Array.from(packages.official, ([name, from]) => ({ from, to: path.join(packagesDir, name) }));
    for (const m of mounts) {
      if (fs.existsSync(m.to)) continue;
      // A mount needs a folder to sit on. Lake must not find it empty afterwards.
      fs.mkdirSync(m.to, { recursive: true });
      emptyDirs.push(m.to);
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
      lentManifest = manifestPath;
    }
    const lakeBuild = (targets: string[]) =>
      runUntrusted(status.lakePath!, ['build', ...targets], {
        cwd: projectDir,
        readable: cleanupDir !== null ? [] : [projectDir, ...siblingSrcDirs],
        writable: [cleanupDir !== null ? projectDir : lakeDir],
        mounts,
        readOnlyInside: [
          ...packageGitDirs,
          path.join(projectDir, 'lake-manifest.json'),
          path.join(projectDir, 'lean-toolchain'),
        ],
        env: { ...getLeanEnv(), TMPDIR: getSafeTmpDir() },
        timeoutMs: BUILD_TIMEOUT_MINUTES * 60_000,
      });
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
        `The Lean build did not finish in ${BUILD_TIMEOUT_MINUTES} minutes, so this proof was not checked.`,
      );
    }
    // The sandbox itself failed to start (for example Ubuntu 24.04 blocks bubblewrap by default)
    if (buildRes.code !== 0 && /^bwrap: /m.test(buildRes.stderr)) {
      throw new CouldNotCheckError(
        `The sandbox could not start, so this proof was not checked: ${buildRes.stderr.trim().slice(0, 300)}`,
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

    // Lean itself reports every declaration that uses sorry, including `example`s,
    // which never reach the compiled environment.
    const sorryWarnings = buildOutput
      .split(/\r?\n/)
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
    let referenceTheorem: string | undefined;
    if (referenceIsFile(options.referencePath)) {
      referenceDir = await compileReference(project, options.referencePath!);
      const refInspection = await inspectLeanModules({
        project,
        targetModules: [REFERENCE_MODULE],
        moduleFileMap: new Map([[REFERENCE_MODULE, path.resolve(options.referencePath!)]]),
        extraModuleDirs: [referenceDir],
      });
      const names = refInspection.theorems;
      referenceTheorem = (
        names.find((t) => t.name === options.theoremName) ??
        selectMainTheorem(names, undefined, options.referencePath)
      )?.name;
      if (!referenceTheorem) {
        throw new CouldNotCheckError(`The reference file ${options.referencePath} contains no theorem to compare with.`);
      }
    }
    const requested =
      options.theoremName ??
      (inspection.theorems.some((t) => t.name === referenceTheorem) ? referenceTheorem : undefined);
    const mainTheorem = selectMainTheorem(inspection.theorems, requested, primaryFile);

    // 5. Kernel replay via `leanchecker` (merged lean4checker)
    options.onProgress?.('lean-replay', 'Replaying compiled .olean files through leanchecker...');
    // Every untrusted module is replayed, not just the main one: a local helper file
    // could otherwise carry a declaration that was never kernel-checked.
    const replayModules = Array.from(new Set([...targetModules, ...inspection.untrustedModules]));
    const kernelReplay = await runLeanChecker(project, replayModules, proofDir ? [proofDir] : []);

    // 6. Optional reference formal statement comparison
    let referenceComparison: ReferenceComparisonResult | undefined;
    let referenceError: unknown;
    if (options.referencePath && mainTheorem) {
      options.onProgress?.('lean-reference', 'Comparing proved theorem term-by-term against reference statement...');
      try {
        const common = {
          project,
          solutionModule: mainTheorem.module ?? targetModules[0],
          solutionTheorem: mainTheorem.name,
          referenceSourceLabel: options.referencePath,
          proofDir,
        };
        if (referenceDir && referenceTheorem) {
          referenceComparison = await compareTypesInLean({ ...common, referenceDir, referenceTheorem });
          // For a single file, also ask Lean's official `lake comparator`. It needs the
          // same theorem name on both sides; both checks have to agree.
          if (referenceComparison.matched && cleanupDir !== null && primaryFile && referenceTheorem === mainTheorem.name) {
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
    const incomplete =
      passedMachineChecks && !kernelReplay.ran ? `${kernelReplay.output} Use a newer Lean version for this proof.` : undefined;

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
    if (lentManifest) fs.rmSync(lentManifest, { force: true });
    for (const dir of emptyDirs) {
      try {
        fs.rmdirSync(dir);
      } catch {
        // something was put there; leave it
      }
    }
    for (const dir of [cleanupDir, referenceDir, proofDir]) {
      if (!dir) continue;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}
