import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { statementTaint } from '../src/fidelity/check.js';
import { findDeclarationLine } from '../src/lean/scanner.js';
import { verifyLeanProof } from '../src/lean/verify.js';

async function check(name: string, source: string) {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'choice-'));
  try {
    const file = path.join(dir, name);
    fs.writeFileSync(file, source);
    return await verifyLeanProof({ proofPath: file });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('Which theorem is checked', () => {
  it('takes the last theorem of the file, not a helper or a generated one', async () => {
    const res = await check(
      'Multi.lean',
      [
        'theorem alpha (n : Nat) : n + 0 = n := rfl',
        'theorem zeta (n : Nat) : 0 + n = n := Nat.zero_add n',
        'theorem beta (a b : Nat) : a + b = b + a := Nat.add_comm a b',
        'theorem the_main (a b c : Nat) : a + b + c = a + (b + c) := Nat.add_assoc a b c',
        'structure Pt where',
        '  x : Nat',
        '  y : Nat',
        '',
      ].join('\n'),
    );
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
    assert.equal(res.mainTheorem?.name, 'the_main');
    assert.equal(res.mainTheorem?.line, 4);
  });

  it("does not mistake foo' or foo₁ for foo when it looks up a line", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lines-'));
    try {
      const file = path.join(dir, 'A.lean');
      fs.writeFileSync(file, "theorem foo' : True := trivial\ntheorem foo₁ : True := trivial\ntheorem foo : True := trivial\n");
      assert.equal(findDeclarationLine(file, 'foo'), 3);
      assert.equal(findDeclarationLine(file, "foo'"), 1);
      assert.equal(findDeclarationLine(file, 'foo₁'), 2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Instances that only exist inside the proof file', () => {
  for (const [label, decl] of [
    ['attribute [local instance]', 'def weird : LT Nat := ⟨fun _ _ => True⟩\nattribute [local instance] weird'],
    ['local instance', 'local instance weird : LT Nat := ⟨fun _ _ => True⟩'],
  ]) {
    it(`blocks VERIFIED for a home-made < given by ${label}`, async () => {
      const res = await check('Main.lean', `${decl}\ntheorem all_lt (n : Nat) : n < 0 := trivial\n`);
      assert.ok(res.mainTheorem);
      assert.ok(statementTaint(res.mainTheorem).length > 0, JSON.stringify(res.mainTheorem.localDefinitions));
    });
  }
});
