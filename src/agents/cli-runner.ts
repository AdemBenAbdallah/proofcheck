import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { AgentId } from '../types.js';
import { getSafeTmpDir, runProcess, whichBinary } from '../lean/toolchain.js';
import { createMockAgent } from './mock.js';
import { runAgentSandboxed } from '../sandbox.js';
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

  // No tools at all: --tools covers the built-in ones, the other flag those of MCP servers
  const args = ['-p', '--no-session-persistence', '--strict-mcp-config', '--tools', ''];
  if (options.systemPrompt) {
    args.push('--append-system-prompt', options.systemPrompt);
  }

  // An empty folder: started in the proof's folder, Claude Code would load that folder's
  // settings (which can run commands) and its CLAUDE.md (which can talk to the judge).
  const workDir = fs.mkdtempSync(path.join(getSafeTmpDir(), 'judge-'));
  let res;
  try {
    res = await runProcess(bin, args, {
      cwd: workDir,
      stdin: prompt,
      timeoutMs: options.timeoutMs ?? 120_000,
      env: process.env,
    });
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }

  if (res.code !== 0) {
    throw new Error(
      `Claude CLI failed (exit ${res.code}): ${(res.stderr || res.stdout).trim().slice(0, 600)}`,
    );
  }
  return res.stdout.trim();
}

/**
 * Account dispatchers (like Omarchy's) resolve the account home from files we hide
 * in the sandbox. Resolve it here, outside, and call the real binary directly.
 */
function codexBinary(found: string): string {
  if (!found.includes('agent-accounts')) return found;
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (dir.includes('agent-accounts')) continue;
    const p = path.join(dir, 'codex');
    if (fs.existsSync(p)) return p;
  }
  return found;
}

function codexEnv(): NodeJS.ProcessEnv {
  if (process.env.CODEX_HOME) return process.env;
  const dispatcherHome = whichBinary('omarchy-agent-account-home');
  if (dispatcherHome) {
    try {
      const home = execFileSync(dispatcherHome, ['codex'], { encoding: 'utf8', timeout: 10_000 }).trim();
      if (home) return { ...process.env, CODEX_HOME: home };
    } catch {
      // fall through
    }
  }
  return process.env;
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
    const res = await runAgentSandboxed('codex', codexBinary(bin), args, {
      stdin: fullPrompt,
      timeoutMs: options.timeoutMs ?? 180_000,
      env: codexEnv(),
      writable: [path.dirname(outFile)],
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
  const res = await runAgentSandboxed('gemini', bin, ['-p', '', '-o', 'text'], {
    stdin: fullPrompt,
    timeoutMs: options.timeoutMs ?? 120_000,
    env: { ...process.env, GEMINI_CLI_TRUST_WORKSPACE: 'true' },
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
  const res = await runAgentSandboxed('opencode', bin, ['run', '--archived', fullPrompt], {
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
