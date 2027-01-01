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

/** True if the steps hold the whole proof, in order, with nothing changed but white space. */
export function keepsEveryWord(proofText: string, steps: InformalStep[]): boolean {
  const plain = (t: string) => t.replace(/\s+/g, '');
  return plain(steps.map((s) => s.text).join('')) === plain(proofText);
}

/**
 * Cut the proof where the AI's steps begin. Only the cuts are taken from its answer: a
 * step it repaired, rewrote or left out stays as the author wrote it, in the step before.
 */
export function cutAtSteps(proofText: string, steps: Array<{ title?: string; text?: string }>): InformalStep[] {
  // The proof without white space, and where each of its characters stands in the original
  const places: number[] = [];
  for (let i = 0; i < proofText.length; i++) if (!/\s/.test(proofText[i])) places.push(i);
  const plain = places.map((i) => proofText[i]).join('');
  const cuts: Array<{ at: number; title: string }> = [];
  let from = 0;
  for (const step of steps) {
    const text = String(step.text ?? '').replace(/\s+/g, '');
    const at = text ? plain.indexOf(text, from) : -1;
    if (at === -1) continue;
    cuts.push({ at: cuts.length === 0 ? 0 : places[at], title: String(step.title ?? '').trim() });
    from = at + text.length;
  }
  return cuts.map((cut, i) => ({
    number: i + 1,
    title: cut.title || `Step ${i + 1}`,
    text: proofText.slice(cut.at, cuts[i + 1]?.at).trim(),
  }));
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
    const split = Array.isArray(parsed.steps) ? cutAtSteps(proofText, parsed.steps) : [];
    if (split.length > 1 || heuristic.length === 0) return split.length > 0 ? split : heuristic;
  } catch {
    // Fall back to deterministic heuristic splitter
  }

  return heuristic.length > 0
    ? heuristic
    : [{ number: 1, title: 'Proof', text: proofText.trim() }];
}
