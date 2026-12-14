import fs from 'node:fs';
import path from 'node:path';
import type { AgentId } from '../types.js';
import { getSafeTmpDir, runProcess, whichBinary } from '../lean/toolchain.js';
import { createMockAgent } from './mock.js';
import type { AgentBackend, AgentInvokeOptions } from './types.js';

function combinePrompt(prompt: string, systemPrompt?: string): string {
  if (!systemPrompt) return prompt;
  return `${systemPrompt}\n\n---\n\n${prompt}`;
}

async function runClaude(
  prompt: string,
  options: AgentInvokeOptions = {},
): Promise<string> {
  const bin = whichBinary('claude');
  if (!bin) throw new Error('`claude` CLI not found on PATH.');

  const args = ['-p', '--no-session-persistence', '--tools', ''];
  if (options.systemPrompt) {
    args.push('--append-system-prompt', options.systemPrompt);
  }

  const res = await runProcess(bin, args, {
    stdin: prompt,
    timeoutMs: options.timeoutMs ?? 120_000,
    env: process.env,
  });

  if (res.code !== 0) {
    throw new Error(
      `Claude CLI failed (exit ${res.code}): ${(res.stderr || res.stdout).trim().slice(0, 600)}`,
    );
  }
  return res.stdout.trim();
}

async function runCodex(
  prompt: string,
  options: AgentInvokeOptions = {},
): Promise<string> {
  const bin = whichBinary('codex');
  if (!bin) throw new Error('`codex` CLI not found on PATH.');

  const tmpDir = getSafeTmpDir();
  const outFile = path.join(
    tmpDir,
    `codex-out-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`,
  );

  const fullPrompt = combinePrompt(prompt, options.systemPrompt);
  const args = [
    'exec',
    '--ephemeral',
    '--skip-git-repo-check',
    '--sandbox',
    'read-only',
    '-c',
    'model_reasoning_effort=low',
    '-o',
    outFile,
    '-',
  ];

  try {
    const res = await runProcess(bin, args, {
      stdin: fullPrompt,
      timeoutMs: options.timeoutMs ?? 180_000,
      env: process.env,
    });

    if (fs.existsSync(outFile)) {
      const content = fs.readFileSync(outFile, 'utf8').trim();
      if (content.length > 0) return content;
    }

    if (res.code !== 0) {
      throw new Error(
        `Codex CLI failed (exit ${res.code}): ${(res.stderr || res.stdout).trim().slice(0, 600)}`,
      );
    }
    return res.stdout.trim();
  } finally {
    try {
      if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
    } catch {
      // ignore
    }
  }
}

async function runGemini(
  prompt: string,
  options: AgentInvokeOptions = {},
): Promise<string> {
  const bin = whichBinary('gemini');
  if (!bin) throw new Error('`gemini` CLI not found on PATH.');

  const fullPrompt = combinePrompt(prompt, options.systemPrompt);
  const res = await runProcess(bin, ['-p', '', '-o', 'text'], {
    stdin: fullPrompt,
    timeoutMs: options.timeoutMs ?? 120_000,
    env: process.env,
  });

  if (res.code !== 0) {
    throw new Error(
      `Gemini CLI failed (exit ${res.code}): ${(res.stderr || res.stdout).trim().slice(0, 600)}`,
    );
  }
  return res.stdout.trim();
}

async function runOpencode(
  prompt: string,
  options: AgentInvokeOptions = {},
): Promise<string> {
  const bin = whichBinary('opencode');
  if (!bin) throw new Error('`opencode` CLI not found on PATH.');

  const fullPrompt = combinePrompt(prompt, options.systemPrompt);
  const res = await runProcess(bin, ['run', '--archived', fullPrompt], {
    timeoutMs: options.timeoutMs ?? 120_000,
    env: process.env,
  });

  if (res.code !== 0) {
    throw new Error(
      `OpenCode CLI failed (exit ${res.code}): ${(res.stderr || res.stdout).trim().slice(0, 600)}`,
    );
  }
  return res.stdout.trim();
}

export function createAgentBackend(id: AgentId): AgentBackend {
  switch (id) {
    case 'claude':
      return {
        id: 'claude',
        displayName: 'Claude Code CLI (claude -p)',
        invoke: runClaude,
      };
    case 'codex':
      return {
        id: 'codex',
        displayName: 'OpenAI Codex CLI (codex exec)',
        invoke: runCodex,
      };
    case 'gemini':
      return {
        id: 'gemini',
        displayName: 'Google Gemini CLI (gemini -p)',
        invoke: runGemini,
      };
    case 'opencode':
      return {
        id: 'opencode',
        displayName: 'OpenCode CLI (opencode run)',
        invoke: runOpencode,
      };
    case 'mock':
      return createMockAgent();
  }
}
