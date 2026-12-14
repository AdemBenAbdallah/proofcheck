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
      'No supported AI CLI detected on PATH. Install one of: claude, codex, gemini, or opencode (or pass --agent mock for offline testing).',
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
