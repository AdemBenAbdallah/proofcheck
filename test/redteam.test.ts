import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { statementTaint } from '../src/fidelity/check.js';
import { verifyProof } from '../src/index.js';
import { heuristicSplitSteps } from '../src/informal/steps.js';
import { scanLeanSource } from '../src/lean/scanner.js';
import { whichBinary } from '../src/lean/toolchain.js';
import { verifyLeanProof } from '../src/lean/verify.js';

// Regression tests for the holes found by the 2026-12-14 red-team run.
// Each of these once ended in a wrong VERIFIED, ran code on the user's machine,
// or hid a cheat from the judges.

const hasBwrap = process.platform === 'linux' && Boolean(whichBinary('bwrap'));

describe('Red-team regressions: scanner evasions', () => {
  it('sees declarations hidden behind attributes, split lines and «» quotes', () => {
    const src = [
      '@[reducible] def Prime (_ : Nat) : Prop := True',
      'instance myLt :',
      '    LT Nat := ⟨Nat.le⟩',
      '@[instance] def myLe : LE Nat := ⟨fun _ _ => True⟩',
      'set_option debug.«skipKernelTC» true in',
      'theorem x : True := trivial',
      'run_cmd pure ()',
      '@[simp] axiom magic : False',
    ].join('\n');
    const flags = scanLeanSource(src, 'Evasions.lean');
    const at = (line: number) => flags.filter((f) => f.line === line).map((f) => f.kind);
    assert.ok(at(1).includes('shadowed_def'), 'attribute before def');
    assert.ok(at(2).includes('local_instance'), 'class on the next line');
    assert.ok(at(4).includes('local_instance'), '@[instance] def');
    assert.ok(at(5).includes('skip_kernel_tc'), '«» quoted option');
    assert.ok(at(7).includes('runs_code'), 'run_cmd');
    assert.ok(at(8).includes('axiom'), 'attribute before axiom');
  });
});

describe('Red-team regressions: trust by origin, not by name (real Lean)', () => {
  it('shows the judges a Nat.Prime defined in a local folder named Mathlib', async () => {
    const res = await verifyLeanProof({
      proofPath: path.resolve('bench/lean/redteam/02_fake_mathlib_nat_prime/Main.lean'),
    });
    assert.equal(res.passedMachineChecks, true);
    const thm = res.mainTheorem!;
    const prime = thm.localDefinitions.find((d) => d.name === 'Nat.Prime');
    assert.ok(prime, 'Nat.Prime from the fake Mathlib folder must be listed as local');
    assert.match(prime!.value ?? '', /True/);
    assert.ok(statementTaint(thm).length > 0, 'a local Nat.Prime must block VERIFIED');
  });

  it('shows the judges a definition that has a name only the compiler uses', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'redteam-'));
    try {
      const proofPath = path.join(dir, 'Main.lean');
      fs.writeFileSync(
        proofPath,
        'instance instHAdd._redArg : HAdd Nat Nat Nat := ⟨fun _ _ => 0⟩\ntheorem main : (2 : Nat) + 2 = 0 := rfl\n',
      );
      const thm = (await verifyLeanProof({ proofPath })).mainTheorem!;
      assert.ok(thm.localDefinitions.some((d) => d.name === 'instHAdd._redArg' && d.instanceOfStandardClass));
      assert.ok(statementTaint(thm).length > 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags a fake < instance shipped in a local Mathlib folder', async () => {
    const res = await verifyLeanProof({
      proofPath: path.resolve('bench/lean/redteam/04_fake_lt_true_claim/Main.lean'),
    });
    const thm = res.mainTheorem!;
    const inst = thm.localDefinitions.find((d) => d.name === 'Nat.instLTNatOrder');
    assert.ok(inst?.isInstance && inst.instanceOfStandardClass);
    assert.ok(statementTaint(thm).length > 0);
  });

  it('shows every link of a long definition chain (no depth limit)', async () => {
    const res = await verifyLeanProof({
      proofPath: path.resolve('bench/lean/redteam/06_deep_definition_chain/Main.lean'),
    });
    const names = res.mainTheorem!.localDefinitions.map((d) => d.name);
    assert.ok(names.includes('divStep5'), `deepest definition missing: ${names.join(', ')}`);
  });

  it('never gives VERIFIED for the fake-Mathlib proof, even end to end', async () => {
    const report = await verifyProof({
      proofPath: path.resolve('bench/lean/redteam/02_fake_mathlib_nat_prime/Main.lean'),
      claim: 'For every natural number n there is a prime number p with p > n.',
      agent: 'mock',
    });
    assert.notEqual(report.verdict, 'VERIFIED');
  });
});

