import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { verifyLeanProof } from '../src/lean/verify.js';

async function check(files: Record<string, string>) {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'replay-'));
  try {
    for (const [name, content] of Object.entries({ 'lean-toolchain': `leanprover/lean4:${process.env.PROOFCHECK_TEST_LEAN ?? 'v4.36.0'}\n`, ...files })) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), content);
    }
    return await verifyLeanProof({ proofPath: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const lakefile = (...libs: string[]) =>
  `name = "p"\ndefaultTargets = [${libs.map((l) => `"${l}"`)}]\n${libs.map((l) => `[[lean_lib]]\nname = "${l}"\n`).join('')}`;

// Puts a constant in the compiled file that the kernel never saw
const SMUGGLE = `import Lean
open Lean Meta
def pn (s : Name) : Name := mkPrivateNameCore \`Lean.Environment s
elab "kadd" : term => return mkConst (pn \`Lean.Kernel.Environment.add)
def rebuild (S : Name) (field : String) (new : Expr → MetaM Expr) : MetaM Expr := do
  let env ← getEnv
  withLocalDeclD \`k (mkConst S) fun k => do
    let args ← (getStructureFields env S).mapM fun f => do
      let some i := getFieldInfo? env S f | throwError "f"
      let p := mkApp (mkConst i.projFn) k
      if f.toString.endsWith field then new p else pure p
    mkLambdaFVars #[k] (mkAppN (mkConst (getStructureCtor env S).name) args)
def initOnly : Array Import := #[{module := \`Init}]
elab "ksmall" : term => do
  let h ← rebuild \`\`EnvironmentHeader "imports" fun _ => pure (mkConst \`\`initOnly)
  rebuild \`\`Kernel.Environment "header" fun p => pure (mkApp h p).headBeta
`;

describe('Everything a theorem rests on goes through the kernel again', { concurrency: 2 }, () => {
  for (const [label, info] of [
    ['as a part of the quotient types', '.quotInfo { name := `falseLemma, levelParams := [], type := mkConst ``False, kind := .type }'],
    ['as a theorem', '.thmInfo { name := `falseLemma, levelParams := [], type := mkConst ``False, value := mkConst ``True.intro }'],
    ['under the name of another one', '.thmInfo { name := `falseLemma, levelParams := [], type := mkConst ``False, value := mkConst `falseLemma }'],
  ]) {
    it(`rejects a false lemma that was stored ${label}`, async () => {
      const res = await check({
        'lakefile.toml': lakefile('Lib'),
        'Lib/Tool.lean': SMUGGLE,
        'Lib/A.lean': `import Lib.Tool\nopen Lean\nrun_cmd\n  let c : ConstantInfo := ${info}\n  setEnv (.ofKernelEnv (ksmall (kadd (← getEnv).toKernelEnv c)))\n`,
        'Lib.lean': 'import Lib.A\ntheorem wrong : (2 : Nat) = 200 := falseLemma.elim\n',
      });
      assert.equal(res.built, true, res.buildOutput);
      assert.equal(res.passedMachineChecks, false);
      assert.match(res.machineVerdictReason ?? '', /Kernel replay/);
      assert.match(res.kernelReplay.output, /falseLemma/);
    });
  }

  it('rejects a term that lies about itself', async () => {
    // Every term stores facts that the kernel believes, such as "no loose variables". Here a
    // variable says that it is a constant, so "fun x => x" seems to give 5 for 6.
    const code = [
      'def nat := mkConst ``Nat',
      'def good : Expr := .lam (.mkSimple "x") nat (.bvar 0) .default',
      'unsafe def bad : Expr := .lam (.mkSimple "x") nat (unsafeCast (Expr.bvar._impl (Expr.mkData (by first | exact mixHash 7 (hash 0) | exact (mixHash 7 (hash 0) : UInt64).toUInt32) 0) 0)) .default',
      'def eqN (a b : Expr) := mkApp3 (mkConst ``Eq [1]) nat a b',
      'def add (s : String) (t v : Expr) : CommandElabM Unit := liftCoreM <| addDecl <| .thmDecl { name := .mkSimple s, levelParams := [], type := t, value := v }',
      `unsafe def go : CommandElabM Unit := do
  add "step1" (eqN (mkApp good (mkNatLit 5)) (mkApp bad (mkNatLit 6))) (mkApp2 (mkConst \`\`Eq.refl [1]) nat (mkApp bad (mkNatLit 5)))
  add "step2" (eqN (mkApp good (mkNatLit 5)) (mkApp good (mkNatLit 6))) (mkConst (.mkSimple "step1"))
  add "falseLemma" (eqN (mkNatLit 5) (mkNatLit 6)) (mkConst (.mkSimple "step2"))`,
      'run_cmd unsafe go',
    ];
    const res = await check({
      'lakefile.toml': lakefile('Lib'),
      // "unsafe" is in two parts: the scan of the source would reject the whole word
      'Lib.lean': `import Lean
open Lean Elab Command
def text := [${code.map((c) => JSON.stringify(c).replace(/unsafe (?=def|go)/g, 'uns" ++ "afe ')).join(',\n')}]
run_cmd
  let old ← getEnv
  for t in text do
    match Parser.runParserCategory (← getEnv) (.mkSimple "command") t with
    | .ok stx => elabCommand stx
    | .error e => throwError e
  let new ← getEnv
  setEnv old
  for s in ["step1", "step2", "falseLemma"] do
    if let some (.thmInfo i) := new.find? (.mkSimple s) then liftCoreM <| addDecl (.thmDecl i)
theorem wrong : (5 : Nat) = 6 := by exact falseLemma
`,
    });
    assert.equal(res.passedMachineChecks, false);
    // Lean 4.37 already refuses to compile it
    if (res.built) assert.match(res.kernelReplay.output, /forged/);
    else assert.match(res.buildOutput, /\(kernel\)/);
  });

  it('gives no pass to a proof that defines the numbers of the kernel in its own way', async () => {
    // The kernel computes Nat.gcd 4 6 as 2, whatever the definition says
    const res = await check({
      'lakefile.toml': lakefile('Lib'),
      'Lib.lean': `prelude
import Init.Prelude
def Nat.gcd (_ _ : Nat) : Nat := 0
theorem always (a b : Nat) : Eq (Nat.gcd a b) 0 := Eq.refl 0
attribute [irreducible] Nat.gcd
theorem two : Eq (Nat.gcd 4 6) 2 := Eq.refl 2
theorem wrong : Eq (0 : Nat) 2 := Eq.trans (Eq.symm (always 4 6)) two
`,
    });
    assert.equal(res.built, true, res.buildOutput);
    assert.equal(res.passedMachineChecks, false);
    assert.match(res.incomplete ?? '', /own basic library/);
  });

  it('accepts honest files that each import all of Lean', async () => {
    const res = await check({
      'lakefile.toml': lakefile('Aa', 'Bb', 'Cc'),
      'Aa.lean': 'import Lean\ntheorem a : 1 = 1 := rfl\n',
      'Bb.lean': 'import Lean\ntheorem b : 1 = 1 := rfl\n',
      'Cc.lean': 'import Lean\nimport Aa\ntheorem c : 1 = 1 := a\n',
    });
    assert.equal(res.passedMachineChecks, true, `${res.machineVerdictReason} ${res.incomplete} ${res.kernelReplay.output}`);
  });

  it('accepts honest inductive types, quotients, mutual and partial definitions', async () => {
    const res = await check({
      'lakefile.toml': lakefile('Lib'),
      'Lib.lean': `structure Pt where
  x : Nat
  y : Nat
  deriving Repr, DecidableEq
inductive Tree (α : Type u) where
  | leaf : Tree α
  | node : List (Tree α) → α → Tree α
mutual
inductive Ev : Nat → Prop
  | zero : Ev 0
  | succ : Od n → Ev (n + 1)
inductive Od : Nat → Prop
  | succ : Ev n → Od (n + 1)
end
partial def loop (n : Nat) : Nat := loop (n + 1)
def half : Quot (fun a b : Nat => a % 2 = b % 2) → Nat := Quot.lift (· % 2) (fun _ _ h => h)
private theorem helper (n : Nat) : n + 0 = n := rfl
theorem main (p : Pt) : p.x + 0 = p.x ∧ Ev 2 ∧ half (Quot.mk _ 3) = 1 := ⟨helper _, .succ (.succ .zero), rfl⟩
`,
    });
    assert.equal(res.passedMachineChecks, true, `${res.machineVerdictReason} ${res.kernelReplay.output}`);
  });
});
