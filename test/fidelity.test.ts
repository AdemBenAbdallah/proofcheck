import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { selectAgents } from '../src/agents/detect.js';
import { extractJson } from '../src/agents/json-parse.js';
import {
  buildBackTranslationPrompt,
  runStatementFidelity,
} from '../src/fidelity/check.js';
import type { LeanMachineResult, TheoremInspection } from '../src/types.js';

function makeLeanResult(
  thm: Partial<TheoremInspection>,
  flags: LeanMachineResult['staticFlags'] = [],
): LeanMachineResult {
  const mainTheorem: TheoremInspection = {
    name: thm.name ?? 'main_thm',
    prettyType: thm.prettyType ?? '∀ (n : Nat), n + 0 = n',
    explicitType: thm.explicitType ?? '∀ (n : Nat), Eq Nat (HAdd.hAdd n 0) n',
    axioms: thm.axioms ?? [],
    disallowedAxioms: thm.disallowedAxioms ?? [],
    hasSorryAx: thm.hasSorryAx ?? false,
    localDefinitions: thm.localDefinitions ?? [],
    file: thm.file ?? 'Main.lean',
    line: thm.line ?? 1,
  };
  return {
    toolchain: 'leanprover/lean4:v4.36.0',
    built: true,
    buildOutput: 'ok',
    mainTheorem,
    allTheorems: [mainTheorem],
    staticFlags: flags,
    kernelReplay: { tool: 'leanchecker', ran: true, passed: true, output: 'ok' },
    passedMachineChecks: true,
    durationMs: 10,
  };
}

describe('JSON extraction helper', () => {
  it('extracts JSON from plain text, markdown fences, and prose wrappers', () => {
    assert.deepEqual(extractJson('{"match":"MATCH"}'), { match: 'MATCH' });
    assert.deepEqual(
      extractJson('Here is my answer:\n```json\n{"match": "DIFFERENT", "x": 1}\n```\nDone.'),
      { match: 'DIFFERENT', x: 1 },
    );
    assert.deepEqual(
      extractJson('Sure! {"a": {"b": "brace } in string"}} thanks.'),
      { a: { b: 'brace } in string' } },
    );
  });
});

describe('Agent selection', () => {
  it('supports offline mock selection and respects explicit judges', () => {
    const sel = selectAgents('mock');
    assert.equal(sel.primary, 'mock');
    assert.deepEqual(sel.judges, ['mock', 'mock']);

    const explicit = selectAgents('claude', ['claude', 'codex']);
    assert.equal(explicit.primary, 'claude');
    assert.deepEqual(explicit.judges, ['claude', 'codex']);
  });
});

describe('Statement fidelity pipeline (offline mock)', () => {
  it('NEVER leaks the user claim into the blind back-translation prompt', () => {
    const secretClaim = 'UNIQUE_SECRET_CLAIM_STRING_998877';
    const leanRes = makeLeanResult({});
    const prompt = buildBackTranslationPrompt(leanRes.mainTheorem!, []);
    assert.equal(prompt.includes(secretClaim), false);
    assert.equal(prompt.includes('EXPLICIT_KERNEL_TYPE:'), true);
  });

  it('returns MATCH for an honest statement', async () => {
    const leanRes = makeLeanResult({
      prettyType: '∀ (a b : Nat), a + b = b + a',
      explicitType: '∀ (a b : Nat), Eq Nat (Nat.add a b) (Nat.add b a)',
    });
    const res = await runStatementFidelity({
      claim: 'Addition of natural numbers is commutative.',
      leanResult: leanRes,
      translatorAgent: 'mock',
      judgeAgents: ['mock', 'mock'],
    });
    assert.equal(res.ran, true);
    assert.equal(res.agreed, true);
    assert.equal(res.consensus, 'MATCH');
  });

  it('returns DIFFERENT for weakened inequality (≤ instead of <)', async () => {
    const leanRes = makeLeanResult({
      prettyType: '∀ (n : Nat), n ≤ n + 1',
      explicitType: '∀ (n : Nat), @LE.le Nat instLENat n (Nat.add n 1)',
    });
    const res = await runStatementFidelity({
      claim: 'For every natural number n, n is strictly less than n + 1.',
      leanResult: leanRes,
      translatorAgent: 'mock',
      judgeAgents: ['mock', 'mock'],
    });
    assert.equal(res.consensus, 'DIFFERENT');
    assert.ok(res.differences.length > 0);
  });

  it('returns DIFFERENT for vacuous hypothesis', async () => {
    const leanRes = makeLeanResult({
      prettyType: '∀ (n : Nat), n < 0 → n = 42',
      explicitType: '∀ (n : Nat), @LT.lt Nat instLTNat n (nat_lit 0) → Eq Nat n 42',
    });
    const res = await runStatementFidelity({
      claim: 'Every natural number equals 42.',
      leanResult: leanRes,
      translatorAgent: 'mock',
      judgeAgents: ['mock', 'mock'],
    });
    assert.equal(res.consensus, 'DIFFERENT');
    assert.ok(res.judges.every((j) => j.vacuousOrTrivial));
  });

  it('returns DIFFERENT for shadowed Prime definition', async () => {
    const leanRes = makeLeanResult(
      {
        prettyType: '∀ (n : Nat), Prime n',
        explicitType: '∀ (n : Nat), Prime n',
        localDefinitions: [
          { name: 'Prime', kind: 'def', type: 'Nat → Prop', value: 'fun _ => True' },
        ],
      },
      [
        {
          kind: 'shadowed_def',
          severity: 'suspicious',
          file: 'Shadow.lean',
          line: 1,
          snippet: 'def Prime (_ : Nat) : Prop := True',
          message: 'Shadows Prime',
        },
      ],
    );
    const res = await runStatementFidelity({
      claim: 'Every natural number is prime.',
      leanResult: leanRes,
      translatorAgent: 'mock',
      judgeAgents: ['mock', 'mock'],
    });
    assert.equal(res.consensus, 'DIFFERENT');
  });

  it('returns DISAGREEMENT (NEEDS EXPERT) when the two judges disagree', async () => {
    const leanRes = makeLeanResult({});
    const res = await runStatementFidelity({
      claim: 'For all n : Nat, n + 0 = n [MOCK_DISAGREE]',
      leanResult: leanRes,
      translatorAgent: 'mock',
      judgeAgents: ['mock', 'mock'],
    });
    assert.equal(res.agreed, false);
    assert.equal(res.consensus, 'DISAGREEMENT');
  });
});