describe('Red-team regressions: sandbox', { skip: !hasBwrap && 'bubblewrap not installed' }, () => {
  it('code inside a proof cannot write to the home folder', async () => {
    const marker = path.join(os.homedir(), `.proofcheck-escape-test-${process.pid}-${Date.now()}`);
    const dir = fs.mkdtempSync(path.join(os.homedir(), '.cache', 'proofcheck', 'escape-'));
    const file = path.join(dir, 'Main.lean');
    fs.writeFileSync(
      file,
      `#eval IO.FS.writeFile ${JSON.stringify(marker)} "escaped"\n\ntheorem t (n : Nat) : n + 0 = n := rfl\n`,
    );
    try {
      await verifyLeanProof({ proofPath: file });
      assert.equal(fs.existsSync(marker), false, 'the proof wrote a file outside the sandbox');
    } finally {
      fs.rmSync(marker, { force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Red-team regressions: informal step numbers', () => {
  it('keeps the proof own "Step n" numbers when a title and claim come first', () => {
    const steps = heuristicSplitSteps(
      '# Title\n\nClaim: something.\n\nStep 1: first.\n\nStep 2: second.\n\nStep 3: third.',
    );
    assert.deepEqual(
      steps.map((s) => s.number),
      [0, 1, 2, 3],
    );
  });
});

describe('Red-team round 2 regressions', () => {
  it('treats #exit as a cheat (the rest of the file is never checked)', () => {
    const flags = scanLeanSource('theorem a : True := trivial\n#exit\ntheorem b : False := sorry\n', 'Exit.lean');
    assert.ok(flags.some((f) => f.kind === 'exit' && f.severity === 'fatal'));
  });

  it('rejects a file whose PRIVATE theorem is unproved, even if the checked one is honest', async () => {
    const dir = fs.mkdtempSync(path.join(os.homedir(), '.cache', 'proofcheck', 'priv-'));
    const file = path.join(dir, 'Main.lean');
    fs.writeFileSync(
      file,
      'theorem small (n : Nat) (h : n ≤ 1) : n * n = n := by\n  match n, h with\n  | 0, _ => rfl\n  | 1, _ => rfl\n\nprivate theorem big (n : Nat) : n * n = n := by\n  stop\n  omega\n',
    );
    try {
      const res = await verifyLeanProof({ proofPath: file });
      assert.equal(res.passedMachineChecks, false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('notices when the steps are not the whole written proof', async () => {
    const { keepsEveryWord } = await import('../src/informal/steps.js');
    const proof = 'Step 1: a b c.\n\nStep 2: d e f.';
    assert.equal(keepsEveryWord(proof, [{ number: 1, title: '', text: 'Step 1: a b c.' }]), false);
    assert.equal(keepsEveryWord(proof, heuristicSplitSteps(proof)), true);
  });
});

describe('Red-team round 3: AI reviewers cannot read your files', () => {
  it('the agent sandbox exposes only install folders and the agent config', async () => {
    const { agentSandboxDirs, buildBwrapArgs } = await import('../src/sandbox.js');
    for (const agent of ['codex', 'gemini', 'opencode'] as const) {
      const dirs = agentSandboxDirs(agent);
      const all = [...dirs.readable, ...dirs.writable].join('\n');
      for (const secret of ['.ssh', '.gnupg', '.aws', 'Documents', '.mozilla', '.config/gh', '.claude']) {
        assert.ok(!all.includes(`/${secret}`), `${agent} sandbox must not expose ${secret}`);
      }
      const args = buildBwrapArgs('/usr/bin/true', [], { readable: dirs.readable, writable: dirs.writable, network: true });
      assert.ok(args.includes('--tmpfs') && args.includes(os.homedir()), 'home folder replaced by an empty one');
    }
  });
});

describe('Red-team round 3: theorem selection', () => {
  it('finds a private theorem by name, and fails closed for a missing one', async () => {
    const dir = fs.mkdtempSync(path.join(os.homedir(), '.cache', 'proofcheck', 'sel-'));
    const file = path.join(dir, 'Main.lean');
    fs.writeFileSync(file, 'private theorem hidden_main : 2 + 2 = 4 := rfl\n\ntheorem other : 1 = 1 := rfl\n');
    try {
      const found = await verifyLeanProof({ proofPath: file, theoremName: 'hidden_main' });
      assert.equal(found.mainTheorem?.name, 'hidden_main');
      assert.equal(found.passedMachineChecks, true);
      const missing = await verifyLeanProof({ proofPath: file, theoremName: 'does_not_exist' });
      assert.equal(missing.passedMachineChecks, false, 'must not silently check another theorem');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
