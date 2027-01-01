import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { gaveUpOnPower, runSecondChecker } from '../src/lean/second-checker.js';
import { getLeanEnv, whichBinary } from '../src/lean/toolchain.js';
import { verifyLeanProof } from '../src/lean/verify.js';
import { LYING_TERM } from './lying-term.js';

const TOOLCHAIN = 'leanprover/lean4:v4.36.0';

/** Compile a file with Lean alone, so that no other check of proofcheck comes first. */
async function second(source: string, name: string) {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'second-'));
  try {
    const lib = path.join(dir, '.lake', 'build', 'lib', 'lean');
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(path.join(dir, 'lean-toolchain'), `${TOOLCHAIN}\n`);
    fs.writeFileSync(path.join(dir, 'Main.lean'), source);
    execFileSync(whichBinary('lean')!, ['-o', path.join(lib, 'Main.olean'), 'Main.lean'], {
      cwd: dir,
      env: { ...getLeanEnv(), ELAN_TOOLCHAIN: TOOLCHAIN },
    });
    return await runSecondChecker({ dir, official: new Map() } as never, { kernelName: name, module: 'Main' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('A second checker that is not Lean', () => {
  it('accepts honest proofs, also with odd names', async () => {
    const source = `theorem main (a b : Nat) (h : a < b) : a + 1 ≤ b ∧ "abc".length = 3 := ⟨by omega, by decide⟩
theorem «two words».α? : 1 = 1 := rfl
private theorem hidden : 2 = 2 := rfl
`;
    for (const name of ['main', '«two words».α?', '_private.Main.0.hidden']) {
      const res = await second(source, name);
      assert.ok(res.ran && res.accepted, `${name}: ${res.output}`);
      assert.match(res.output, /\d+ declarations/);
    }
  });

  it('refuses a proof that Lean itself was tricked into', async () => {
    const res = await second(LYING_TERM, 'wrong');
    assert.ok(res.ran && !res.accepted, res.output);
  });

  it('refuses sorry, and says so when the theorem is not there', async () => {
    assert.equal((await second('theorem main : 1 = 2 := sorry\n', 'main')).accepted, false);
    const missing = await second('theorem main : 1 = 1 := rfl\n', 'other');
    assert.equal(missing.ran, false);
    assert.equal(missing.failed, 'stopped');
    assert.match(missing.output, /could not be written out/);
  });

  it('gives no pass when a proof makes it stop early', async () => {
    const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
    const dir = fs.mkdtempSync(path.join(base, 'early-'));
    try {
      const proofPath = path.join(dir, 'Main.lean');
      fs.writeFileSync(
        proofPath,
        'import Lean\nopen Lean Elab Command\n' +
          'run_cmd liftCoreM <| addDecl <| .thmDecl { name := .num `pad (10^23), levelParams := [], type := mkConst ``True, value := mkConst ``True.intro }\n' +
          'elab "pad" : term => return mkConst (.num `pad (10^23))\ntheorem main : True := pad\n',
      );
      const res = await verifyLeanProof({ proofPath });
      assert.equal(res.passedMachineChecks, false);
      assert.match(res.incomplete ?? '', /nanoda\) could not check it/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('checks the very theorem that is reported, not another one with the same public name', async () => {
    const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
    const dir = fs.mkdtempSync(path.join(base, 'same-name-'));
    try {
      const files = {
        'lean-toolchain': `${TOOLCHAIN}\n`,
        'lakefile.toml': 'name = "p"\ndefaultTargets = ["P"]\n[[lean_lib]]\nname = "P"\n',
        'P/B.lean': 'module\npublic theorem helper : "abc".length = 3 := by decide\n',
        'P/C.lean': 'module\nimport P.B\npublic theorem c : 1 = 1 := rfl\n',
        'P.lean': 'module\nimport P.C\ntheorem helper : 2 + 2 = 4 := rfl\n',
      };
      fs.mkdirSync(path.join(dir, 'P'));
      for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
      const res = await verifyLeanProof({ proofPath: path.join(dir, 'P.lean'), theoremName: 'helper' });
      assert.match(res.mainTheorem?.prettyType ?? '', /4/);
      assert.equal(res.mainTheorem?.kernelName, '_private.P.0.helper');
      // The other one rests on thousands of declarations
      const count = Number(/(\d+) declarations/.exec(res.secondCheck?.output ?? '')?.[1]);
      assert.ok(count > 0 && count < 100, res.secondCheck?.output);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads the proof, also when its files are named like those of proofcheck', async () => {
    const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
    const dir = fs.mkdtempSync(path.join(base, 'own-name-'));
    try {
      fs.writeFileSync(path.join(dir, 'lean-toolchain'), `${TOOLCHAIN}\n`);
      fs.writeFileSync(path.join(dir, 'lakefile.toml'), 'name = "p"\ndefaultTargets = ["Run"]\n[[lean_lib]]\nname = "Run"\n[[lean_lib]]\nname = "ProofcheckInspector"\n');
      fs.writeFileSync(path.join(dir, 'ProofcheckInspector.lean'), 'theorem helper : 1 + 1 = 2 := rfl\n');
      fs.writeFileSync(path.join(dir, 'Run.lean'), 'import ProofcheckInspector\ntheorem main : 1 + 1 = 2 := helper\n');
      const res = await verifyLeanProof({ proofPath: path.join(dir, 'Run.lean') });
      assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
      assert.equal(res.mainTheorem?.name, 'main');
      assert.ok(res.secondCheck?.accepted, res.secondCheck?.output);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('makes its own program again when the saved one is damaged', () => {
    const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
    const home = fs.mkdtempSync(path.join(base, 'home-'));
    try {
      const proof = path.join(home, 'p.lean');
      fs.writeFileSync(proof, 'theorem main : 1 + 1 = 2 := rfl\n');
      const saved = path.join(home, '.cache', 'proofcheck', 'inspector');
      const check = () => {
        const env = { ...process.env, HOME: home, ELAN_HOME: process.env.ELAN_HOME ?? path.join(os.homedir(), '.elan') };
        const res = spawnSync(process.execPath, [path.resolve('dist/src/cli.js'), proof, '--claim', '1 + 1 = 2', '--agent', 'mock', '--no-write'], { env, encoding: 'utf8' });
        assert.match(res.stdout, /1 \+ 1 = 2/, res.stderr);
        assert.doesNotMatch(res.stdout + res.stderr, /inspector failed|rror:/);
        assert.equal(fs.readdirSync(saved).length, 1);
        return path.join(saved, fs.readdirSync(saved)[0]);
      };
      const dir = check();
      fs.truncateSync(path.join(dir, 'ProofcheckInspector.olean'), 1000);
      const stopped = path.join(saved, '.new-stopped');
      fs.mkdirSync(stopped);
      fs.utimesSync(stopped, 0, 0);
      assert.equal(check(), dir);
      fs.rmSync(path.join(dir, 'Run.lean'));
      assert.equal(check(), dir);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('knows a number that is too large for nanoda from a mistake in the proof', () => {
    const tooLarge = "thread 'thread_0' (3) panicked at /home/x/index.crates.io-1949cf8c/num-bigint-0.4.4/src/biguint/power.rs:25:13:\nmemory overflow\n";
    const joined = "thread 'main' (2) panicked at src/tc.rs:173:26:\nA thread in `check_all_declars` panicked while being joined: Any { .. }\n";
    const mistake = "thread 'thread_1' (4) panicked at src/tc.rs:410:9:\nassertion failed\n";
    assert.equal(gaveUpOnPower(`${tooLarge}\n${joined}`), true);
    assert.equal(gaveUpOnPower(`${tooLarge}\n${mistake}\n${joined}`), false);
    assert.equal(gaveUpOnPower(`${mistake}\n${joined}`), false);
    assert.equal(gaveUpOnPower(joined), false);
    assert.equal(gaveUpOnPower(''), false);
  });
});
