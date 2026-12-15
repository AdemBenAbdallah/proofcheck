import type {
  AgentId,
  CitationCheck,
  InformalReviewResult,
  Verdict,
} from '../types.js';
import { runSmallCaseCodeCheck } from './codecheck.js';
import { tryFormalizeWeakestStep } from './formalize.js';
import { runAdversarialReviewers } from './reviewer.js';
import { splitInformalSteps, stepCoverage } from './steps.js';

function mergeCitations(listA: CitationCheck[], listB: CitationCheck[]): CitationCheck[] {
  const seen = new Set<string>();
  const out: CitationCheck[] = [];
  for (const c of [...listA, ...listB]) {
    const key = c.citation.toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

export async function verifyInformalProof(options: {
  claim: string;
  proofText: string;
  primaryAgent: AgentId;
  reviewers: [AgentId, AgentId];
  skipCodeCheck?: boolean;
  skipLeanFormalize?: boolean;
  onProgress?: (stage: string, detail: string) => void;
}): Promise<{ verdict: Verdict; result: InformalReviewResult }> {
  const start = Date.now();

  // 1. Split proof into numbered steps
  options.onProgress?.('informal-steps', 'Splitting informal proof into numbered logical steps...');
  const steps = await splitInformalSteps(options.proofText, options.primaryAgent);
  // The reviewers only see the steps. If the steps do not cover the proof text, part
  // of the proof was never reviewed, so a clean pass is impossible.
  const coverage = stepCoverage(options.proofText, steps);
  const stepsIncomplete =
    coverage < 0.8
      ? `the numbered steps cover only ${Math.round(coverage * 100)}% of the proof text`
      : undefined;

  // 2. Run adversarial reviewers (two independent reviewers) AND small-case Python check in parallel
  options.onProgress?.(
    'informal-review',
    `Attacking ${steps.length} step(s) with adversarial reviewers (${options.reviewers[0]}, ${options.reviewers[1]}) and citation checks...`,
  );

  const [reviewerPair, computationalChecks] = await Promise.all([
    runAdversarialReviewers({
      claim: options.claim,
      steps,
      reviewers: options.reviewers,
    }),
    options.skipCodeCheck
      ? Promise.resolve([])
      : runSmallCaseCodeCheck({
          claim: options.claim,
          steps,
          agentId: options.primaryAgent,
        }),
  ]);

  const [rev1, rev2] = reviewerPair;
  const allAttacks = [...rev1.attacks, ...rev2.attacks];
  const citations = mergeCitations(rev1.citations, rev2.citations);

  // 3. Optional weakest-step Lean formalization attempt (when feasible)
  let formalizationAttempt: InformalReviewResult['formalizationAttempt'];
  if (!options.skipLeanFormalize) {
    options.onProgress?.(
      'informal-formalize',
      'Attempting Lean 4 formalization of the weakest step (when feasible)...',
    );
    formalizationAttempt = await tryFormalizeWeakestStep({
      claim: options.claim,
      steps,
      attacks: allAttacks,
      agentId: options.primaryAgent,
    });
  }

  // 4. Determine informal verdict — NEVER returns VERIFIED!
  const counterexampleHit = computationalChecks.find((c) => c.counterexampleFound);
  const badCitation = citations.find(
    (c) => c.exists === 'no' || c.matchesClaim === 'no',
  );

  let verdict: Verdict;
  let gapStep: number | undefined;
  let agreed = false;
  let summary = '';

  if (counterexampleHit && !rev1.gapFound && !rev2.gapFound) {
    // The Python check is AI-written code: it can "find" a counterexample that does not
    // even satisfy the claim's hypotheses. Alone, against two reviewers who found no
    // gap, it is not enough to accuse a proof; it is enough to stop a clean pass.
    agreed = false;
    verdict = 'NEEDS EXPERT';
    summary = `The small-case Python check reported a counterexample (${counterexampleHit.stdout.slice(0, 180)}), but neither reviewer found a gap. The AI-written check may be wrong (for example, a test case that does not meet the claim's hypotheses). A human should look.`;
  } else if (counterexampleHit) {
    // Machine-verified counterexample settles the matter!
    const candidateStep = rev1.gapStep ?? rev2.gapStep ?? 1;
    gapStep = candidateStep;
    agreed = true;
    verdict = `INFORMAL: GAP AT STEP ${gapStep}`;
    summary = `Small-case Python computation found a concrete counterexample (${counterexampleHit.stdout.slice(0, 180)}).`;
  } else if (rev1.gapFound && rev2.gapFound) {
    const stepsFlagged = [rev1.gapStep, rev2.gapStep].filter(
      (n): n is number => typeof n === 'number' && n >= 1,
    );
    gapStep = stepsFlagged.length > 0 ? Math.min(...stepsFlagged) : 1;
    agreed = true;
    verdict = `INFORMAL: GAP AT STEP ${gapStep}`;
    summary = `Both adversarial reviewers found a mathematical gap (earliest at Step ${gapStep}). ${rev1.summary}`;
  } else if (
    !rev1.gapFound &&
    !rev2.gapFound &&
    !badCitation &&
    (rev1.incomplete || rev2.incomplete || stepsIncomplete)
  ) {
    agreed = false;
    verdict = 'NEEDS EXPERT';
    summary = `No reviewer reported a clear gap, but the review was not complete: ${[rev1.incomplete, rev2.incomplete, stepsIncomplete].filter(Boolean).join('; ')}. A human should look.`;
  } else if (!rev1.gapFound && !rev2.gapFound && !badCitation) {
    agreed = true;
    verdict = 'INFORMAL: NO GAP FOUND';
    summary =
      'Neither adversarial reviewer found a logical gap, and no small-case counterexample was found. Note: this is AI review only, NOT a machine-verified formal proof.';
  } else if (badCitation) {
    gapStep = rev1.gapStep ?? rev2.gapStep ?? 1;
    agreed = false;
    verdict = `INFORMAL: GAP AT STEP ${gapStep}`;
    summary = `Citation audit flagged a fabricated or misapplied theorem: "${badCitation.citation}" (${badCitation.notes}).`;
  } else {
    // One reviewer found a gap and the other did not -> NEEDS EXPERT!
    gapStep = rev1.gapStep ?? rev2.gapStep ?? undefined;
    agreed = false;
    verdict = 'NEEDS EXPERT';
    summary = `Independent reviewers disagreed on whether the proof has a genuine gap (${rev1.agent}: ${rev1.gapFound ? `gap at step ${rev1.gapStep}` : 'no gap'}; ${rev2.agent}: ${rev2.gapFound ? `gap at step ${rev2.gapStep}` : 'no gap'}). Human mathematician review is needed.`;
  }

  return {
    verdict,
    result: {
      steps,
      attacks: allAttacks,
      citations,
      computationalChecks,
      formalizationAttempt,
      reviewers: [options.reviewers[0], options.reviewers[1]],
      gapStep,
      agreed,
      summary,
      durationMs: Date.now() - start,
    },
  };
}
