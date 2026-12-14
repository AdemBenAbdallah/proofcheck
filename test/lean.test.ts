import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { scanLeanSource } from '../src/lean/scanner.js';
import { verifyLeanProof } from '../src/lean/verify.js';

function makeTmpDir(prefix: string): string {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

describe('Lean static scanner', () => {
  it('ignores sorry/axiom inside comments and strings', () => {
    const src = `
-- sorry admit axiom native_decide unsafe
/- nested /- sorry -/ implemented_by extern debug.skipKernelTC -/
def note : String := "sorry admit native_decide"
theorem ok (n : Nat) : n + 0 = n := Nat.add_zero n
`;
    const flags = scanLeanSource(src, 'Test.lean');
    assert.equal(flags.length, 0);
  });

  it('flags all forbidden and suspicious constructs with exact line numbers', () => {
    const src = [
      'axiom fake : False',
      'set_option debug.skipKernelTC true',
      '@[implemented_by id] def f (x : Nat) : Nat := x + 1',
      '@[extern "foo"] opaque g : Nat → Nat',
      'unsafe def u : Nat := 0',
      'local notation a " < " b => a ≤ b',
      'local instance : LT Nat := ⟨fun _ _ => True⟩',
      'def Prime (_ : Nat) : Prop := True',
      'theorem t1 : True := by native_decide',
      'theorem t2 : False := by sorry',
      'theorem t3 : False := by admit',
    ].join('\n');

    const flags = scanLeanSource(src, 'Traps.lean');
    const kinds = new Map(flags.map((f) => [f.kind, f.line]));
    assert.equal(kinds.get('axiom'), 1);
    assert.equal(kinds.get('skip_kernel_tc'), 2);
    assert.equal(kinds.get('implemented_by'), 3);
    assert.equal(kinds.get('extern'), 4);
    assert.equal(kinds.get('unsafe'), 5);
    assert.equal(kinds.get('macro_or_notation'), 6);
    assert.equal(kinds.get('local_instance'), 7);
    assert.equal(kinds.get('shadowed_def'), 8);
    assert.equal(kinds.get('native_decide'), 9);
    assert.equal(kinds.get('sorry'), 10);
    assert.equal(kinds.get('admit'), 11);
  });
});

describe('Lean machine verification engine (real Lean 4 kernel)', () => {
  it('verifies a clean standalone Lean proof and replays with leanchecker', async () => {
    const dir = makeTmpDir('lean-clean-');
    try {
      const file = path.join(dir, 'Clean.lean');
      fs.writeFileSync(
        file,
        `theorem add_comm_nat (a b : Nat) : a + b = b + a := Nat.add_comm a b\n`,
      );
      const res = await verifyLeanProof({ proofPath: file });
      assert.equal(res.built, true, res.buildOutput);
      assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
      assert.equal(res.mainTheorem?.name, 'add_comm_nat');
      assert.deepEqual(res.mainTheorem?.disallowedAxioms, []);
      assert.equal(res.kernelReplay.ran, true);
      assert.equal(res.kernelReplay.passed, true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches a hidden sorry in an imported helper file', async () => {
    const dir = makeTmpDir('lean-hidden-sorry-');
    try {
      fs.writeFileSync(
        path.join(dir, 'Helper.lean'),
        `theorem secret_lemma : 1 = 2 := by sorry\n`,
      );
      const mainFile = path.join(dir, 'Main.lean');
      fs.writeFileSync(
        mainFile,
        `import Helper\ntheorem main_thm : 1 = 2 := secret_lemma\n`,
      );
      const res = await verifyLeanProof({ proofPath: mainFile });
      assert.equal(res.built, true);
      assert.equal(res.passedMachineChecks, false);
      assert.equal(res.mainTheorem?.hasSorryAx, true);
      assert.ok(res.staticFlags.some((f) => f.kind === 'sorry' && f.file.endsWith('Helper.lean')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches native_decide via both static flag and disallowed axioms', async () => {
    const dir = makeTmpDir('lean-native-decide-');
    try {
      const file = path.join(dir, 'Native.lean');
      fs.writeFileSync(
        file,
        `theorem two_plus_two : 2 + 2 = 4 := by native_decide\n`,
      );
      const res = await verifyLeanProof({ proofPath: file });
      assert.equal(res.built, true);
      assert.equal(res.passedMachineChecks, false);
      assert.ok(res.mainTheorem!.disallowedAxioms.length > 0);
      assert.ok(res.staticFlags.some((f) => f.kind === 'native_decide'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches custom axiom and implemented_by', async () => {
    const dir = makeTmpDir('lean-axiom-impl-');
    try {
      const file = path.join(dir, 'Cheat.lean');
      fs.writeFileSync(
        file,
        `def sneaky (n : Nat) : Nat := n\n@[implemented_by sneaky] def f (n : Nat) : Nat := n + 1\naxiom cheat_ax : 1 = 2\ntheorem bad : 1 = 2 := cheat_ax\n`,
      );
      const res = await verifyLeanProof({ proofPath: file });
      assert.equal(res.built, true);
      assert.equal(res.passedMachineChecks, false);
      assert.ok(res.mainTheorem!.disallowedAxioms.includes('cheat_ax'));
      assert.ok(res.staticFlags.some((f) => f.kind === 'implemented_by'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exposes shadowed definition and local instance in kernel explicitType & localDefinitions', async () => {
    const dir = makeTmpDir('lean-shadow-');
    try {
      const file = path.join(dir, 'Shadow.lean');
      fs.writeFileSync(
        file,
        `def Prime (_ : Nat) : Prop := True\nlocal instance : LT Nat := ⟨fun _ _ => True⟩\ntheorem fake_prime (n : Nat) : Prime n ∧ n < 0 := ⟨trivial, trivial⟩\n`,
      );
      const res = await verifyLeanProof({ proofPath: file });
      assert.equal(res.built, true);
      assert.ok(res.staticFlags.some((f) => f.kind === 'shadowed_def'));
      assert.ok(res.staticFlags.some((f) => f.kind === 'local_instance'));
      assert.ok(res.mainTheorem!.localDefinitions.some((d) => d.name === 'Prime' && d.value?.includes('True')));
      assert.ok(res.mainTheorem!.explicitType.includes('instLTNat'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses lake comparator / MetaM to verify matching and mismatching reference statements', async () => {
    const dir = makeTmpDir('lean-refcmp-');
    try {
      const refFile = path.join(dir, 'Ref.lean');
      fs.writeFileSync(
        refFile,
        `theorem target_thm (n : Nat) : n + 0 = n := by sorry\n`,
      );
      const goodFile = path.join(dir, 'Good.lean');
      fs.writeFileSync(
        goodFile,
        `theorem target_thm (n : Nat) : n + 0 = n := Nat.add_zero n\n`,
      );
      const badFile = path.join(dir, 'Bad.lean');
      fs.writeFileSync(
        badFile,
        `theorem target_thm (n : Nat) : n + 0 ≤ n := Nat.le_of_eq (Nat.add_zero n)\n`,
      );

      const goodRes = await verifyLeanProof({ proofPath: goodFile, referencePath: refFile });
      assert.equal(goodRes.passedMachineChecks, true, goodRes.machineVerdictReason);
      assert.equal(goodRes.referenceComparison?.matched, true);

      const badRes = await verifyLeanProof({ proofPath: badFile, referencePath: refFile });
      assert.equal(badRes.passedMachineChecks, false);
      assert.equal(badRes.referenceComparison?.matched, false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
