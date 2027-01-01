import type { AgentId } from '../types.js';
import { whichBinary } from '../lean/toolchain.js';
import type { DetectedAgent } from './types.js';

const AGENT_DEFS: Array<{
  id: Exclude<AgentId, 'mock'>;
  bin: string;
  displayName: string;
}> = [
  { id: 'claude', bin: 'claude', displayName: 'Claude Code CLI' },
  { id: 'codex', bin: 'codex', displayName: 'OpenAI Codex CLI' },
  { id: 'gemini', bin: 'gemini', displayName: 'Google Gemini CLI' },
  { id: 'opencode', bin: 'opencode', displayName: 'OpenCode CLI' },
];

export const AGENT_IDS: readonly AgentId[] = ['claude', 'codex', 'gemini', 'opencode', 'mock'];

export function detectInstalledAgents(): DetectedAgent[] {
  const found: DetectedAgent[] = [];
  for (const def of AGENT_DEFS) {
    const binPath = whichBinary(def.bin);
    if (binPath) {
      found.push({
        id: def.id,
        binaryPath: binPath,
        displayName: def.displayName,
      });
    }
  }
  return found;
}

/** Throws on a misspelled agent or a wrong number of judges, before any work starts. */
export function checkAgentChoice(preferred: string = 'auto', explicitJudges?: string[]): void {
  for (const id of [preferred, ...(explicitJudges ?? [])]) {
    if (id !== 'auto' && !(AGENT_IDS as readonly string[]).includes(id)) {
      throw new Error(`Unknown agent "${id}". Use one of: ${AGENT_IDS.join(', ')}.`);
    }
  }
  if (explicitJudges?.includes('auto')) throw new Error('Name the two judges, for example claude,codex.');
  if (explicitJudges && explicitJudges.length !== 2) {
    throw new Error(`Give exactly two judges, for example claude,codex. You gave ${explicitJudges.length}.`);
  }
}

export interface AgentSelection {
  primary: AgentId;
  judges: [AgentId, AgentId];
  detected: DetectedAgent[];
}

export function selectAgents(
  preferred: AgentId | 'auto' = 'auto',
  explicitJudges?: AgentId[],
): AgentSelection {
  const detected = detectInstalledAgents();
  checkAgentChoice(preferred, explicitJudges);

  if (preferred === 'mock') {
    const j: [AgentId, AgentId] =
      explicitJudges && explicitJudges.length >= 2
        ? [explicitJudges[0], explicitJudges[1]]
        : ['mock', 'mock'];
    return { primary: 'mock', judges: j, detected };
  }

  if (preferred !== 'auto') {
    const j: [AgentId, AgentId] =
      explicitJudges && explicitJudges.length >= 2
        ? [explicitJudges[0], explicitJudges[1]]
        : [preferred, preferred];
    return { primary: preferred, judges: j, detected };
  }

  if (detected.length === 0) {
    throw new Error(
      'No supported AI CLI detected on PATH. Install one of: claude, codex, gemini, or opencode, and log in to it.',
    );
  }

  const primary = detected[0].id;
  if (explicitJudges && explicitJudges.length >= 2) {
    return {
      primary,
      judges: [explicitJudges[0], explicitJudges[1]],
      detected,
    };
  }

  // When two or more CLIs are installed, use two distinct models for independent judging!
  const second = detected.length >= 2 ? detected[1].id : primary;
  return {
    primary,
    judges: [primary, second],
    detected,
  };
}
