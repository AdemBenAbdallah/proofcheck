import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_AXIOMS,
  type LocalDefinitionInfo,
  type ReferenceComparisonResult,
  type TheoremInspection,
} from '../types.js';
import { findDeclarationLine } from './scanner.js';
import { getLeanEnv, getSafeTmpDir, whichBinary } from './toolchain.js';
import { runUntrusted } from '../sandbox.js';
import { computeTrustedRoots, type TrustedRoots } from './trust.js';

export interface KernelInspectionOutput {
  theorems: TheoremInspection[];
  trustedCodeViolations: Array<{
    name: string;
    kind: 'implemented_by' | 'extern' | 'unsafe' | 'axiom';
    detail: string;
  }>;
  rawOutput: string;
  /** Modules that are NOT trusted library code (the proof's own files, unverified packages). */
  untrustedModules: string[];
  /** Packages that were not trusted, and why. */
  rejectedPackages: string[];
}

/**
 * Generates a Lean 4 MetaM inspection script that loads the target module(s)
 * and emits structured JSON with:
 * - all theorems/lemmas in the target module(s)
 * - exact pretty-printed type AND notation-free explicit kernel type
 * - full transitive axiom closure via `Lean.collectAxioms`
 * - transitive local (non-stdlib/non-Mathlib) definitions/instances used in the theorem's type
 * - environment-level detection of `implemented_by`, `extern`, `unsafe`, and custom `axiom`s
 */
function leanStr(s: string): string {
  return JSON.stringify(s);
}

const MAX_LOCAL_DEFS = 400;

