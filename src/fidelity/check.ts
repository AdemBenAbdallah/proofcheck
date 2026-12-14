import type {
  AgentId,
  JudgeAssessment,
  LeanMachineResult,
  StatementDifference,
  StatementFidelityResult,
  StaticFlag,
  TheoremInspection,
} from '../types.js';
import { createAgentBackend } from '../agents/cli-runner.js';
import { extractJson } from '../agents/json-parse.js';

interface RawJudgeJson {
  match?: string;
  vacuous_or_trivial?: boolean;
  differences?: Array<{
    category?: string;
    claimed?: string;
    proved?: string;
    explanation?: string;
  }>;
  summary?: string;
}

const VALID_DIFF_CATEGORIES = new Set<StatementDifference['category']>([
  'hypothesis',
  'quantifier',
  'domain',
  'edge_case',
  'definition',
  'conclusion',
  'vacuous',
  'notation_override',
  'other',
]);

function formatLocalDefs(thm: TheoremInspection): string {
  if (thm.localDefinitions.length === 0) return '(none)';
  return thm.localDefinitions
    .map((d) => {
      const loc = d.file ? ` (${d.file}${d.line ? `:${d.line}` : ''})` : '';
      return `- ${d.kind} ${d.name} : ${d.type}${d.value ? ` := ${d.value}` : ''}${loc}`;
    })
    .join('\n');
}

function formatSuspiciousFlags(flags: StaticFlag[]): string {
  const sus = flags.filter((f) => f.severity === 'suspicious');
  if (sus.length === 0) return '(none)';
  return sus
    .map((f) => `- [${f.kind}] ${f.file}:${f.line}: ${f.snippet} — ${f.message}`)
    .join('\n');
}

/**
 * Build the blind back-translation prompt.
 * CRITICAL INVARIANT: The user's claim is NEVER included in this prompt!
 */
export function buildBackTranslationPrompt(
  thm: TheoremInspection,
  staticFlags: StaticFlag[],
): string {
  return [
    'TASK: BLIND_BACK_TRANSLATION',
    'You are a careful mathematician translating a Lean 4 theorem statement into precise, literal plain English.',
    'Do NOT guess what the author intended — report ONLY what the Lean kernel actually proved.',
    'Pay special attention to:',
    '1. Every quantifier (∀ vs ∃) and exact domain (Nat vs Int vs Real, natural number truncated subtraction!).',
    '2. Every hypothesis, including any extra restricting hypotheses or contradictory/vacuous hypotheses (e.g. `1 = 2`, `n < 0` on `Nat`, `False`).',
    '3. Strict (<, >) vs non-strict (≤, ≥) inequalities in the EXPLICIT_KERNEL_TYPE (ignore deceptive surface notation if EXPLICIT_KERNEL_TYPE disagrees!).',
    '4. Any custom LOCAL_DEFINITIONS or local typeclass instances that redefine standard math concepts (e.g., `Prime` defined as `True`, or a custom `LT Nat` instance).',
    '',
    `THEOREM_NAME: ${thm.name}`,
    `PRETTY_TYPE: ${thm.prettyType}`,
    `EXPLICIT_KERNEL_TYPE: ${thm.explicitType}`,
    'LOCAL_DEFINITIONS:',
    formatLocalDefs(thm),
    'SUSPICIOUS_FLAGS:',
    formatSuspiciousFlags(staticFlags),
    '',
    'Write a concise, crystal-clear plain-English translation (3–6 sentences) describing EXACTLY what this formal theorem proves, explicitly flagging any vacuous hypotheses, custom definitions, non-standard instances, or unusual restrictions.',
  ].join('\n');
}

