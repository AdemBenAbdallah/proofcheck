import fs from 'node:fs';
import path from 'node:path';
import type {
  LeanMachineResult,
  ReferenceComparisonResult,
  StaticFlag,
  TheoremInspection,
} from '../types.js';
import { runLakeComparator, runLeanChecker } from './comparator.js';
import { runUntrusted, UnsafeProjectError } from '../sandbox.js';
import { compareTypesInLean, inspectLeanModules } from './inspector.js';
import { computeTrustedRoots } from './trust.js';
import { collectProjectLeanFiles, scanLeanSource } from './scanner.js';
import {
  detectToolchain,
  ensureMathlibCache,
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

const PER_MODULE_REPLAY_LIMIT = 30;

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

function fileToModuleName(projectDir: string, filePath: string): string {
  const rel = path.relative(projectDir, path.resolve(filePath));
  return rel
    .replace(/\.lean$/, '')
    .split(path.sep)
    .join('.');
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
  const pool = inPrimary.length > 0 ? inPrimary : theorems;
  const written = pool.filter((t) => t.writtenInSource);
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
  referenceFile?: string,
): {
  workDir: string;
  mainModule: string;
  refModule?: string;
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

  let refModule: string | undefined;
  if (referenceFile && fs.existsSync(referenceFile) && fs.statSync(referenceFile).isFile()) {
    refModule = 'ProofcheckRef';
    const refContent = fs.readFileSync(referenceFile, 'utf8');
    fs.writeFileSync(path.join(workDir, `${refModule}.lean`), refContent, 'utf8');
    extraLibs.push(refModule);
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
    refModule,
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
    return {
      toolchain: 'not installed',
      built: false,
      buildOutput:
        'Lean 4 / Lake is not installed on this machine. Run `proofcheck setup-lean` for guided installation.',
      allTheorems: [],
      staticFlags: [],
      kernelReplay: {
        tool: 'none',
        ran: false,
        passed: false,
        output: 'Skipped: Lean is not installed.',
      },
      passedMachineChecks: false,
      machineVerdictReason: 'Lean 4 toolchain is not installed.',
      durationMs: Date.now() - start,
    };
  }

  let projectDir: string;
  let cleanupDir: string | null = null;
  let targetModules: string[] = [];
  let moduleFileMap = new Map<string, string>();
  let filesToScan: string[] = [];
  let primaryFile: string | undefined;
  let pinnedToolchain: string;
  let refModule: string | undefined;
  let extraRefFiles: Array<{ relPath: string; content: string }> = [];

  if (isDir && isLeanProjectDir(absPath)) {
    projectDir = absPath;
    pinnedToolchain =
      readPinnedToolchain(projectDir) ??
      getDefaultToolchainString(status.leanVersion);
    filesToScan = collectProjectLeanFiles(projectDir);
    for (const f of filesToScan) {
      const mod = fileToModuleName(projectDir, f);
      moduleFileMap.set(mod, f);
      targetModules.push(mod);
    }
    // Prefer Main or project-named module as primary if present
    const mainCandidate = filesToScan.find(
      (f) => path.basename(f).toLowerCase() === 'main.lean',
    );
    primaryFile = mainCandidate ?? filesToScan[filesToScan.length - 1];
  } else {
    const enclosing = enclosingProject;
    if (enclosing && !options.referencePath) {
      projectDir = enclosing;
      pinnedToolchain =
        readPinnedToolchain(projectDir) ??
        getDefaultToolchainString(status.leanVersion);
      filesToScan = collectProjectLeanFiles(projectDir);
      for (const f of filesToScan) {
        const mod = fileToModuleName(projectDir, f);
        moduleFileMap.set(mod, f);
      }
      const mod = fileToModuleName(projectDir, absPath);
      targetModules = [mod];
      primaryFile = absPath;
    } else {
      pinnedToolchain = getDefaultToolchainString(status.leanVersion);
      const prep = prepareStandaloneWorkspace(
        absPath,
        pinnedToolchain,
        options.referencePath,
      );
      projectDir = prep.workDir;
      cleanupDir = prep.workDir;
      targetModules = [prep.mainModule];
      moduleFileMap = prep.moduleFileMap;
      filesToScan = prep.copiedFiles;
      primaryFile = absPath;
      refModule = prep.refModule;
      extraRefFiles = prep.extraRefFiles;
    }
  }

  const siblingSrcDirs = cleanupDir === null ? collectSiblingSrcDirs(projectDir) : [];
  for (const sdir of siblingSrcDirs) {
    for (const f of collectProjectLeanFiles(sdir)) {
      if (!filesToScan.includes(f)) filesToScan.push(f);
      const mod = fileToModuleName(sdir, f);
      if (!moduleFileMap.has(mod)) moduleFileMap.set(mod, f);
    }
  }

  try {
    // 1. Static source scan across ALL project / locally imported `.lean` files
    options.onProgress?.('lean-scan', `Scanning ${filesToScan.length} Lean file(s) for cheats and overrides...`);
    const staticFlags: StaticFlag[] = [];
    for (const f of filesToScan) {
      const src = fs.readFileSync(f, 'utf8');
      staticFlags.push(...scanLeanSource(src, f));
    }

    // 2. Ensure cached Mathlib build when applicable
    await ensureMathlibCache(projectDir, options.onProgress);

    // 3. Build with the pinned toolchain
    // Mount only verified official packages read-only inside projectDir so untrusted
    // third-party Lake dependencies can compile their own `.lake/build` while official
    // packages (like Mathlib) remain tamper-proof during the build.
    const preBuildTrust = await computeTrustedRoots(projectDir);
    const projectReal = (() => {
      const siblingSrcDirs = cleanupDir === null ? collectSiblingSrcDirs(projectDir) : [];
  for (const sdir of siblingSrcDirs) {
    for (const f of collectProjectLeanFiles(sdir)) {
      if (!filesToScan.includes(f)) filesToScan.push(f);
      const mod = fileToModuleName(sdir, f);
      if (!moduleFileMap.has(mod)) moduleFileMap.set(mod, f);
    }
  }

  try {
        return fs.realpathSync(projectDir);
      } catch {
        return path.resolve(projectDir);
      }
    })();
    const trustedPkgMounts = preBuildTrust.roots.filter((r) =>
      r.startsWith(projectReal + path.sep),
    );
    options.onProgress?.('lean-build', `Building with pinned toolchain (${pinnedToolchain})...`);
    const buildArgs =
      cleanupDir !== null ? ['build', ...targetModules] : ['build'];
    // In your own copy of a project, the proof may only write build results. It must not
    // change files that run later outside the sandbox, such as git hooks or editor settings.
    const lakeDir = path.join(projectDir, '.lake');
    const packagesDir = path.join(lakeDir, 'packages');
    const packageGitDirs = fs.existsSync(packagesDir)
      ? fs.readdirSync(packagesDir).map((p) => path.join(packagesDir, p, '.git')).filter((p) => staysInside(projectDir, p))
      : [];
    // Lake wants to create a missing manifest, but may not write in the project: lend it an
    // empty one. A project that needs packages could not get them here anyway (no network).
    const manifestPath = path.join(projectDir, 'lake-manifest.json');
    const lendManifest = cleanupDir === null && !fs.existsSync(manifestPath);
    if (lendManifest) {
      fs.writeFileSync(manifestPath, JSON.stringify({ version: 7, packagesDir: '.lake/packages', packages: [] }), 'utf8');
    }
    const buildRes = await runUntrusted(status.lakePath, buildArgs, {
      cwd: projectDir,
      readable: cleanupDir !== null ? [] : [projectDir, ...siblingSrcDirs],
      writable: [cleanupDir !== null ? projectDir : lakeDir],
      readOnlyInside: [
        ...trustedPkgMounts,
        ...packageGitDirs,
        path.join(projectDir, 'lake-manifest.json'),
        path.join(projectDir, 'lean-toolchain'),
      ],
      env: { ...getLeanEnv(), TMPDIR: getSafeTmpDir() },
      timeoutMs: 300_000,
    }).finally(() => {
      if (lendManifest) fs.rmSync(manifestPath, { force: true });
    });
    const buildOutput = [buildRes.stdout, buildRes.stderr]
      .filter(Boolean)
      .join('\n')
      .trim();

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

    // Lean itself reports every declaration that uses sorry, including `example`s,
    // which never reach the compiled environment.
    const sorryWarnings = buildOutput
      .split(/\r?\n/)
      .filter((l) => /declaration uses ['`]sorry['`]/.test(l));
    for (const w of sorryWarnings) {
      staticFlags.push({
        kind: 'sorry',
        severity: 'fatal',
        file: primaryFile ?? projectDir,
        line: Number(w.match(/:(\d+):\d+:/)?.[1] ?? 1),
        snippet: w.trim().slice(0, 200),
        message: 'Lean reported that a declaration uses `sorry` (for example through `stop` or an `example`).',
      });
    }

    // 4. Kernel environment inspection (#print axioms equivalent + explicit kernel types + local defs + env checks)
    options.onProgress?.('lean-inspect', 'Inspecting kernel axioms, desugared types, and local definitions...');
    const inspection = await inspectLeanModules({
      projectDir,
      targetModules,
      moduleFileMap,
    });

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

    const mainTheorem = selectMainTheorem(
      inspection.theorems,
      options.theoremName,
      primaryFile,
    );

    // 5. Kernel replay via `leanchecker` (merged lean4checker)
    options.onProgress?.('lean-replay', 'Replaying compiled .olean files through leanchecker...');
    // Every untrusted module is replayed, not just the main one: a local helper file
    // could otherwise carry a declaration that was never kernel-checked.
    // For small projects, replay each untrusted module individually (fast, skips Mathlib).
    // For large multi-module projects (>30 untrusted modules), run `leanchecker --fresh`
    // on the target modules so the entire transitive closure (every untrusted module
    // plus Mathlib) is replayed in a single fresh-kernel pass.
    const replayModules = Array.from(new Set([...targetModules, ...inspection.untrustedModules]));
    const kernelReplay =
      replayModules.length > PER_MODULE_REPLAY_LIMIT
        ? await runLeanChecker(projectDir, targetModules, { fresh: true })
        : await runLeanChecker(projectDir, replayModules);

    // 6. Optional reference formal statement comparison
    let referenceComparison: ReferenceComparisonResult | undefined;
    if (options.referencePath && mainTheorem) {
      options.onProgress?.('lean-reference', 'Comparing proved theorem term-by-term against reference statement...');
      const refIsFile =
        fs.existsSync(options.referencePath) &&
        fs.statSync(options.referencePath).isFile();

      if (refIsFile) {
        const refContent = fs.readFileSync(options.referencePath, 'utf8');
        const solContent = primaryFile ? fs.readFileSync(primaryFile, 'utf8') : '';
        // First try Lean's official `lake comparator` when the reference has the same theorem name
        const refHasSameName = new RegExp(
          `\\b(?:theorem|lemma)\\s+${mainTheorem.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
        ).test(refContent);

        if (refHasSameName && solContent && !isDir) {
          const cmpAttempt = await runLakeComparator({
            challengeSource: refContent,
            solutionSource: solContent,
            theoremName: mainTheorem.name,
            toolchain: pinnedToolchain,
            extraFiles: extraRefFiles,
          });
          if (cmpAttempt.available && cmpAttempt.result) {
            referenceComparison = {
              ...cmpAttempt.result,
              referenceSource: options.referencePath,
            };
          }
        }

        // Also run / fallback to Lean MetaM definitional equality check (extracts exact type diff too!)
        if (!referenceComparison || !referenceComparison.matched) {
          // Ensure ProofcheckRef module is built in projectDir
          if (refModule) {
            await runUntrusted(status.lakePath, ['build', refModule], {
              cwd: projectDir,
              writable: [projectDir],
              env: { ...getLeanEnv(), TMPDIR: getSafeTmpDir() },
              timeoutMs: 120_000,
            });
            const refInspect = await inspectLeanModules({
              projectDir,
              targetModules: [refModule],
              moduleFileMap: new Map([[refModule, path.resolve(options.referencePath)]]),
            });
            const refThm =
              refInspect.theorems.find((t) => t.name === mainTheorem.name) ??
              refInspect.theorems[refInspect.theorems.length - 1];
            if (refThm) {
              const defEqRes = await compareTypesInLean({
                projectDir,
                solutionModule: targetModules[0],
                solutionTheorem: mainTheorem.name,
                referenceModule: refModule,
                referenceTheorem: refThm.name,
                referenceSourceLabel: options.referencePath,
              });
              if (!referenceComparison) {
                referenceComparison = defEqRes;
              } else {
                // Enrich lake comparator failure with exact type diff
                referenceComparison.referenceType = defEqRes.referenceType;
                referenceComparison.provedType = defEqRes.provedType;
                if (!defEqRes.matched) {
                  referenceComparison.diffSummary += `\n${defEqRes.diffSummary}`;
                }
              }
            }
          }
        }
      } else {
        // Treat referencePath as a constant name already in environment (e.g., Mathlib theorem name)
        referenceComparison = await compareTypesInLean({
          projectDir,
          solutionModule: targetModules[0],
          solutionTheorem: mainTheorem.name,
          referenceTheorem: options.referencePath,
          referenceSourceLabel: options.referencePath,
        });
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

    if (!passedMachineChecks && inspection.rejectedPackages.length > 0) {
      machineVerdictReason = `${machineVerdictReason ?? 'Machine checks failed.'} These packages were not trusted as library code, so their contents were checked like the proof's own files: ${inspection.rejectedPackages.join('; ')}.`;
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
      passedMachineChecks,
      machineVerdictReason,
      durationMs: Date.now() - start,
    };
  } finally {
    if (cleanupDir) {
      const siblingSrcDirs = cleanupDir === null ? collectSiblingSrcDirs(projectDir) : [];
  for (const sdir of siblingSrcDirs) {
    for (const f of collectProjectLeanFiles(sdir)) {
      if (!filesToScan.includes(f)) filesToScan.push(f);
      const mod = fileToModuleName(sdir, f);
      if (!moduleFileMap.has(mod)) moduleFileMap.set(mod, f);
    }
  }

  try {
        fs.rmSync(cleanupDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}
