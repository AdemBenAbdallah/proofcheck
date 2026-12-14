import type { AgentId, InformalStep } from '../types.js';
import { createAgentBackend } from '../agents/cli-runner.js';
import { extractJson } from '../agents/json-parse.js';

interface RawStepsJson {
  steps?: Array<{
    number?: number;
    title?: string;
    text?: string;
  }>;
}

/**
 * Deterministic fallback splitter for well-structured numbered or multi-paragraph proofs.
 */
export function heuristicSplitSteps(proofText: string): InformalStep[] {
  const cleaned = proofText.trim();
  if (!cleaned) return [];

  // Check if proof explicitly uses "Step 1", "1.", etc.
  const explicitBlocks = cleaned
    .split(/(?=(?:^|\n)\s*(?:Step\s+\d+[:.)]|\d+\.\s+))/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const rawBlocks =
    explicitBlocks.length >= 2
      ? explicitBlocks
      : cleaned
          .split(/\n\s*\n+/)
          .map((s) => s.trim())
          .filter(Boolean);

  const usesStepHeadings = explicitBlocks.length >= 2 && rawBlocks === explicitBlocks;
  return rawBlocks.map((block, idx) => {
    const firstLine = block.split(/\r?\n/)[0] ?? '';
    const title = firstLine.length > 72 ? `${firstLine.slice(0, 69)}...` : firstLine;
    // Keep the proof's own numbering ("Step 3" stays 3); text before "Step 1"
    // (title, claim) is the preamble, number 0, so it does not shift the steps.
    const own = block.match(/^\s*(?:Step\s+(\d+)[:.)]|(\d+)\.\s+)/i);
    const number = usesStepHeadings
      ? own
        ? Number(own[1] ?? own[2])
        : 0
      : idx + 1;
    return {
      number,
      title: title || `Step ${idx + 1}`,
      text: block,
    };
  });
}

function letters(s: string): string {
  return s.replace(/[^\p{L}\p{N}]/gu, '');
}

/** Share of the proof's letters and digits that appear in the steps (0..1). */
export function stepCoverage(proofText: string, steps: InformalStep[]): number {
  const total = letters(proofText).length;
  if (total === 0) return 1;
  const covered = letters(steps.map((s) => s.text).join('')).length;
  return Math.min(1, covered / total);
}

export async function splitInformalSteps(
  proofText: string,
  agentId: AgentId,
): Promise<InformalStep[]> {
  const heuristic = heuristicSplitSteps(proofText);

  // If the proof already has clear explicit Step 1 / Step 2 / ... headings, preserve its exact numbering
  // so "GAP AT STEP n" matches the proof's own step numbers cleanly!
  const hasExplicitStepNumbers = /^\s*Step\s+1\b/im.test(proofText) &&
    /^\s*Step\s+2\b/im.test(proofText);
  if (hasExplicitStepNumbers && heuristic.length >= 2) {
    return heuristic;
  }

  const backend = createAgentBackend(agentId);
  const prompt = [
    'TASK: SPLIT_INFORMAL_STEPS',
    'Split the following informal mathematical proof into a clean ordered list of atomic logical steps (typically 3 to 12 steps).',
    'Preserve every mathematical claim, formula, and citation verbatim — do NOT fix errors or add missing justifications.',
    'Return ONLY valid JSON with this schema:',
    '{ "steps": [ { "number": 1, "title": "short 3-8 word label", "text": "exact step text" } ] }',
    '',
    'PROOF_TEXT:',
    proofText.slice(0, 24_000),
  ].join('\n');

  try {
    const raw = await backend.invoke(prompt, {
      roleTag: 'split-steps',
      systemPrompt:
        'You split mathematical proofs into numbered steps without altering or fixing their logic. Output valid JSON only.',
    });
    const parsed = extractJson<RawStepsJson>(raw);
    if (Array.isArray(parsed.steps) && parsed.steps.length > 0) {
      const split = parsed.steps.map((s, idx) => ({
        number: idx + 1,
        title: String(s.title ?? `Step ${idx + 1}`).trim(),
        text: String(s.text ?? '').trim(),
      }));
      // The AI splitter must not drop text (a long proof, or a proof that asks it to
      // skip a part). If it did, use the deterministic splitter, which keeps everything.
      if (stepCoverage(proofText, split) >= 0.85 || heuristic.length === 0) return split;
      return heuristic;
    }
  } catch {
    // Fall back to deterministic heuristic splitter
  }

  return heuristic.length > 0
    ? heuristic
    : [{ number: 1, title: 'Proof', text: proofText.trim() }];
}
