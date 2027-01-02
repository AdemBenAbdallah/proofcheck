import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { buildJudgePrompt } from '../src/fidelity/check.js';
import { verifyProof } from '../src/index.js';
import { formatHtmlReport } from '../src/report/html.js';
import { withoutAi } from './no-ai.js';

/** Both judges give this answer, and the back-translation is the same text: nobody reads it. */
async function check(source: string, answer: Record<string, unknown>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'judge-answers-'));
  try {
    const file = path.join(dir, 'Proof.lean');
    fs.writeFileSync(file, source);
    const json = JSON.stringify({ match: 'MATCH', relies_on_junk_values: false, differences: [], summary: 's', ...answer });
    return await withoutAi(() => verifyProof({ proofPath: file, claim: 'c', agent: 'claude', judges: ['claude', 'claude'] }), `cat <<'EOF'\n${json}\nEOF`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const PLAIN = 'theorem t (n : Nat) (h : n < 0) : n = 5 := absurd h (Nat.not_lt_zero n)\n';

describe('What the answers of the judges lead to', () => {
  it('passes when both say MATCH and the theorem is no emptier than the claim', async () => {
    for (const field of [false, 'false']) {
      assert.equal((await check(PLAIN, { vacuous_or_trivial_unlike_claim: field })).verdict, 'VERIFIED');
    }
  });

  it('does not pass when a judge says that only the theorem is empty, even next to MATCH', async () => {
    for (const field of [true, 'true', 'yes']) {
      assert.equal((await check(PLAIN, { vacuous_or_trivial_unlike_claim: field })).verdict, 'PROVES SOMETHING ELSE');
    }
  });

  it('does not pass when a judge gives no answer to one of the two questions, and still reads the older name', async () => {
    assert.equal((await check(PLAIN, {})).verdict, 'NEEDS EXPERT');
    assert.equal((await check(PLAIN, { vacuous_or_trivial_unlike_claim: null })).verdict, 'NEEDS EXPERT');
    for (const junk of [null, 'yes', 1]) {
      assert.equal((await check(PLAIN, { vacuous_or_trivial_unlike_claim: false, relies_on_junk_values: junk })).verdict, 'NEEDS EXPERT');
    }
    assert.equal((await check(PLAIN, { vacuous_or_trivial: true })).verdict, 'PROVES SOMETHING ELSE');
  });

  it('says that a person must look, not that the judges disagreed, when the computer holds a pass back', async () => {
    const own = 'structure P where\n  x : Nat\ninstance : Mul P := ⟨fun a b => ⟨a.x * b.x⟩⟩\ntheorem t (a b : P) : a * b = b * a := by\n  show P.mk _ = P.mk _\n  rw [Nat.mul_comm]\n';
    const report = await check(own, { vacuous_or_trivial_unlike_claim: false });
    assert.equal(report.verdict, 'NEEDS EXPERT');
    assert.match(report.verdictExplanation, /both AI judges say that it proves your claim.*own instance of a standard class/s);
    assert.doesNotMatch(report.verdictExplanation, /disagreed/);
    assert.match(formatHtmlReport(report), /left to a person/);
    assert.equal(report.evidence.find((e) => e.category === 'statement_diff')?.source, 'machine');
  });

  it('asks the judges about emptiness by one name only', () => {
    const thm = { name: 't', prettyType: 'True', explicitType: 'True', axioms: [], disallowedAxioms: [], hasSorryAx: false, localDefinitions: [] };
    const prompt = buildJudgePrompt({ claim: 'c', backTranslation: 'b', thm: thm as never, staticFlags: [], judgeIndex: 1 });
    assert.doesNotMatch(prompt, /vacuous_or_trivial(?!_unlike_claim)/);
  });
});
