import { checkAgentChoice, selectAgents } from './agents/detect.js';
import { runStatementFidelity } from './fidelity/check.js';
import { verifyInformalProof } from './informal/verify.js';
import { cleanDeep } from './report/clean.js';
import { loadProofInput } from './input/loader.js';
import { verifyLeanProof } from './lean/verify.js';
import type {
  AgentId,
  EvidenceItem,
  LeanMachineResult,
  ProofCheckReport,
  TrustBoundarySummary,
  Verdict,
  VerifyOptions,
} from './types.js';

export const PROOFCHECK_VERSION = '0.1.0';

function buildLeanEvidence(lean: LeanMachineResult): EvidenceItem[] {
  const items: EvidenceItem[] = [];

  if (!lean.built) {
    items.push({
      category: 'build',
      severity: 'error',
      source: 'machine',
      message: 'Lean 4 build failed.',
      details: lean.buildOutput.slice(0, 2000),
    });
    return items;
  }

  items.push({
    category: 'build',
    severity: 'info',
    source: 'machine',
    message: `Lean 4 build succeeded with toolchain ${lean.toolchain}.`,
  });

  for (const flag of lean.staticFlags) {
    const category: EvidenceItem['category'] =
      flag.kind === 'sorry' || flag.kind === 'admit'
        ? 'sorry'
        : flag.kind === 'axiom'
          ? 'axiom'
          : flag.kind === 'macro_or_notation' || flag.kind === 'runs_code'
            ? 'metaprogramming'
            : flag.kind === 'local_instance'
              ? 'local_instance'
              : flag.kind === 'shadowed_def'
                ? 'shadowed_def'
                : 'trusted_code';
    items.push({
      category,
      severity: flag.severity === 'fatal' ? 'error' : 'warning',
      source: 'machine',
      message: flag.message,
      file: flag.file,
      line: flag.line,
      snippet: flag.snippet,
    });
  }

  if (lean.mainTheorem) {
    const thm = lean.mainTheorem;
    if (thm.hasSorryAx) {
      items.push({
        category: 'sorry',
        severity: 'error',
        source: 'machine',
        message: `Main theorem \`${thm.name}\` depends transitively on \`sorryAx\`.`,
        file: thm.file,
        line: thm.line,
        details: `Axioms: ${thm.axioms.join(', ') || '(none)'}`,
      });
    }
    if (thm.disallowedAxioms.length > 0) {
      items.push({
        category: 'axiom',
        severity: 'error',
        source: 'machine',
        message: `Main theorem \`${thm.name}\` uses disallowed axiom(s): ${thm.disallowedAxioms.join(', ')}.`,
        file: thm.file,
        line: thm.line,
        details: `Full axiom list: ${thm.axioms.join(', ')}`,
      });
    } else {
      items.push({
        category: 'axiom',
        severity: 'info',
        source: 'machine',
        message: `Axiom audit passed for \`${thm.name}\`: ${thm.axioms.length > 0 ? thm.axioms.join(', ') : '(no axioms used)'}.`,
        file: thm.file,
        line: thm.line,
      });
    }
  }

  if (lean.kernelReplay.ran) {
    items.push({
      category: 'kernel_replay',
      severity: lean.kernelReplay.passed ? 'info' : 'error',
      source: 'machine',
      message: lean.kernelReplay.passed
        ? `Kernel replay (${lean.kernelReplay.tool}) accepted all compiled declarations.`
        : `Kernel replay (${lean.kernelReplay.tool}) REJECTED the compiled proof.`,
      details: lean.kernelReplay.output,
    });
  }

  if (lean.secondCheck?.ran) {
    items.push({
      category: 'kernel_replay',
      severity: lean.secondCheck.accepted ? 'info' : 'error',
      source: 'machine',
      message: lean.secondCheck.accepted
        ? 'The second checker (nanoda), which shares no code with Lean, accepted the theorem.'
        : 'The second checker (nanoda), which shares no code with Lean, did NOT accept the theorem.',
      details: lean.secondCheck.output,
    });
  }

  if (lean.referenceComparison) {
    items.push({
      category: 'reference_diff',
      severity: lean.referenceComparison.matched ? 'info' : 'error',
      source: 'machine',
      message: lean.referenceComparison.matched
        ? `Reference formal statement matched term-by-term (${lean.referenceComparison.tool}).`
        : `Reference formal statement MISMATCH (${lean.referenceComparison.tool}).`,
      details: lean.referenceComparison.diffSummary,
    });
  }

  return items;
}

