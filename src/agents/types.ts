import type { AgentId } from '../types.js';

export interface AgentInvokeOptions {
  systemPrompt?: string;
  timeoutMs?: number;
  roleTag?: string;
}

export interface AgentBackend {
  readonly id: AgentId;
  readonly displayName: string;
  invoke(prompt: string, options?: AgentInvokeOptions): Promise<string>;
}

export interface DetectedAgent {
  id: Exclude<AgentId, 'mock'>;
  binaryPath: string;
  displayName: string;
}