function buildInspectorLeanScript(targetModules: string[], trustedRoots: string[]): string {
  const imports = targetModules.map((m) => `import ${m}`).join('\n');
  const modList = targetModules.map((m) => `\`${m}`).join(', ');
  const rootList = trustedRoots.map(leanStr).join(', ');
  return `import Lean
${imports}

open Lean Meta Elab Command

#eval show CommandElabM Unit from do
  let env ← getEnv
  let targetMods : List Name := [${modList}]
  let trustedRoots : List String := [${rootList}]
  let mut declJson : Array Json := #[]
  let mut violations : Array Json := #[]

  -- Trusted = the module's .olean lives under the toolchain or a verified official package.
  -- Never decided by module name: a proof may ship its own "Mathlib/..." files.
  let mut trusted : Std.HashSet Name := {}
  let mut moduleOrigins : Array Json := #[]
  for modName in env.header.moduleNames do
    let pathRes ← (findOLean modName).toBaseIO
    let p? ← match pathRes with
      | .ok p =>
        match (← (IO.FS.realPath p).toBaseIO) with
        | .ok rp => pure (some rp.toString)
        | .error _ => pure (some p.toString)
      | .error _ => pure none
    let isTrusted := match p? with
      | some p => trustedRoots.any (fun r => p.startsWith (r ++ "/"))
      | none => false
    if isTrusted then
      trusted := trusted.insert modName
    else
      moduleOrigins := moduleOrigins.push <| Json.mkObj [
        ("module", Json.str modName.toString),
        ("olean", Json.str (p?.getD ""))
      ]

  -- Trusted-code violations in every untrusted module
  for i in [:env.header.moduleNames.size] do
    let modName := env.header.moduleNames[i]!
    if trusted.contains modName then continue
    let modData := env.header.moduleData[i]!
    for name in modData.constNames do
      let some info := env.find? name | continue
      if let some impl := Lean.Compiler.getImplementedBy? env name then
        violations := violations.push <| Json.mkObj [
          ("name", Json.str name.toString),
          ("kind", Json.str "implemented_by"),
          ("detail", Json.str s!"{name} has @[implemented_by {impl}] in module {modName}")
        ]
      if (Lean.getExternAttrData? env name).isSome then
        violations := violations.push <| Json.mkObj [
          ("name", Json.str name.toString),
          ("kind", Json.str "extern"),
          ("detail", Json.str s!"{name} has @[extern] in module {modName}")
        ]
      -- partial defs compile to internal *._unsafe_rec helpers; those are harmless
      if info.isUnsafe && !name.isInternal then
        violations := violations.push <| Json.mkObj [
          ("name", Json.str name.toString),
          ("kind", Json.str "unsafe"),
          ("detail", Json.str s!"{name} is declared unsafe in module {modName}")
        ]
      match info with
      | .axiomInfo _ =>
        violations := violations.push <| Json.mkObj [
          ("name", Json.str name.toString),
          ("kind", Json.str "axiom"),
          ("detail", Json.str s!"Custom axiom {name} declared in module {modName}")
        ]
      | _ => pure ()

  let isLocalConst (c : Name) : Bool :=
    match env.getModuleIdxFor? c with
    | some idx => !trusted.contains env.header.moduleNames[idx.toNat]!
    | none => true

  for targetMod in targetMods do
    let some modIdx := env.getModuleIdx? targetMod | continue
    let modData := env.header.moduleData[modIdx.toNat]!
    for name in modData.constNames do
      if name.isInternal || name.isInternalDetail then continue
      let some info := env.find? name | continue
      match info with
      | .thmInfo _ =>
        let axioms ← liftCoreM (Lean.collectAxioms name)
        let prettyTy ← liftTermElabM do
          pure (← ppExpr info.type).pretty
        let explicitTy ← liftTermElabM do
          withOptions (fun o => ((o.setBool \`pp.notation false).setBool \`pp.explicit true)) do
            pure (← ppExpr info.type).pretty
        -- Every local constant the statement depends on, transitively, with no depth
        -- limit. Private (internal) names are included on purpose.
        let mut seen : Std.HashSet Name := {}
        let mut ldefs : Array Json := #[]
        let mut stack : Array Name := info.type.getUsedConstants
        let mut truncated := false
        while !stack.isEmpty do
          let c := stack.back!
          stack := stack.pop
          if seen.contains c then continue
          seen := seen.insert c
          if !isLocalConst c then continue
          let some cinfo := env.find? c | continue
          if ldefs.size >= ${MAX_LOCAL_DEFS} then
            truncated := true
            break
          let kind := match cinfo with
            | .thmInfo _ => "theorem"
            | .defnInfo _ => "def"
            | .axiomInfo _ => "axiom"
            | .opaqueInfo _ => "opaque"
            | .inductInfo _ => "inductive"
            | .ctorInfo _ => "ctor"
            | .recInfo _ => "recursor"
            | .quotInfo _ => "quot"
          let isInst := Lean.Meta.isInstanceCore env c
          let clsName? := cinfo.type.getForallBody.getAppFn.constName?
          let instOfTrustedClass := isInst && match clsName? with
            | some cls => !isLocalConst cls
            | none => false
          let tyStr ← liftTermElabM do pure (← ppExpr cinfo.type).pretty
          let valStr ← match cinfo with
            | .defnInfo d => liftTermElabM do pure (some (← ppExpr d.value).pretty)
            | _ => pure none
          let modName? := env.getModuleIdxFor? c |>.map (fun idx => env.header.moduleNames[idx.toNat]!)
          ldefs := ldefs.push <| Json.mkObj [
            ("name", Json.str c.toString),
            ("kind", Json.str kind),
            ("module", Json.str (modName?.map (·.toString) |>.getD "")),
            ("type", Json.str tyStr),
            ("value", match valStr with | some v => Json.str v | none => Json.null),
            ("isInstance", Json.bool isInst),
            ("instanceOfStandardClass", Json.bool instOfTrustedClass)
          ]
          stack := stack ++ cinfo.type.getUsedConstants
          match cinfo with
          | .defnInfo d => stack := stack ++ d.value.getUsedConstants
          | .opaqueInfo d => stack := stack ++ d.value.getUsedConstants
          | .inductInfo d => stack := stack ++ d.ctors.toArray
          | _ => pure ()
        declJson := declJson.push <| Json.mkObj [
          ("name", Json.str name.toString),
          ("module", Json.str targetMod.toString),
          ("prettyType", Json.str prettyTy),
          ("explicitType", Json.str explicitTy),
          ("axioms", Json.arr (axioms.map (fun a => Json.str a.toString))),
          ("localDefinitions", Json.arr ldefs),
          ("localDefinitionsTruncated", Json.bool truncated)
        ]
      | _ => pure ()

  let out := Json.mkObj [
    ("theorems", Json.arr declJson),
    ("violations", Json.arr violations),
    ("untrustedModules", Json.arr moduleOrigins)
  ]
  IO.println ("PROOFCHECK_INSPECT_JSON:" ++ out.compress)
`;
}

export async function inspectLeanModules(options: {
  projectDir: string;
  targetModules: string[];
  moduleFileMap: Map<string, string>;
  trustedRoots?: TrustedRoots;
}): Promise<KernelInspectionOutput> {
  const lakePath = whichBinary('lake');
  const leanPath = whichBinary('lean');
  if (!lakePath || !leanPath) {
    throw new Error('Lean/Lake binaries not found on PATH');
  }

  const tmpDir = getSafeTmpDir();
  const inspectFile = path.join(
    tmpDir,
    `proofcheck_inspect_${Date.now()}_${Math.random().toString(36).slice(2)}.lean`,
  );
  const trust = options.trustedRoots ?? (await computeTrustedRoots(options.projectDir));
  const script = buildInspectorLeanScript(options.targetModules, trust.roots);
  fs.writeFileSync(inspectFile, script, 'utf8');

  try {
    const res = await runUntrusted(
      lakePath,
      ['env', leanPath, inspectFile],
      {
        cwd: options.projectDir,
        writable: [options.projectDir],
        env: { ...getLeanEnv(), TMPDIR: tmpDir },
        timeoutMs: 120_000,
      },
    );
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n');
    const marker = 'PROOFCHECK_INSPECT_JSON:';
    const markerLine = combined
      .split(/\r?\n/)
      .find((line) => line.includes(marker));

    if (!markerLine) {
      throw new Error(
        `Lean kernel inspector failed (exit ${res.code}):\n${combined.slice(0, 2000)}`,
      );
    }

    const jsonText = markerLine.slice(markerLine.indexOf(marker) + marker.length);
    const parsed = JSON.parse(jsonText) as {
      theorems: Array<{
        name: string;
        module: string;
        prettyType: string;
        explicitType: string;
        axioms: string[];
        localDefinitions: Array<{
          name: string;
          kind: string;
          module: string;
          type: string;
          value: string | null;
          isInstance?: boolean;
          instanceOfStandardClass?: boolean;
        }>;
        localDefinitionsTruncated?: boolean;
      }>;
      violations: Array<{
        name: string;
        kind: 'implemented_by' | 'extern' | 'unsafe' | 'axiom';
        detail: string;
      }>;
      untrustedModules?: Array<{ module: string; olean: string }>;
    };

    const allowedSet = new Set<string>(ALLOWED_AXIOMS);

    const theorems: TheoremInspection[] = parsed.theorems.map((t) => {
      const file = options.moduleFileMap.get(t.module);
      const line = file ? findDeclarationLine(file, t.name) : undefined;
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
        file,
        line,
      };
    });

    return {
      theorems,
      trustedCodeViolations: parsed.violations,
      rawOutput: combined,
      untrustedModules: (parsed.untrustedModules ?? []).map((m) => m.module),
      rejectedPackages: trust.rejectedPackages,
    };
  } finally {
    try {
      fs.unlinkSync(inspectFile);
    } catch {
      // ignore
    }
  }
}