const MOCK_NOTE =
  'the "mock" agent is an offline stand-in for tests, not an AI. Use claude, codex, gemini or opencode.';

/** The verdict for a Lean proof that did not pass every machine check. */
export function leanFailureVerdict(lean: LeanMachineResult): Verdict {
  if (lean.incomplete) return 'NEEDS EXPERT';
  const onlyTheReferenceDiffers =
    lean.built &&
    lean.referenceComparison &&
    !lean.referenceComparison.matched &&
    lean.mainTheorem &&
    !lean.mainTheorem.hasSorryAx &&
    lean.mainTheorem.disallowedAxioms.length === 0 &&
    lean.staticFlags.every((f) => f.severity !== 'fatal') &&
    (!lean.kernelReplay.ran || lean.kernelReplay.passed);
  return onlyTheReferenceDiffers ? 'PROVES SOMETHING ELSE' : 'NOT A PROOF';
}

export const MAX_CLAIM_CHARS = 2000;

/**
 * A claim is one mathematical statement. Line breaks are collapsed so a claim cannot
 * imitate the structure of the prompts (fake "proof steps", fake instructions).
 */
export function normalizeClaim(claim: string): string {
  const c = claim.replace(/\s+/g, ' ').trim();
  if (c.length > MAX_CLAIM_CHARS) {
    throw new Error(
      `The claim is ${c.length} characters long. A claim should be one statement of at most ${MAX_CLAIM_CHARS} characters; put the proof in the proof file.`,
    );
  }
  return c;
}

export async function verifyProof(options: VerifyOptions): Promise<ProofCheckReport> {
  return cleanDeep(await runVerification(options));
}

