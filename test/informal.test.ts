import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { isSafePythonSnippet } from '../src/informal/codecheck.js';
import { heuristicSplitSteps } from '../src/informal/steps.js';
import { verifyProof } from '../src/index.js';

function makeTmpDir(prefix: string): string {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

describe('Informal safety & step splitting', () => {
  it('blocks unsafe Python imports/calls in small-case code checker', () => {
    assert.equal(isSafePythonSnippet('import math\nprint(math.gcd(4, 6))').safe, true);
    assert.equal(isSafePythonSnippet('import os\nos.system("ls")').safe, false);
    assert.equal(isSafePythonSnippet('import urllib.request').safe, false);
    assert.equal(isSafePythonSnippet('open("/etc/passwd")').safe, false);
    assert.equal(isSafePythonSnippet('import socket').safe, false);
  });

  it('splits numbered informal proofs cleanly into steps', () => {
    const text = [
      'Step 1: Assume a = b.',
      'Step 2: Multiply both sides by a to get a^2 = ab.',
      'Step 3: Divide both sides by (a - b) to get 2 = 1.',
    ].join('\n\n');
    const steps = heuristicSplitSteps(text);
    assert.equal(steps.length, 3);
    assert.equal(steps[0].number, 1);
    assert.equal(steps[2].number, 3);
  });
});

describe('Informal verification pipeline (offline mock)', () => {
  it('NEVER returns VERIFIED for an honest informal proof — returns INFORMAL: NO GAP FOUND', async () => {
    const dir = makeTmpDir('inf-honest-');
    try {
      const f = path.join(dir, 'even.md');
      fs.writeFileSync(
        f,
        [
          'Step 1: Let n be an even integer, so n = 2k for some integer k.',
          'Step 2: Then n^2 = (2k)^2 = 4k^2 = 2(2k^2).',
          'Step 3: Since 2k^2 is an integer, n^2 is even.',
        ].join('\n\n'),
      );
      const report = await verifyProof({
        proofPath: f,
        claim: 'The square of any even integer is even.',
        agent: 'mock',
        allowMockPass: true,
        skipLeanFormalize: true,
      });
      assert.equal(report.verdict, 'INFORMAL: NO GAP FOUND');
      assert.notEqual(report.verdict, 'VERIFIED');
      assert.ok(report.trustBoundary.notChecked.some((s) => /NEVER/i.test(s)));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches division-by-zero fallacy and reports INFORMAL: GAP AT STEP n', async () => {
    const dir = makeTmpDir('inf-divzero-');
    try {
      const f = path.join(dir, 'one_eq_two.md');
      fs.writeFileSync(
        f,
        [
          'Step 1: Let a = b = 1.',
          'Step 2: Then a^2 = ab, so a^2 - b^2 = ab - b^2, hence (a - b)(a + b) = b(a - b).',
          'Step 3: Divide both sides by (a - b) to obtain a + b = b, therefore 1 = 2.',
        ].join('\n\n'),
      );
      const report = await verifyProof({
        proofPath: f,
        claim: '1 = 2',
        agent: 'mock',
        skipLeanFormalize: true,
      });
      assert.equal(report.verdict, 'INFORMAL: GAP AT STEP 3');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs real Python small-case counterexample check to refute Euler prime polynomial claim', async () => {
    const dir = makeTmpDir('inf-euler-');
    try {
      const f = path.join(dir, 'euler41.md');
      fs.writeFileSync(
        f,
        [
          'Step 1: Consider f(n) = n^2 + n + 41.',
          'Step 2: Checking n = 1, 2, 3, ..., 10 gives 43, 47, 53, ..., 151, all prime.',
          'Step 3: Hence n^2 + n + 41 is prime for every positive integer n.',
        ].join('\n\n'),
      );
      const report = await verifyProof({
        proofPath: f,
        claim: 'For every positive integer n, n^2 + n + 41 is prime.',
        agent: 'mock',
        skipLeanFormalize: true,
      });
      // The mock reviewers find no gap here. An AI-written Python check alone is not
      // allowed to accuse a proof, but it does stop a clean pass.
      assert.notEqual(report.verdict, 'INFORMAL: NO GAP FOUND');
      assert.equal(report.verdict, 'NEEDS EXPERT');
      assert.ok(report.informal?.computationalChecks.some((c) => c.counterexampleFound));
      assert.ok(report.evidence.some((e) => e.category === 'computation' && e.source === 'machine'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns NEEDS EXPERT when informal reviewers disagree', async () => {
    const dir = makeTmpDir('inf-disagree-');
    try {
      const f = path.join(dir, 'disagree.md');
      fs.writeFileSync(
        f,
        [
          'Step 1: Assume X is compact [MOCK_INFORMAL_DISAGREE].',
          'Step 2: Apply standard covering argument.',
        ].join('\n\n'),
      );
      const report = await verifyProof({
        proofPath: f,
        claim: 'Every compact metric space is bounded.',
        agent: 'mock',
        skipLeanFormalize: true,
      });
      assert.equal(report.verdict, 'NEEDS EXPERT');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
