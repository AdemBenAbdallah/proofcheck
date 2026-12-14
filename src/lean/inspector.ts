import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_AXIOMS,
  type LocalDefinitionInfo,
  type ReferenceComparisonResult,
  type TheoremInspection,
} from '../types.js';
import { findDeclarationLine } from './scanner.js';
import { getLeanEnv, getSafeTmpDir, runProcess, whichBinary } from './toolchain.js';

export interface KernelInspectionOutput {
  theorems: TheoremInspection[];
  trustedCodeViolations: Array<{
    name: string;
    kind: 'implemented_by' | 'extern' | 'unsafe' | 'axiom';
    detail: string;
  }>;
  rawOutput: string;
}

const STANDARD_MODULE_PREFIXES = [
  'Init',
  'Std',
  'Lean',
  'Mathlib',
  'Batteries',
  'Aesop',
  'Qq',
  'ProofWidgets',
  'ImportGraph',
  'Plausible',
];

function isStandardModule(modName: string): boolean {
  return STANDARD_MODULE_PREFIXES.some(
    (p) => modName === p || modName.startsWith(`${p}.`),
  );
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
function buildInspectorLeanScript(targetModules: string[]): string {
  const imports = targetModules.map((m) => `import ${m}`).join('\n');
  const modList = targetModules.map((m) => `\`${m}`).join(', ');
  return `import Lean
${imports}

open Lean Meta Elab Command

private def isStdMod (m : Name) : Bool :=
  let s := m.toString
  ${STANDARD_MODULE_PREFIXES.map((p) => `s == "${p}" || s.startsWith "${p}."`).join(' || ')}

#eval show CommandElabM Unit from do
  let env ← getEnv
  let targetMods : List Name := [${modList}]
  let mut declJson : Array Json := #[]
  let mut localDefsJson : Array Json := #[]
  let mut seenLocal : Std.HashSet Name := {}
  let mut violations : Array Json := #[]

  -- Inspect all declarations in all non-standard modules for trusted-code violations
  for i in [:env.header.moduleNames.size] do
    let modName := env.header.moduleNames[i]!
    if isStdMod modName then continue
    let modData := env.header.moduleData[i]!
    for name in modData.constNames do
      if name.isInternal || name.isInternalDetail then continue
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
      if info.isUnsafe then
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

  -- Collect local definitions transitively referenced by an expression
  let rec collectLocalDefs (depth : Nat) (e : Expr) (seen : Std.HashSet Name) (acc : Array Json) : CommandElabM (Std.HashSet Name × Array Json) := do
    if depth == 0 then return (seen, acc)
    let mut s := seen
    let mut a := acc
    for c in e.getUsedConstants do
      if s.contains c then continue
      if c.isInternal || c.isInternalDetail then continue
      let modName? := env.getModuleIdxFor? c |>.map (fun idx => env.header.moduleNames[idx.toNat]!)
      let isLocal := match modName? with
        | some m => !isStdMod m
        | none => true
      if !isLocal then continue
      s := s.insert c
      if let some info := env.find? c then
        let kind := match info with
          | .thmInfo _ => "theorem"
          | .defnInfo _ => "def"
          | .axiomInfo _ => "axiom"
          | .opaqueInfo _ => "opaque"
          | .inductInfo _ => "inductive"
          | .ctorInfo _ => "ctor"
          | .recInfo _ => "recursor"
          | .quotInfo _ => "quot"
        let tyStr ← liftTermElabM do pure (← ppExpr info.type).pretty
        let valStr ← match info with
          | .defnInfo d => liftTermElabM do pure (some (← ppExpr d.value).pretty)
          | _ => pure none
        a := a.push <| Json.mkObj [
          ("name", Json.str c.toString),
          ("kind", Json.str kind),
          ("module", Json.str (modName?.map (·.toString) |>.getD "")),
          ("type", Json.str tyStr),
          ("value", match valStr with | some v => Json.str v | none => Json.null)
        ]
        let (s1, a1) ← collectLocalDefs (depth - 1) info.type s a
        s := s1
        a := a1
        if let .defnInfo d := info then
          let (s2, a2) ← collectLocalDefs (depth - 1) d.value s a
          s := s2
          a := a2
    return (s, a)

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
        let (_, ldefs) ← collectLocalDefs 4 info.type {} #[]
        declJson := declJson.push <| Json.mkObj [
          ("name", Json.str name.toString),
          ("module", Json.str targetMod.toString),
          ("prettyType", Json.str prettyTy),
          ("explicitType", Json.str explicitTy),
          ("axioms", Json.arr (axioms.map (fun a => Json.str a.toString))),
          ("localDefinitions", Json.arr ldefs)
        ]
      | _ => pure ()

  let out := Json.mkObj [
    ("theorems", Json.arr declJson),
    ("violations", Json.arr violations)
  ]
  IO.println ("PROOFCHECK_INSPECT_JSON:" ++ out.compress)
`;
}

export async function inspectLeanModules(options: {
  projectDir: string;
  targetModules: string[];
  moduleFileMap: Map<string, string>;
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
  const script = buildInspectorLeanScript(options.targetModules);
  fs.writeFileSync(inspectFile, script, 'utf8');

  try {
    const res = await runProcess(
      lakePath,
      ['env', leanPath, inspectFile],
      {
        cwd: options.projectDir,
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
        }>;
      }>;
      violations: Array<{
        name: string;
        kind: 'implemented_by' | 'extern' | 'unsafe' | 'axiom';
        detail: string;
      }>;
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
        file,
        line,
      };
    });

    return {
      theorems,
      trustedCodeViolations: parsed.violations,
      rawOutput: combined,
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
    const res = await runProcess(lakePath, ['env', leanPath, cmpFile], {
      cwd: options.projectDir,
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

export { isStandardModule };