/**
 * Fallback / general term-by-term definitional equality check inside Lean's MetaM
 * comparing a proved theorem's type against a reference theorem's type (supporting
 * reference files, Mathlib constants, or formal-conjectures files).
 */
export async function compareTypesInLean(options: {
  projectDir: string;
  solutionModule: string;
  solutionTheorem: string;
  referenceModule?: string;
  referenceTheorem: string;
  referenceSourceLabel: string;
}): Promise<ReferenceComparisonResult> {
  const lakePath = whichBinary('lake');
  const leanPath = whichBinary('lean');
  if (!lakePath || !leanPath) {
    return {
      referenceSource: options.referenceSourceLabel,
      referenceTheorem: options.referenceTheorem,
      tool: 'none',
      matched: false,
      diffSummary: 'Lean/Lake binaries not found.',
    };
  }

  const tmpDir = getSafeTmpDir();
  const cmpFile = path.join(
    tmpDir,
    `proofcheck_refcmp_${Date.now()}_${Math.random().toString(36).slice(2)}.lean`,
  );

  const imports = [
    'import Lean',
    `import ${options.solutionModule}`,
    ...(options.referenceModule ? [`import ${options.referenceModule}`] : []),
  ].join('\n');

  const script = `${imports}

open Lean Meta Elab Command

#eval show CommandElabM Unit from do
  let env ← getEnv
  let solName := \`${options.solutionTheorem}
  let refName := \`${options.referenceTheorem}
  let some solInfo := env.find? solName | throwError s!"Solution theorem {solName} not found"
  let some refInfo := env.find? refName | throwError s!"Reference theorem {refName} not found"
  let (matched, solPretty, refPretty, solExpl, refExpl) ← liftTermElabM do
    let eq ← withTransparency .reducible (isDefEq solInfo.type refInfo.type)
    let solP ← ppExpr solInfo.type
    let refP ← ppExpr refInfo.type
    let (solE, refE) ← withOptions (fun o => ((o.setBool \`pp.notation false).setBool \`pp.explicit true)) do
      pure ((← ppExpr solInfo.type).pretty, (← ppExpr refInfo.type).pretty)
    pure (eq && solInfo.levelParams.length == refInfo.levelParams.length, solP.pretty, refP.pretty, solE, refE)
  let out := Json.mkObj [
    ("matched", Json.bool matched),
    ("provedType", Json.str solPretty),
    ("referenceType", Json.str refPretty),
    ("provedExplicit", Json.str solExpl),
    ("referenceExplicit", Json.str refExpl)
  ]
  IO.println ("PROOFCHECK_CMP_JSON:" ++ out.compress)
`;

  fs.writeFileSync(cmpFile, script, 'utf8');

  try {
    const res = await runUntrusted(lakePath, ['env', leanPath, cmpFile], {
      cwd: options.projectDir,
      writable: [options.projectDir],
      env: { ...getLeanEnv(), TMPDIR: tmpDir },
      timeoutMs: 120_000,
    });
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n');
    const marker = 'PROOFCHECK_CMP_JSON:';
    const line = combined.split(/\r?\n/).find((l) => l.includes(marker));
    if (!line) {
      return {
        referenceSource: options.referenceSourceLabel,
        referenceTheorem: options.referenceTheorem,
        tool: 'lean-defeq',
        matched: false,
        diffSummary: `Reference comparison failed to elaborate:\n${combined.slice(0, 1200)}`,
      };
    }
    const parsed = JSON.parse(line.slice(line.indexOf(marker) + marker.length)) as {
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
  } finally {
    try {
      fs.unlinkSync(cmpFile);
    } catch {
      // ignore
    }
  }
}

