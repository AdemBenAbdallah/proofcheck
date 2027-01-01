import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { verifyLeanProof } from '../src/lean/verify.js';

const lakefile = (srcDir = '') =>
  `name = "p"\ndefaultTargets = ["Lib"]\n[[lean_lib]]\nname = "Lib"\n${srcDir && `srcDir = "${srcDir}"\n`}`;

async function check(files: Record<string, string>, proof: string, theoremName?: string) {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'project-'));
  try {
    for (const [name, content] of Object.entries({ 'lean-toolchain': 'leanprover/lean4:v4.36.0\n', ...files })) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), content);
    }
    const res = await verifyLeanProof({ proofPath: path.join(dir, proof), theoremName });
    return { res, rel: (f?: string) => (f ? path.relative(dir, f) : f) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const GOOD = 'theorem good (n : Nat) : n + 0 = n := rfl\n';

describe('Lake projects as people really lay them out', () => {
  it('checks a project whose sources are in src/', async () => {
    const { res, rel } = await check({ 'lakefile.toml': lakefile('src'), 'src/Lib.lean': GOOD }, '.');
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
    assert.equal(rel(res.mainTheorem?.file), path.join('src', 'Lib.lean'));
  });

  it('leaves scratch files out of the verdict, and lists them as not checked', async () => {
    const { res, rel } = await check(
      { 'lakefile.toml': lakefile(), 'Lib.lean': GOOD, 'scratch/Try.lean': 'theorem nope : 1 = 2 := by sorry\n' },
      '.',
    );
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
    assert.deepEqual(res.unusedFiles?.map(rel), [path.join('scratch', 'Try.lean')]);
  });

  it('still catches a sorry in a file the proof does use', async () => {
    const { res } = await check(
      {
        'lakefile.toml': lakefile(),
        'Lib.lean': 'import Lib.Helper\ntheorem good : 1 = 2 := helper\n',
        'Lib/Helper.lean': 'theorem helper : 1 = 2 := by sorry\n',
      },
      '.',
    );
    assert.equal(res.passedMachineChecks, false);
  });

  it('checks a scratch file that no library covers, with the project imports', async () => {
    const files = {
      'lakefile.toml': lakefile(),
      'Lib.lean': GOOD,
      'Scratch.lean': 'import Lib\ntheorem mine (n : Nat) : n + 0 = n := good n\n',
      'Bad.lean': 'import Lib\ntheorem mine (n : Nat) : n + 0 = n := by sorry\n',
      'Wrong.lean': 'import Lib\ntheorem mine (n : Nat) : n + 1 = n := good n\n',
    };
    const { res } = await check(files, 'Scratch.lean');
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
    assert.equal(res.mainTheorem?.name, 'mine');
    assert.equal((await check(files, 'Bad.lean')).res.passedMachineChecks, false);
    assert.equal((await check(files, 'Wrong.lean')).res.built, false);
  });

  it('says what is missing when a package cannot be there, instead of accusing the proof', async () => {
    await assert.rejects(
      check({ 'Alone.lean': 'import Mathlib.Data.Nat.Prime.Basic\ntheorem t : True := trivial\n' }, 'Alone.lean'),
      /imports Mathlib\.Data\.Nat\.Prime\.Basic.*Put the file in a Lake project/,
    );
    await assert.rejects(
      check({ 'lakefile.toml': `${lakefile()}[[require]]\nname = "mathlib"\n`, 'Lib.lean': GOOD }, '.'),
      /no lake-manifest\.json/,
    );
  });
});
