import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { verifyProof } from '../src/index.js';

const CLI = path.resolve('dist/src/cli.js');
const LEAN = path.resolve('bench/lean/honest/01_add_comm.lean');
const WRITTEN = path.resolve('bench/informal/honest/02_sqrt2_irrational.md');
const CLAIM = 'Addition of natural numbers is commutative.';

const cli = (...args: string[]) =>
  spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

/** Runs fn with a PATH whose `claude` is the given shell script (or with no AI CLI at all). */
async function withClaude<T>(script: string | null, fn: () => Promise<T>): Promise<T> {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-'));
  const old = process.env.PATH;
  if (script !== null) fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\ncat > /dev/null\n${script}\n`, { mode: 0o755 });
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  try {
    return await fn();
  } finally {
    process.env.PATH = old;
    fs.rmSync(bin, { recursive: true, force: true });
  }
}

describe('A pass always means that something checked the claim', () => {
  it('never lets the mock agent give a passing verdict', async () => {
    const lean = await verifyProof({ proofPath: LEAN, claim: '4 is prime', agent: 'mock' });
    assert.equal(lean.verdict, 'NEEDS EXPERT');
    assert.match(lean.verdictExplanation, /mock/);
    const written = await verifyProof({ proofPath: WRITTEN, claim: 'The square root of 2 is irrational.', agent: 'mock', skipLeanFormalize: true });
    assert.equal(written.verdict, 'NEEDS EXPERT');
  });

  it('keeps the machine results when the AI CLI fails', async () => {
    const report = await withClaude('echo "usage limit reached" >&2; exit 1', () =>
      verifyProof({ proofPath: LEAN, claim: CLAIM, agent: 'claude' }),
    );
    assert.equal(report.verdict, 'NEEDS EXPERT');
    assert.match(report.verdictExplanation, /Lean accepted the proof.*usage limit reached/s);
    assert.equal(report.lean?.passedMachineChecks, true);
  });

  it('keeps the machine results when there is no AI CLI', async () => {
    const report = await withClaude(null, () => verifyProof({ proofPath: LEAN, claim: CLAIM }));
    assert.equal(report.verdict, 'NEEDS EXPERT');
    assert.match(report.verdictExplanation, /No supported AI CLI/);
    assert.equal(report.lean?.passedMachineChecks, true);
  });
});

describe('Command line', () => {
  it('stops at a misspelled option instead of skipping it', () => {
    for (const args of [
      [LEAN, '--claim', CLAIM, '--reff', 'Ref.lean'],
      [LEAN, '--claim'],
      [LEAN, '--claim', 'n', '+', '0'],
    ]) {
      const res = cli(...args);
      assert.equal(res.status, 2, res.stderr);
      assert.doesNotMatch(res.stdout, /VERDICT/);
    }
  });

  it('names the agents it knows when one is misspelled', () => {
    const res = cli(LEAN, '--claim', CLAIM, '--agent', 'cluade', '--no-write');
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Unknown agent "cluade".*claude, codex/);
    assert.match(cli(LEAN, '--claim', CLAIM, '--judges', 'claude', '--no-write').stderr, /exactly two judges/);
  });
});
