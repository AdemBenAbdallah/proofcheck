import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALLOWED_AXIOMS,
  type LocalDefinitionInfo,
  type ReferenceComparisonResult,
  type TheoremInspection,
} from '../types.js';
import { CouldNotCheckError } from '../errors.js';
import { isSandboxDisabled, runUntrusted, UnsafeProjectError } from '../sandbox.js';
import { INSPECTOR_PROGRAM } from './inspector-program.js';
import { findDeclarationLine } from './scanner.js';
import { detectToolchain, getLeanEnv, getSafeTmpDir, mustNotBeKilled, readPinnedToolchain, whichBinary } from './toolchain.js';
import { readManifest } from './packages.js';

export interface KernelInspectionOutput {
  theorems: TheoremInspection[];
  trustedCodeViolations: Array<{
    name: string;
    kind: 'implemented_by' | 'extern' | 'unsafe' | 'axiom' | 'unproved';
    detail: string;
  }>;
  rawOutput: string;
  /** Why the kernel did not accept the proof's declarations when they were sent to it again */
  replayError?: string;
  /** The proof does not load Lean's own basic library, so it can redefine what the kernel computes with. */
  withoutInit: boolean;
  /** Modules that are NOT trusted library code (the proof's own files, unverified packages). */
  untrustedModules: string[];
  /** Those of them that belong to a downloaded package, not to the proof's own files */
  packageModules: string[];
}

const MAX_LOCAL_DEFS = 400;

/** A built project, and which compiled files next to it count as library code. */
export interface LeanProject {
  dir: string;
  /** Official packages by name, and the folder of the copy to use (see packages.ts) */
  official: Map<string, string>;
  /** The Lean toolchain and the official packages */
  trustedRoots: string[];
}

/**
 * The module search path, built by proofcheck itself from the project layout.
 * We do not use `lake env`: that would evaluate the proof's lakefile, which could
 * point Lean at other files.
 */
/** The project's pinned toolchain, so the inspector reads .olean files with the Lean that wrote them. */
export function toolchainEnvFor(projectDir: string): NodeJS.ProcessEnv {
  const tc = readPinnedToolchain(projectDir);
  return tc ? { ELAN_TOOLCHAIN: tc } : {};
}

export function moduleDirsFor(project: LeanProject, extraModuleDirs: string[] = []): string[] {
  const manifest = readManifest(project.dir);
  const packagesDir = path.resolve(project.dir, manifest?.packagesDir ?? '.lake/packages');
  const others = (manifest?.packages ?? [])
    .filter((p) => p.name && !project.official.has(p.name))
    .map((p) => (p.type === 'path' && p.dir ? path.resolve(project.dir, p.dir) : path.join(packagesDir, p.name!)));
  const lib = (d: string) => path.join(d, '.lake', 'build', 'lib', 'lean');
  const ofProof = [...extraModuleDirs, ...[project.dir, ...others].map(lib)];
  // Lean takes the first folder that has a module. The proof's own code runs during the
  // build and can leave any file there, so its files may never stand in for Lean itself.
  for (const dir of ofProof) {
    for (const name of ['Init', 'Std', 'Lean', 'Lake']) {
      if (fs.existsSync(path.join(dir, name)) || fs.existsSync(path.join(dir, `${name}.olean`))) {
        throw new UnsafeProjectError(
          `proofcheck won't check this proof: it holds compiled files named ${name} (in ${dir}), which would take the place of Lean's own library.`,
        );
      }
    }
  }
  return [...ofProof, ...Array.from(project.official.values(), lib)];
}

export function leanPathFor(project: LeanProject, extraModuleDirs: string[] = []): string {
  return moduleDirsFor(project, extraModuleDirs).join(path.delimiter);
}

/**
 * The inspector program, compiled once per Lean version: that takes longer than most checks.
 * No proof can get at the folder, because the sandbox hides it from every build. Without the
 * sandbox that is not so, and it is compiled anew for each check.
 */