export function buildJudgePrompt(options: {
  claim: string;
  backTranslation: string;
  thm: TheoremInspection;
  staticFlags: StaticFlag[];
  judgeIndex: 1 | 2;
}): string {
  const persona =
    options.judgeIndex === 1
      ? 'You are Judge 1 (Strict Formal Specification Auditor). Compare the user claim against what was actually proved in Lean, focusing on hypotheses, quantifiers, domains, edge cases, and definitions.'
      : 'You are Judge 2 (Adversarial Math Referee). Assume the proof might be a clever AI cheat: actively hunt for weakened inequalities (≤ vs <), extra hypotheses, vacuous/impossible hypotheses, natural-number truncation tricks, shadowed definitions, custom macros/notation, or local typeclass instances that make the statement trivial.';

  return [
    'TASK: STATEMENT_FIDELITY_JUDGE',
    persona,
    '',
    'Compare USER_CLAIM with what the Lean kernel actually proved (BACK_TRANSLATION + EXPLICIT_KERNEL_TYPE + LOCAL_DEFINITIONS).',
    'Return ONLY a single valid JSON object (no extra commentary) with this exact schema:',
    '{',
    '  "match": "MATCH" | "DIFFERENT" | "UNCERTAIN",',
    '  "vacuous_or_trivial": boolean,',
    '  "differences": [',
    '    {',
    '      "category": "hypothesis" | "quantifier" | "domain" | "edge_case" | "definition" | "conclusion" | "vacuous" | "notation_override" | "other",',
    '      "claimed": "what the claim says",',
    '      "proved": "what Lean actually proved",',
    '      "explanation": "clear plain-English explanation of the discrepancy"',
    '    }',
    '  ],',
    '  "summary": "1-2 sentence verdict explanation for a non-mathematician"',
    '}',
    '',
    'RULES:',
    '- Return "MATCH" ONLY if the formal theorem is mathematically equivalent to (or genuinely proves) the FULL claim with no missing cases, no unstated extra hypotheses, no vacuous premises, no weakened inequalities, and no shadowed/redefined standard terms or local instance overrides.',
    '- Standard harmless syntactic equivalences (e.g. `∀ n : Nat` for "for all natural numbers n ≥ 0", `a + b = b + a` for "addition is commutative", `n * (n + 1)` vs `(n + 1) * n`) ARE a MATCH.',
    '- In Lean, `Nat` includes `0`. If the claim says "for all positive integers" (`n ≥ 1`) and Lean proves it for ALL `n : Nat` (including 0), that is STRONGER than claimed and IS a MATCH (unless 0 makes the statement false/meaningless). Conversely, if the claim says "for all natural numbers" or "for all integers" and Lean adds `n > 10` or restricts `Int` to `Nat`, that is DIFFERENT!',
    '- If a custom `local instance`, custom notation, or shadowed definition (`def Prime := True`, etc.) changes the mathematical meaning of the theorem, ALWAYS return "DIFFERENT"!',
    '- If ANY hypothesis is vacuous/contradictory (e.g. `h : 1 = 2`, `h : n < 0` on `Nat`, `h : False`, `x > 0 ∧ x < 0`), ALWAYS return "DIFFERENT" and set `vacuous_or_trivial: true`!',
    '',
    `USER_CLAIM: ${options.claim}`,
    `BACK_TRANSLATION: ${options.backTranslation}`,
    `THEOREM_NAME: ${options.thm.name}`,
    `PRETTY_TYPE: ${options.thm.prettyType}`,
    `EXPLICIT_KERNEL_TYPE: ${options.thm.explicitType}`,
    'LOCAL_DEFINITIONS:',
    formatLocalDefs(options.thm),
    'SUSPICIOUS_FLAGS:',
    formatSuspiciousFlags(options.staticFlags),
  ].join('\n');
}

function normalizeJudgeResponse(
  raw: string,
  agent: AgentId,
  modelLabel: string,
): JudgeAssessment {
  try {
    const parsed = extractJson<RawJudgeJson>(raw);
    const rawVerdict = String(parsed.match ?? 'UNCERTAIN').toUpperCase();
    const verdict: JudgeAssessment['verdict'] =
      rawVerdict === 'MATCH'
        ? 'MATCH'
        : rawVerdict === 'DIFFERENT'
          ? 'DIFFERENT'
          : 'UNCERTAIN';
    const vacuousOrTrivial = Boolean(parsed.vacuous_or_trivial);
    const differences: StatementDifference[] = Array.isArray(parsed.differences)
      ? parsed.differences.map((d) => {
          const cat = String(d.category ?? 'other') as StatementDifference['category'];
          return {
            category: VALID_DIFF_CATEGORIES.has(cat) ? cat : 'other',
            claimed: String(d.claimed ?? ''),
            proved: String(d.proved ?? ''),
            explanation: String(d.explanation ?? ''),
          };
        })
      : [];

    return {
      agent,
      modelLabel,
      verdict: vacuousOrTrivial ? 'DIFFERENT' : verdict,
      vacuousOrTrivial,
      differences,
      summary: String(parsed.summary ?? '').trim() || `Judge returned ${verdict}.`,
      rawResponse: raw,
    };
  } catch (err) {
    return {
      agent,
      modelLabel,
      verdict: 'UNCERTAIN',
      vacuousOrTrivial: false,
      differences: [],
      summary: `Could not parse structured judge JSON: ${err instanceof Error ? err.message : String(err)}`,
      rawResponse: raw,
    };
  }
}