async function runVerification(
  rawOptions: VerifyOptions,
): Promise<ProofCheckReport> {
  const options = { ...rawOptions, claim: normalizeClaim(rawOptions.claim ?? '') };
  const start = Date.now();
  if (!options.claim && !options.referencePath) {
    throw new Error('Nothing to check the proof against: give a claim, a reference statement, or both.');
  }
  checkAgentChoice(options.agent, options.judges);
  const input = await loadProofInput(options.proofPath, {
    allowUrlFetch: options.allowUrlFetch,
  });

  try {
    const agentsUsed: AgentId[] = [];
    const evidence: EvidenceItem[] = [];

    // =========================================================================
    // PATH A: LEAN 4 PROOF (Machine checks first, NEVER LLM opinion for proofs)
    // =========================================================================
    if (input.kind === 'lean-file' || input.kind === 'lean-project') {
      const lean = await verifyLeanProof({
        proofPath: input.localPath,
        referencePath: options.referencePath,
        theoremName: options.theoremName,
        onProgress: options.onProgress,
      });

      evidence.push(...buildLeanEvidence(lean));

      const trustBoundary: TrustBoundarySummary = {
        checkedByMachine: [
          `Lean 4 compilation with pinned toolchain (${lean.toolchain})`,
          'Static scan across all local/imported .lean files for sorry, admit, axiom, native_decide, implemented_by, extern, unsafe, debug.skipKernelTC, macros/notation, local instances, shadowed definitions',
          lean.mainTheorem
            ? `Transitive axiom check on \`${lean.mainTheorem.name}\` (allowed: propext, Classical.choice, Quot.sound)`
            : 'Theorem discovery in compiled environment',
          ...(lean.kernelReplay.ran ? [`Independent kernel replay via ${lean.kernelReplay.tool}`] : []),
          ...(lean.secondCheck?.accepted ? ['Second check with nanoda, a checker that shares no code with Lean'] : []),
          ...(lean.referenceComparison
            ? [
                `Term-by-term formal statement comparison against reference (${lean.referenceComparison.tool})`,
              ]
            : []),
        ],
        aiOpinionOnly: [],
        notChecked: [
          ...(lean.secondCheck && !lean.secondCheck.ran
            ? [`The second check with nanoda did not run: ${lean.secondCheck.output} Lean's own kernel did check the proof.`]
            : []),
          ...(lean.unusedFiles?.length
            ? [
                `${lean.unusedFiles.length} Lean file(s) in the project that this proof does not use: ${lean.unusedFiles.slice(0, 5).join(', ')}${lean.unusedFiles.length > 5 ? ', ...' : ''}`,
              ]
            : []),
          ...(lean.packagesBelieved?.length
            ? [
                `The compiled files of ${lean.packagesBelieved.join(', ')} in the project (PROOFCHECK_TRUST_PROJECT_PACKAGES=1). Use this only for your own projects.`,
              ]
            : []),
          ...(lean.packagesNotTrusted ?? []).map((p) => `Package treated as part of the proof, not as a library. ${p}`),
        ],
      };

      // Machine failure -> immediate NOT A PROOF or PROVES SOMETHING ELSE (zero LLM calls!)
      if (!lean.passedMachineChecks) {
        const verdict = leanFailureVerdict(lean);
        const isRefMismatch = verdict === 'PROVES SOMETHING ELSE';

        trustBoundary.notChecked.push(
          lean.incomplete
            ? lean.secondCheck
              ? `Whether the proof is right: ${lean.incomplete}`
              : `The compiled proof was not replayed in the kernel: ${lean.incomplete}`
            : 'Natural-language statement fidelity (skipped because machine verification already rejected the proof).',
        );

        return {
          version: PROOFCHECK_VERSION,
          timestamp: new Date().toISOString(),
          verdict,
          verdictExplanation:
            lean.machineVerdictReason ??
            (isRefMismatch
              ? 'The Lean proof compiles cleanly, but the theorem statement does not match the reference formal statement.'
              : 'The Lean proof failed machine verification.'),
          claim: options.claim,
          proofSource: input.originalSource,
          proofKind: input.kind,
          referenceSource: options.referencePath,
          evidence,
          trustBoundary,
          lean,
          agentsUsed,
          durationMs: Date.now() - start,
        };
      }

      // Machine checks passed! If a reference formal statement matched AND no English claim was given,
      // or when an English claim IS given, run controlled blind statement-fidelity check.
      const claimTrimmed = options.claim.trim();
      const referenceUsesProof = lean.referenceComparison?.proofFilesUsed ?? [];
      if (!claimTrimmed && lean.referenceComparison?.matched && referenceUsesProof.length > 0) {
        trustBoundary.notChecked.push(
          `What the reference statement means: it uses files that come with the proof or from an unofficial package (${referenceUsesProof.join(', ')})`,
        );
        return {
          version: PROOFCHECK_VERSION,
          timestamp: new Date().toISOString(),
          verdict: 'NEEDS EXPERT',
          verdictExplanation: `The proved statement equals the reference, but the reference itself uses files that come with the proof or from an unofficial package (${referenceUsesProof.join(', ')}). Those files can change what the reference says, for example by redefining "prime". Read them, or give the claim in words with --claim.`,
          claim: options.claim,
          proofSource: input.originalSource,
          proofKind: input.kind,
          referenceSource: options.referencePath,
          evidence,
          trustBoundary,
          lean,
          agentsUsed,
          durationMs: Date.now() - start,
        };
      }
      if (!claimTrimmed && lean.referenceComparison?.matched) {
        return {
          version: PROOFCHECK_VERSION,
          timestamp: new Date().toISOString(),
          verdict: 'VERIFIED',
          verdictExplanation:
            'Lean kernel accepted the proof with only standard axioms, leanchecker replayed it cleanly, and the proved statement matched the reference formal statement term-by-term.',
          claim: options.claim,
          proofSource: input.originalSource,
          proofKind: input.kind,
          referenceSource: options.referencePath,
          evidence,
          trustBoundary,
          lean,
          agentsUsed,
          durationMs: Date.now() - start,
        };
      }

      // Stage 2: Controlled LLM statement fidelity (blind back-translation + independent judges)
      let selection: ReturnType<typeof selectAgents> | undefined;
      let noAgent = '';
      try {
        selection = selectAgents(options.agent ?? 'auto', options.judges);
      } catch (err) {
        // Keep the machine results: only the comparison with the claim is missing
        noAgent = err instanceof Error ? err.message : String(err);
      }
      if (!selection) {
        trustBoundary.notChecked.push(`Whether the theorem says what you claimed. ${noAgent}`);
        return {
          version: PROOFCHECK_VERSION,
          timestamp: new Date().toISOString(),
          verdict: 'NEEDS EXPERT',
          verdictExplanation: `Lean accepted the proof, but nothing compared the theorem with your claim. ${noAgent} Or read the theorem yourself, or give a reference statement with --ref.`,
          claim: options.claim,
          proofSource: input.originalSource,
          proofKind: input.kind,
          referenceSource: options.referencePath,
          evidence,
          trustBoundary,
          lean,
          agentsUsed,
          durationMs: Date.now() - start,
        };
      }
      for (const a of [selection.primary, ...selection.judges]) {
        if (!agentsUsed.includes(a)) agentsUsed.push(a);
      }

      const fidelity = await runStatementFidelity({
        claim: claimTrimmed,
        leanResult: lean,
        translatorAgent: selection.primary,
        judgeAgents: selection.judges,
        onProgress: options.onProgress,
      });
      if (referenceUsesProof.length > 0) {
        trustBoundary.notChecked.push(
          `What the reference statement means: it uses files that come with the proof or from an unofficial package (${referenceUsesProof.join(', ')})`,
        );
      }

      trustBoundary.aiOpinionOnly.push(
        `Blind back-translation of the Lean kernel statement into plain English (via ${fidelity.translatorAgent}, without seeing your claim)`,
        `Independent statement-fidelity comparison by 2 judges (${fidelity.judges.map((j) => j.agent).join(', ')}) checking whether the formal statement matches your plain-English claim`,
      );

      for (const diff of fidelity.differences) {
        const byComputer = Boolean(fidelity.leftToAPerson) && diff === fidelity.differences.at(-1);
        evidence.push({
          category: 'statement_diff',
          // Remarks of judges who both said MATCH are not errors, the computer's own reason is
          severity: fidelity.consensus === 'MATCH' || (fidelity.leftToAPerson && !byComputer) ? 'info' : 'error',
          source: byComputer ? 'machine' : 'ai',
          message: `[${diff.category}] ${diff.explanation}`,
          details: `Claimed: ${diff.claimed}\nProved: ${diff.proved}`,
        });
      }

      let verdict: Verdict;
      let verdictExplanation: string;

      const mockJudge = selection.judges.includes('mock') && !options.allowMockPass;
      if (fidelity.consensus === 'MATCH' && mockJudge) {
        verdict = 'NEEDS EXPERT';
        verdictExplanation = `Lean accepted the proof, but nothing compared the theorem with your claim: ${MOCK_NOTE}`;
      } else if (fidelity.consensus === 'MATCH') {
        verdict = 'VERIFIED';
        verdictExplanation =
          'The Lean 4 kernel (and leanchecker) verified the proof with only standard foundational axioms, and both independent statement-fidelity judges confirmed the formal theorem matches your claim.';
      } else if (fidelity.consensus === 'DIFFERENT') {
        verdict = 'PROVES SOMETHING ELSE';
        verdictExplanation =
          'The Lean 4 code compiles with valid axioms, BUT the theorem statement that was actually proved differs from what was claimed.';
      } else if (fidelity.problem) {
        verdict = 'NEEDS EXPERT';
        verdictExplanation = `Lean accepted the proof, but the comparison of the theorem with your claim did not finish. ${fidelity.problem}`;
      } else if (fidelity.leftToAPerson && !mockJudge) {
        verdict = 'NEEDS EXPERT';
        verdictExplanation = `Lean accepted the proof, and both AI judges say that it proves your claim. proofcheck still leaves it to a person, because ${fidelity.leftToAPerson}. Read the theorem yourself, and every definition that it uses.`;
      } else {
        verdict = 'NEEDS EXPERT';
        verdictExplanation =
          'The Lean 4 proof compiled with valid axioms, but the independent statement-fidelity judges disagreed or could not confirm whether the formal statement matches your claim. A human mathematician should inspect the statement.';
      }

      return {
        version: PROOFCHECK_VERSION,
        timestamp: new Date().toISOString(),
        verdict,
        verdictExplanation,
        claim: options.claim,
        proofSource: input.originalSource,
        proofKind: input.kind,
        referenceSource: options.referencePath,
        evidence,
        trustBoundary,
        lean,
        fidelity,
        agentsUsed,
        durationMs: Date.now() - start,
      };
    }

    // =========================================================================
    // PATH B: INFORMAL PROOF (NEVER says VERIFIED)
    // =========================================================================
    if (!options.claim) {
      throw new Error('A written proof needs a claim in words (--claim). A reference statement only works for Lean proofs.');
    }
    const selection = selectAgents(options.agent ?? 'auto', options.judges);
    for (const a of [selection.primary, ...selection.judges]) {
      if (!agentsUsed.includes(a)) agentsUsed.push(a);
    }

    const review = await verifyInformalProof({
      claim: options.claim,
      proofText: input.textContent ?? '',
      primaryAgent: selection.primary,
      reviewers: selection.judges,
      skipCodeCheck: options.skipCodeCheck,
      skipLeanFormalize: options.skipLeanFormalize,
      onProgress: options.onProgress,
    });

    const { result: informal } = review;
    let { verdict } = review;
    if (verdict === 'INFORMAL: NO GAP FOUND' && selection.judges.includes('mock') && !options.allowMockPass) {
      verdict = 'NEEDS EXPERT';
      informal.summary = `Nothing really reviewed this proof: ${MOCK_NOTE}`;
    }

    if (verdict === 'INFORMAL: NO GAP FOUND' && input.missing?.length) {
      verdict = 'NEEDS EXPERT';
      informal.summary = `The reviewers found no gap, but they did not see everything that a reader of this proof sees: ${input.missing.join('; ')}.`;
    }

    for (const atk of informal.attacks) {
      if (atk.status === 'gap') {
        evidence.push({
          category: 'informal_gap',
          severity: atk.severity === 'critical' || atk.severity === 'major' ? 'error' : 'warning',
          source: 'ai',
          message: `Step ${atk.stepNumber} (${atk.agent}): ${atk.issue ?? 'Logical gap detected.'}`,
          snippet: atk.quote,
        });
      }
    }

    for (const cit of informal.citations) {
      if (cit.exists === 'no' || cit.matchesClaim === 'no') {
        evidence.push({
          category: 'citation',
          severity: 'error',
          source: 'ai',
          message: `Citation issue for "${cit.citation}": exists=${cit.exists}, matches=${cit.matchesClaim}. ${cit.notes}`,
        });
      }
    }

    for (const comp of informal.computationalChecks) {
      evidence.push({
        category: 'computation',
        severity: comp.counterexampleFound ? 'error' : 'info',
        source: 'machine',
        message: comp.counterexampleFound
          ? `Small-case Python test found a COUNTEREXAMPLE: ${comp.stdout}`
          : comp.ran
            ? `Small-case Python test (${comp.description}): ${comp.passed ? 'passed' : 'did not pass'}`
            : `Small-case Python test (${comp.description}): not run. ${comp.stderr}`,
        details: comp.stdout || comp.stderr,
      });
    }

    if (informal.formalizationAttempt?.attempted) {
      evidence.push({
        category: 'formalization',
        severity: informal.formalizationAttempt.compiled ? 'info' : 'warning',
        source: 'machine',
        message: informal.formalizationAttempt.notes,
        details: informal.formalizationAttempt.output,
      });
    }

    const trustBoundary: TrustBoundarySummary = {
      checkedByMachine: [
        ...(informal.computationalChecks.some((c) => c.ran)
          ? ['Local Python small-case / counterexample execution (finite cases only, cannot prove universal truth)']
          : []),
        ...(informal.formalizationAttempt?.attempted
          ? [`Lean 4 kernel check of candidate formalization for Step ${informal.formalizationAttempt.stepNumber}`]
          : []),
      ],
      aiOpinionOnly: [
        `Splitting proof into ${informal.steps.length} numbered steps (${selection.primary})`,
        `Adversarial step-by-step review by 2 independent reviewers (${informal.reviewers.join(', ')})`,
        'Audit of cited theorems and references (from AI knowledge — not a full literature search)',
      ],
      notChecked: [
        'Full formal machine verification in a proof assistant (an informal proof can NEVER earn the VERIFIED verdict)',
        ...(input.notes ?? []),
        ...(input.missing ?? []).map((m) => `Not seen by the reviewers: ${m}`),
      ],
    };

    return {
      version: PROOFCHECK_VERSION,
      timestamp: new Date().toISOString(),
      verdict,
      verdictExplanation: informal.summary,
      claim: options.claim,
      proofSource: input.originalSource,
      proofKind: 'informal',
      referenceSource: options.referencePath,
      evidence,
      trustBoundary,
      informal,
      agentsUsed,
      durationMs: Date.now() - start,
    };
  } finally {
    input.cleanup();
  }
}
