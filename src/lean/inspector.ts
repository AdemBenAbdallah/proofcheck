import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_AXIOMS,
  type LocalDefinitionInfo,
  type ReferenceComparisonResult,
  type TheoremInspection,
} from '../types.js';
import { runUntrusted } from '../sandbox.js';
import { INSPECTOR_PROGRAM } from './inspector-program.js';
import { findDeclarationLine } from './scanner.js';
import { getLeanEnv, getSafeTmpDir, readPinnedToolchain, whichBinary } from './toolchain.js';
import { computeTrustedRoots, type TrustedRoots } from './trust.js';

export interface KernelInspectionOutput {
  theorems: TheoremInspection[];
  trustedCodeViolations: Array<{
    name: string;
    kind: 'implemented_by' | 'extern' | 'unsafe' | 'axiom' | 'unproved';
    detail: string;
  }>;
  rawOutput: string;
  /** Modules that are NOT trusted library code (the proof's own files, unverified packages). */
  untrustedModules: string[];
  /** Packages that were not trusted, and why. */
  rejectedPackages: string[];
}

const MAX_LOCAL_DEFS = 400;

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

export function leanPathFor(projectDir: string): string {
  const entries = [path.join(projectDir, '.lake', 'build', 'lib', 'lean')];
  let packagesDir = path.join(projectDir, '.lake', 'packages');
  const manifestPath = path.join(projectDir, 'lake-manifest.json');
  let names: string[] = [];
  if (fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
        packagesDir?: string;
        packages?: Array<{ name?: string }>;
      };
      if (m.packagesDir) packagesDir = path.resolve(projectDir, m.packagesDir);
      names = (m.packages ?? []).map((p) => p.name ?? '').filter(Boolean);
    } catch {
      // ignore: no packages
    }
  }
  for (const n of names) {
    entries.push(path.join(packagesDir, n, '.lake', 'build', 'lib', 'lean'));
  }
  return entries.join(path.delimiter);
}

/**
 * Run the safe inspector program (see inspector-program.ts). The proof's code is
 * never executed: modules are read with `importModules (loadExts := false)`.
 */
async function runInspectorProgram(
  projectDir: string,
  job: Record<string, unknown>,
): Promise<{ json: unknown; combined: string }> {
  const leanPath = whichBinary('lean');
  if (!leanPath) throw new Error('Lean binary not found on PATH');
  const jobDir = fs.mkdtempSync(path.join(getSafeTmpDir(), 'inspect-'));
  const nonce = crypto.randomBytes(12).toString('hex');
  try {
    const programFile = path.join(jobDir, 'ProofcheckInspector.lean');
    const jobFile = path.join(jobDir, 'job.json');
    fs.writeFileSync(programFile, INSPECTOR_PROGRAM, 'utf8');
    fs.writeFileSync(jobFile, JSON.stringify(job), 'utf8');
    const res = await runUntrusted(
      leanPath,
      ['--run', programFile, nonce, jobFile],
      {
        cwd: jobDir,
        env: { ...getLeanEnv(), ...toolchainEnvFor(projectDir), LEAN_PATH: leanPathFor(projectDir) },
        timeoutMs: 600_000,
        readable: [projectDir],
        writable: [jobDir],
      },
    );
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n');
    const marker = `PROOFCHECK_${nonce}:`;
    const line = res.stdout.split(/\r?\n/).find((l) => l.startsWith(marker));
    if (!line || res.code !== 0) {
      throw new Error(`Lean inspector failed (exit ${res.code}):\n${combined.slice(0, 2000)}`);
    }
    return { json: JSON.parse(line.slice(marker.length)), combined };
  } finally {
    fs.rmSync(jobDir, { recursive: true, force: true });
  }
}

export async function inspectLeanModules(options: {
  projectDir: string;
  targetModules: string[];
  moduleFileMap: Map<string, string>;
  trustedRoots?: TrustedRoots;
}): Promise<KernelInspectionOutput> {
  const trust = options.trustedRoots ?? (await computeTrustedRoots(options.projectDir));
  const { json, combined } = await runInspectorProgram(options.projectDir, {
    mode: 'inspect',
    targets: options.targetModules,
    trustedRoots: trust.roots,
    maxLocalDefs: MAX_LOCAL_DEFS,
    allowedAxioms: [...ALLOWED_AXIOMS],
    solutionTheorem: '',
    referenceTheorem: '',
  });
  const parsed = json as {
    theorems: Array<{
      name: string;
      module: string;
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
    untrustedModules?: Array<{ module: string; olean: string }>;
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
        explicitValue: d.explicitValue
          ? d.explicitValue.length > 1500
            ? `${d.explicitValue.slice(0, 1500)} ...`
            : d.explicitValue
          : undefined,
        file: dFile,
        line: dLine,
        isInstance: Boolean(d.isInstance),
        instanceOfStandardClass: Boolean(d.instanceOfStandardClass),
      };
    });
    return {
      name: t.name,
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
      writtenInSource: sourceLine !== undefined,
    };
  });

  return {
    theorems,
    trustedCodeViolations: parsed.violations,
    rawOutput: combined,
    untrustedModules: (parsed.untrustedModules ?? []).map((m) => m.module),
    rejectedPackages: trust.rejectedPackages,
  };
}

/**
 * Term-by-term definitional equality check comparing a proved theorem's type with a
 * reference theorem's type (reference file, Mathlib constant, formal-conjectures file).
 */
export async function compareTypesInLean(options: {
  projectDir: string;
  solutionModule: string;
  solutionTheorem: string;
  referenceModule?: string;
  referenceTheorem: string;
  referenceSourceLabel: string;
}): Promise<ReferenceComparisonResult> {
  try {
    const { json } = await runInspectorProgram(options.projectDir, {
      mode: 'compare',
      targets: [options.solutionModule, ...(options.referenceModule ? [options.referenceModule] : [])],
      trustedRoots: [],
      maxLocalDefs: 0,
      allowedAxioms: [],
      solutionTheorem: options.solutionTheorem,
      referenceTheorem: options.referenceTheorem,
    });
    const parsed = json as {
      matched: boolean;
      provedType: string;
      referenceType: string;
      provedExplicit: string;
      referenceExplicit: string;
    };
    const diffSummary = parsed.matched
      ? `Term-by-term Lean kernel check confirmed exact type equivalence with reference \`${options.referenceTheorem}\`.`
      : [
          `Reference statement (\`${options.referenceTheorem}\`) does NOT match the proved theorem (\`${options.solutionTheorem}\`):`,
          `  Reference: ${parsed.referenceType}`,
          `  Proved:    ${parsed.provedType}`,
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
      referenceType: parsed.referenceType,
      provedType: parsed.provedType,
      diffSummary,
    };
  } catch (err) {
    return {
      referenceSource: options.referenceSourceLabel,
      referenceTheorem: options.referenceTheorem,
      tool: 'lean-defeq',
      matched: false,
      diffSummary: `Reference comparison failed:\n${err instanceof Error ? err.message.slice(0, 1200) : String(err)}`,
    };
  }
}