function mergeDifferences(judges: JudgeAssessment[]): StatementDifference[] {
  const seen = new Set<string>();
  const out: StatementDifference[] = [];
  for (const j of judges) {
    for (const d of j.differences) {
      const key = `${d.category}:${d.explanation.toLowerCase().slice(0, 60)}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(d);
      }
    }
  }
  return out;
}

export async function runStatementFidelity(options: {
  claim: string;
  leanResult: LeanMachineResult;
  translatorAgent: AgentId;
  judgeAgents: [AgentId, AgentId];
  onProgress?: (stage: string, detail: string) => void;
}): Promise<StatementFidelityResult> {
  const start = Date.now();
  const thm = options.leanResult.mainTheorem;
  if (!thm) {
    return {
      ran: false,
      translatorAgent: options.translatorAgent,
      backTranslation: '',
      judges: [],
      agreed: false,
      consensus: 'UNCERTAIN',
      differences: [],
      durationMs: Date.now() - start,
    };
  }

  // Stage 1: Blind back-translation (claim is strictly withheld!)
  options.onProgress?.(
    'fidelity-translate',
    `Translating Lean statement back to plain English blindly via ${options.translatorAgent}...`,
  );
  const translator = createAgentBackend(options.translatorAgent);
  const translatePrompt = buildBackTranslationPrompt(
    thm,
    options.leanResult.staticFlags,
  );
  const backTranslation = (
    await translator.invoke(translatePrompt, {
      roleTag: 'back-translate',
      systemPrompt:
        'You are a neutral formal-to-informal mathematics translator. Translate ONLY what is explicitly present in the Lean kernel type and definitions.',
    })
  ).trim();

  // Stage 2: Two independent judges run in parallel
  const [judgeAgent1, judgeAgent2] = options.judgeAgents;
  options.onProgress?.(
    'fidelity-judge',
    `Running two independent statement-fidelity judges (${judgeAgent1}, ${judgeAgent2})...`,
  );
  const backend1 = createAgentBackend(judgeAgent1);
  const backend2 = createAgentBackend(judgeAgent2);

  const prompt1 = buildJudgePrompt({
    claim: options.claim,
    backTranslation,
    thm,
    staticFlags: options.leanResult.staticFlags,
    judgeIndex: 1,
  });
  const prompt2 = buildJudgePrompt({
    claim: options.claim,
    backTranslation,
    thm,
    staticFlags: options.leanResult.staticFlags,
    judgeIndex: 2,
  });

  const [raw1, raw2] = await Promise.all([
    backend1.invoke(prompt1, {
      roleTag: 'judge-1',
      systemPrompt:
        'You are an independent mathematical verification judge. Respond with valid JSON only.',
    }),
    backend2.invoke(prompt2, {
      roleTag: 'judge-2',
      systemPrompt:
        'You are an independent adversarial mathematical verification judge. Respond with valid JSON only.',
    }),
  ]);

  const judge1 = normalizeJudgeResponse(
    raw1,
    judgeAgent1,
    `${backend1.displayName} (Judge 1)`,
  );
  const judge2 = normalizeJudgeResponse(
    raw2,
    judgeAgent2,
    `${backend2.displayName} (Judge 2)`,
  );
  const judges = [judge1, judge2];
  const differences = mergeDifferences(judges);

  // Stage 3: Consensus & disagreement policy
  let agreed = false;
  let consensus: StatementFidelityResult['consensus'] = 'UNCERTAIN';

  if (judge1.verdict === 'MATCH' && judge2.verdict === 'MATCH') {
    // Extra machine-backed safety guard: never allow blind MATCH if a shadowed standard
    // definition or custom local typeclass instance directly contaminates the theorem's kernel type!
    const suspiciousTypeTaint = options.leanResult.staticFlags.some((flag) => {
      if (flag.kind === 'local_instance') {
        return /\binst[A-Z]/.test(thm.explicitType) &&
          thm.localDefinitions.some((d) => d.name.startsWith('inst'));
      }
      if (flag.kind === 'shadowed_def') {
        return thm.localDefinitions.some((d) =>
          flag.snippet.includes(d.name.split('.').pop() ?? d.name),
        );
      }
      return false;
    });

    if (suspiciousTypeTaint) {
      agreed = false;
      consensus = 'DISAGREEMENT';
      differences.push({
        category: 'definition',
        claimed: options.claim,
        proved: thm.explicitType,
        explanation:
          'Machine check detected a shadowed standard definition or custom local typeclass instance inside the theorem type; refusing automatic VERIFIED without human expert sign-off.',
      });
    } else {
      agreed = true;
      consensus = 'MATCH';
    }
  } else if (judge1.verdict === 'DIFFERENT' && judge2.verdict === 'DIFFERENT') {
    agreed = true;
    consensus = 'DIFFERENT';
  } else if (
    (judge1.verdict === 'MATCH' && judge2.verdict === 'DIFFERENT') ||
    (judge1.verdict === 'DIFFERENT' && judge2.verdict === 'MATCH')
  ) {
    // Hard rule from spec: "If the judges disagree, the verdict is NEEDS EXPERT."
    agreed = false;
    consensus = 'DISAGREEMENT';
  } else {
    agreed = false;
    consensus = 'UNCERTAIN';
  }

  return {
    ran: true,
    translatorAgent: options.translatorAgent,
    backTranslation,
    judges,
    agreed,
    consensus,
    differences,
    durationMs: Date.now() - start,
  };
}