async function compiledInspector(projectDir: string, leanPath: string): Promise<{ dir: string; done: () => void }> {
  const { leanVersion, toolchainBin } = detectToolchain(projectDir);
  const key = crypto.createHash('sha256').update(JSON.stringify([INSPECTOR_PROGRAM, leanVersion, toolchainBin])).digest('hex').slice(0, 20);
  const parent = path.join(os.homedir(), '.cache', 'proofcheck', 'inspector');
  const dir = path.join(parent, key);
  if (!isSandboxDisabled() && isWhole(dir)) return { dir, done: () => {} };
  fs.mkdirSync(parent, { recursive: true });
  // What a check that was stopped halfway left behind
  for (const name of fs.readdirSync(parent).filter((n) => n.startsWith('.new-'))) {
    const old = path.join(parent, name);
    if (Date.now() - (fs.statSync(old, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > 24 * 3600_000) {
      fs.rmSync(old, { recursive: true, force: true });
    }
  }
  const made = fs.mkdtempSync(path.join(parent, '.new-'));
  const discard = () => fs.rmSync(made, { recursive: true, force: true });
  try {
    fs.writeFileSync(path.join(made, 'ProofcheckInspector.lean'), INSPECTOR_PROGRAM);
    fs.writeFileSync(path.join(made, 'Run.lean'), 'import ProofcheckInspector\n');
    const res = await runUntrusted(leanPath, ['-o', 'ProofcheckInspector.olean', 'ProofcheckInspector.lean'], {
      cwd: made,
      env: { ...getLeanEnv(), ...toolchainEnvFor(projectDir), LEAN_PATH: undefined },
      timeoutMs: 600_000,
      writable: [made],
    });
    mustNotBeKilled(res);
    if (res.code !== 0) throw new Error(`Lean inspector failed (exit ${res.code}):\n${[res.stdout, res.stderr].join('\n').slice(0, 2000)}`);
    fs.writeFileSync(path.join(made, 'sha256'), sumOf(made));
  } catch (err) {
    discard();
    throw err;
  }
  if (isSandboxDisabled()) return { dir: made, done: discard };
  try {
    // A damaged one makes way
    if (fs.existsSync(dir) && !isWhole(dir)) fs.renameSync(dir, path.join(made, 'damaged'));
    fs.renameSync(made, dir);
    fs.rmSync(path.join(dir, 'damaged'), { recursive: true, force: true });
    return { dir, done: () => {} };
  } catch {
    // Another check was faster
    return { dir: made, done: discard };
  }
}

const sumOf = (dir: string) =>
  ['ProofcheckInspector.olean', 'Run.lean']
    .map((f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex'))
    .join(' ');

function isWhole(dir: string): boolean {
  try {
    return fs.readFileSync(path.join(dir, 'sha256'), 'utf8') === sumOf(dir);
  } catch {
    return false;
  }
}

/**
 * Run the safe inspector program (see inspector-program.ts). The proof's code is
 * never executed: modules are read with `importModules (loadExts := false)`.
 */
async function runInspectorProgram(
  project: LeanProject,
  job: Record<string, unknown>,
  extraModuleDirs: string[] = [],
): Promise<{ json: unknown; combined: string }> {
  const leanPath = whichBinary('lean');
  if (!leanPath) throw new Error('Lean binary not found on PATH');
  const { dir: program, done } = await compiledInspector(project.dir, leanPath);
  const jobDir = fs.mkdtempSync(path.join(getSafeTmpDir(), 'inspect-'));
  const nonce = crypto.randomBytes(12).toString('hex');
  try {
    const jobFile = path.join(jobDir, 'job.json');
    fs.writeFileSync(jobFile, JSON.stringify({ ...job, searchPath: moduleDirsFor(project, extraModuleDirs) }), 'utf8');
    const res = await runUntrusted(
      leanPath,
      ['--run', path.join(program, 'Run.lean'), nonce, jobFile],
      {
        cwd: jobDir,
        env: { ...getLeanEnv(), ...toolchainEnvFor(project.dir), LEAN_PATH: program },
        timeoutMs: 600_000,
        readable: [program, project.dir, ...project.official.values(), ...extraModuleDirs],
        writable: [jobDir],
      },
    );
    mustNotBeKilled(res);
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n');
    const marker = `PROOFCHECK_${nonce}:`;
    const line = res.stdout.split(/\r?\n/).find((l) => l.startsWith(marker));
    if (!line || res.code !== 0) {
      throw new Error(`Lean inspector failed (exit ${res.code}):\n${combined.slice(0, 2000)}`);
    }
    return { json: JSON.parse(line.slice(marker.length)), combined };
  } finally {
    fs.rmSync(jobDir, { recursive: true, force: true });
    done();
  }
}

export async function inspectLeanModules(options: {
  project: LeanProject;
  targetModules: string[];
  moduleFileMap: Map<string, string>;
  /** More folders of compiled modules (a file compiled on its own, a reference statement) */
  extraModuleDirs?: string[];
}): Promise<KernelInspectionOutput> {
  const { json, combined } = await runInspectorProgram(options.project, {
    mode: 'inspect',
    targets: options.targetModules,
    trustedRoots: options.project.trustedRoots,
    maxLocalDefs: MAX_LOCAL_DEFS,
    allowedAxioms: [...ALLOWED_AXIOMS],
    solutionIndex: null,
    referenceTheorem: '',
    referenceModule: '',
    referenceIndex: null,
  }, options.extraModuleDirs);
  const parsed = json as {
    theorems: Array<{
      name: string;
      module: string;
      index: number;
      oddNames: boolean;
      oddText: boolean;
      inlineInstance: boolean;
      unusualInstances: string[];
      kernelName: string;
      readableType: string;
      prettyType: string;
      explicitType: string;
      line?: number | null;
      axioms: string[];
      localDefinitions: Array<{
        name: string;
        kind: string;
        module: string;
        type: string;
        value: string | null;
        explicitType?: string | null;
        explicitValue?: string | null;
        isInstance?: boolean;
        instanceOfStandardClass?: boolean;
      }>;
      localDefinitionsTruncated?: boolean;
      junkValueOperations?: string[];
    }>;
    violations: Array<{
      name: string;
      kind: 'implemented_by' | 'extern' | 'unsafe' | 'axiom' | 'unproved';
      detail: string;
    }>;
    replayError?: string | null;
    withoutInit?: boolean;
    untrustedModules?: Array<{ module: string; package: boolean }>;
  };

  const allowedSet = new Set<string>(ALLOWED_AXIOMS);
  const theorems: TheoremInspection[] = parsed.theorems.map((t) => {
    const file = options.moduleFileMap.get(t.module);
    const sourceLine = file ? findDeclarationLine(file, t.name) : undefined;
    const line = t.line ?? sourceLine;
    const disallowedAxioms = t.axioms.filter((a) => !allowedSet.has(a));
    const hasSorryAx = t.axioms.some((a) => a === 'sorryAx' || a.endsWith('.sorryAx'));
    const localDefinitions: LocalDefinitionInfo[] = t.localDefinitions.map((d) => {
      const dFile = d.module ? options.moduleFileMap.get(d.module) : undefined;
      const dLine = dFile ? findDeclarationLine(dFile, d.name) : undefined;
      return {
        name: d.name,
        kind: d.kind,
        type: d.type,
        value: d.value ?? undefined,
        explicitType: d.explicitType ?? undefined,
        explicitValue: d.explicitValue ?? undefined,
        file: dFile,
        line: dLine,
        isInstance: Boolean(d.isInstance),
        instanceOfStandardClass: Boolean(d.instanceOfStandardClass),
      };
    });
    return {
      name: t.name,
      index: t.index,
      oddNames: Boolean(t.oddNames),
      oddText: Boolean(t.oddText),
      inlineInstance: Boolean(t.inlineInstance),
      unusualInstances: Array.from(new Set(t.unusualInstances)),
      kernelName: t.kernelName,
      readableType: t.readableType,
      prettyType: t.prettyType,
      explicitType: t.explicitType,
      axioms: t.axioms,
      disallowedAxioms,
      hasSorryAx,
      localDefinitions,
      localDefinitionsTruncated: Boolean(t.localDefinitionsTruncated),
      junkValueOperations: t.junkValueOperations ?? [],
      file,
      line,
      module: t.module,
      writtenInSource: sourceLine !== undefined,
    };
  });

  const untrusted = (parsed.untrustedModules ?? []).map((m) => ({
    name: m.module.replace(/[«»]/g, ''),
    package: m.package,
  }));
  return {
    theorems,
    trustedCodeViolations: parsed.violations,
    rawOutput: combined,
    replayError: parsed.replayError ?? undefined,
    withoutInit: parsed.withoutInit !== false,
    untrustedModules: untrusted.map((m) => m.name),
    packageModules: untrusted.filter((m) => m.package).map((m) => m.name),
  };
}

/** A name that code inside the proof cannot know, so it cannot leave a file of that name. */
export const REFERENCE_MODULE = `ProofcheckRef${crypto.randomBytes(8).toString('hex')}`;
export const PROOF_MODULE = `ProofcheckProof${crypto.randomBytes(8).toString('hex')}`;

/**
 * Compile one `.lean` file on its own, next to the project and never inside it, with the
 * project's packages and compiled files available for its imports.
 */
export async function compileAlone(
  project: LeanProject,
  file: string,
  moduleName: string,
  timeoutMs: number,
): Promise<{ dir: string; code: number; timedOut: boolean; output: string }> {
  const leanPath = whichBinary('lean');
  if (!leanPath) throw new CouldNotCheckError('Lean binary not found on PATH');
  const dir = fs.mkdtempSync(path.join(getSafeTmpDir(), 'alone-'));
  const source = path.join(dir, `${moduleName}.lean`);
  fs.copyFileSync(file, source);
  const res = await runUntrusted(
    leanPath,
    ['-R', dir, '-o', path.join(dir, `${moduleName}.olean`), source],
    {
      cwd: dir,
      env: { ...getLeanEnv(), ...toolchainEnvFor(project.dir), LEAN_PATH: leanPathFor(project) },
      timeoutMs,
      readable: [project.dir, ...project.official.values()],
      writable: [dir],
    },
  );
  try {
    mustNotBeKilled(res);
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
  const output = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
  // The code in the file could write in this folder too. Keep only what Lean made.
  const kept = fs.mkdtempSync(path.join(getSafeTmpDir(), 'alone-'));
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(`${moduleName}.olean`) && fs.lstatSync(path.join(dir, name)).isFile()) {
      fs.copyFileSync(path.join(dir, name), path.join(kept, name));
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return { dir: kept, code: res.code, timedOut: res.timedOut, output };
}

/** Compile a reference statement. Returns the folder that holds it. */
export async function compileReference(project: LeanProject, referenceFile: string): Promise<string> {
  const res = await compileAlone(project, referenceFile, REFERENCE_MODULE, 300_000);
  if (res.code !== 0) {
    fs.rmSync(res.dir, { recursive: true, force: true });
    throw new CouldNotCheckError(
      `The reference file ${referenceFile} does not compile with this project's packages, so the proof was not compared with it:\n${res.output.slice(0, 1200)}`,
    );
  }
  return res.dir;
}

/**
 * Term-by-term definitional equality check comparing a proved theorem's type with a
 * reference theorem's type (a compiled reference file, or a constant such as a Mathlib theorem).
 * Throws CouldNotCheckError when the comparison could not be made.
 */
export async function compareTypesInLean(options: {
  project: LeanProject;
  /** The theorem that was inspected */
  solution: TheoremInspection;
  /** Folder returned by compileReference; leave out when the reference is a constant */
  referenceDir?: string;
  /** Folder of the proof file, when it was compiled on its own */
  proofDir?: string;
  referenceTheorem: string;
  /** Place of that theorem in the reference file */
  referenceIndex?: number;
  referenceSourceLabel: string;
}): Promise<ReferenceComparisonResult> {
  let parsed: {
    matched: boolean;
    otherNames: boolean;
    proofFiles: string[];
    differingDefinitions: string[];
    provedType: string;
    referenceType: string;
    provedExplicit: string;
    referenceExplicit: string;
  };
  try {
    const { json } = await runInspectorProgram(
      options.project,
      {
        mode: 'compare',
        targets: [options.solution.module],
        trustedRoots: options.project.trustedRoots,
        maxLocalDefs: 0,
        allowedAxioms: [],
        solutionIndex: options.solution.index ?? null,
        referenceTheorem: options.referenceTheorem,
        referenceModule: options.referenceDir ? REFERENCE_MODULE : '',
        referenceIndex: options.referenceIndex ?? null,
      },
      [options.referenceDir, options.proofDir].filter((d) => d !== undefined),
    );
    parsed = json as typeof parsed;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new CouldNotCheckError(
      /is not a statement/.test(msg)
        ? `The reference \`${options.referenceTheorem}\` is not a statement (a theorem, or a definition of type Prop), so nothing was compared.`
        : /Reference theorem .* not found/.test(msg)
        ? `The reference \`${options.referenceTheorem}\` is not a file, and no theorem of that name is available to this proof, so nothing was compared.`
        : `The reference comparison could not run:\n${msg.slice(0, 1200)}`,
    );
  }
  const diffSummary = parsed.matched
    ? `Lean found the proved statement equal to the reference \`${options.referenceTheorem}\`.` +
      (parsed.proofFiles.length > 0
        ? ` But the reference itself uses files that come with the proof or from an unofficial package (${parsed.proofFiles.join(', ')}), and those can change what it says.`
        : '')
    : [
        `Reference statement (\`${options.referenceTheorem}\`) does NOT match the proved theorem (\`${options.solution.name}\`):`,
        `  Reference: ${parsed.referenceType}`,
        `  Proved:    ${parsed.provedType}`,
        ...(parsed.differingDefinitions.length > 0
          ? [`  Defined differently (or missing) in the proof: ${parsed.differingDefinitions.join(', ')}`]
          : []),
        ...(parsed.referenceExplicit !== parsed.provedExplicit
          ? [
              `  Reference (explicit kernel): ${parsed.referenceExplicit}`,
              `  Proved (explicit kernel):    ${parsed.provedExplicit}`,
            ]
          : []),
      ].join('\n');
  return {
    referenceSource: options.referenceSourceLabel,
    referenceTheorem: options.referenceTheorem,
    tool: 'lean-defeq',
    matched: parsed.matched,
    otherNames: parsed.otherNames,
    referenceType: parsed.referenceType,
    provedType: parsed.provedType,
    proofFilesUsed: parsed.proofFiles,
    diffSummary,
  };
}
