import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { leanFailureVerdict } from '../src/index.js';
import { leanModuleName } from '../src/lean/comparator.js';
import { verifyLeanProof } from '../src/lean/verify.js';
import type { LeanMachineResult } from '../src/types.js';

const CLI = path.resolve('dist/src/cli.js');
const PROOF = path.resolve('bench/lean/honest/01_add_comm.lean');
const hasBwrap = spawnSync('bwrap', ['--version']).status === 0;

function runCli(env: NodeJS.ProcessEnv) {
  return spawnSync(
    process.execPath,
    [CLI, PROOF, '--claim', 'a + b = b + a', '--agent', 'mock', '--no-write'],
    { env, encoding: 'utf8' },
  );
}

describe('When proofcheck itself cannot check', () => {
  it('gives no verdict when Lean is not installed', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'no-lean-'));
    try {
      const res = runCli({ HOME: home, PATH: '/usr/bin:/bin' });
      assert.notEqual(res.status, 0);
      assert.match(res.stderr, /Lean 4 is not installed, so this proof was not checked/);
      assert.doesNotMatch(res.stdout, /VERDICT/);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('gives no verdict when the sandbox cannot start', { skip: !hasBwrap && 'bubblewrap not installed' }, () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'no-bwrap-'));
    try {
      fs.writeFileSync(
        path.join(bin, 'bwrap'),
        '#!/bin/sh\necho "bwrap: setting up uid map: Permission denied" >&2\nexit 1\n',
        { mode: 0o755 },
      );
      const res = runCli({ ...process.env, PATH: `${bin}:${process.env.PATH}` });
      assert.notEqual(res.status, 0);
      assert.match(res.stderr, /sandbox could not start/);
      assert.doesNotMatch(res.stdout, /VERDICT/);
    } finally {
      fs.rmSync(bin, { recursive: true, force: true });
    }
  });

  it('asks for an expert, never a pass or an accusation, when the kernel replay could not run', () => {
    const lean: LeanMachineResult = {
      toolchain: 'leanprover/lean4:v4.20.0',
      built: true,
      buildOutput: '',
      allTheorems: [],
      staticFlags: [],
      kernelReplay: { tool: 'none', ran: false, passed: false, output: 'no leanchecker' },
      passedMachineChecks: false,
      incomplete: 'no leanchecker',
      durationMs: 1,
    };
    assert.equal(leanFailureVerdict(lean), 'NEEDS EXPERT');
  });
});

describe('Projects with many files', () => {
  it('replays every file, and does not call a big honest project a fake', async () => {
    const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
    fs.mkdirSync(path.join(base), { recursive: true });
    const dir = fs.mkdtempSync(path.join(base, 'big-'));
    try {
      fs.mkdirSync(path.join(dir, 'Big'));
      fs.writeFileSync(path.join(dir, 'lean-toolchain'), 'leanprover/lean4:v4.36.0\n');
      fs.writeFileSync(path.join(dir, 'lakefile.toml'), 'name = "big"\ndefaultTargets = ["Big"]\n[[lean_lib]]\nname = "Big"\n');
      const mods = Array.from({ length: 44 }, (_, i) => (i === 0 ? 'Big.«Part-0»' : `Big.M${i}`));
      mods.forEach((_, i) =>
        fs.writeFileSync(
          path.join(dir, 'Big', i === 0 ? 'Part-0.lean' : `M${i}.lean`),
          `theorem t${i} (n : Nat) : n + 0 = n := rfl\n`,
        ),
      );
      fs.writeFileSync(path.join(dir, 'Big.lean'), `${mods.map((m) => `import ${m}`).join('\n')}\ntheorem main (n : Nat) : 0 + n = n := Nat.zero_add n\n`);
      const res = await verifyLeanProof({ proofPath: dir, theoremName: 'main' });
      assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
      assert.match(res.kernelReplay.output, /M43/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes unusual file names the way Lean does', () => {
    assert.equal(leanModuleName('Big.Part-0'), 'Big.«Part-0»');
    assert.equal(leanModuleName('Mathlib.Data.Nat'), 'Mathlib.Data.Nat');
  });
});
