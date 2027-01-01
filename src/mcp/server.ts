import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { checkAgentChoice, detectInstalledAgents } from '../agents/detect.js';
import { PROOFCHECK_VERSION, verifyProof } from '../index.js';
import { detectToolchain, getSafeTmpDir } from '../lean/toolchain.js';
import { formatHtmlReport } from '../report/html.js';
import { formatJsonReport } from '../report/json.js';
import { oneLine, quoted } from '../report/clean.js';
import { formatMarkdownReport } from '../report/markdown.js';
import type { AgentId, ProofCheckReport } from '../types.js';
import { sandboxStatus } from '../sandbox.js';

/**
 * Minimal Model Context Protocol server over stdio (newline-delimited JSON-RPC 2.0).
 * No network listener at all: it talks only to the MCP client that launched it.
 */

const PROTOCOL_VERSION = '2025-06-18';
const AGENT_IDS = ['auto', 'claude', 'codex', 'gemini', 'opencode', 'mock'] as const;

type JsonRpcId = string | number | null;
interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'check_proof',
    title: 'Check a math proof',
    description:
      'Check whether a math proof really proves what it claims. Lean 4 proofs are checked by machine ' +
      '(build, sorry/axiom/trusted-code scan, axiom audit, kernel replay); whether the formal statement matches ' +
      'the plain-English claim is judged by the local AI CLI. Informal proofs (.md/.tex/.txt/.pdf) get adversarial ' +
      'step-by-step review and are never called correct. Returns one verdict: VERIFIED, PROVES SOMETHING ELSE, ' +
      'NOT A PROOF, INFORMAL: NO GAP FOUND, INFORMAL: GAP AT STEP n, or NEEDS EXPERT, plus evidence and paths to ' +
      'Markdown/JSON/HTML reports. Slow: usually 1-5 minutes.',
    inputSchema: {
      type: 'object',
      properties: {
        claim: { type: 'string', description: 'What the proof is supposed to prove, in plain English or LaTeX.' },
        proof_path: {
          type: 'string',
          description:
            'Absolute path to a .lean file, a Lean Lake project folder, a .md/.tex/.txt/.pdf write-up, or an http(s) URL. Give this OR proof_text.',
        },
        proof_text: { type: 'string', description: 'The proof itself as text. Give this OR proof_path.' },
        proof_format: {
          type: 'string',
          enum: ['lean', 'md', 'tex', 'txt'],
          description: 'Format of proof_text (default: lean if it looks like Lean, else md).',
        },
        reference: {
          type: 'string',
          description:
            'Optional reference formal statement (absolute path to a .lean file, or a Mathlib constant). Makes the statement match fully machine-checked.',
        },
        theorem: { type: 'string', description: 'Optional Lean theorem name to audit (default: the main/last one).' },
        agent: { type: 'string', enum: [...AGENT_IDS], description: 'Which local AI CLI to use (default: auto). "mock" is a stand-in for tests and never gives a passing verdict.' },
        judges: {
          type: 'array',
          items: { type: 'string', enum: ['claude', 'codex', 'gemini', 'opencode', 'mock'] },
          description: 'Optional: two AI CLIs to use as independent statement judges, e.g. ["claude","codex"].',
        },
        report_dir: {
          type: 'string',
          description: 'Optional absolute folder for the report files (default: ~/.cache/proofcheck/reports).',
        },
      },
      required: ['claim'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'proofcheck_status',
    title: 'proofcheck setup status',
    description: 'Show which AI CLIs proofcheck can use and whether Lean 4 is installed.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

function send(msg: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);
}

function textResult(text: string, isError = false, structured?: Record<string, unknown>) {
  return {
    content: [{ type: 'text', text }],
    ...(structured ? { structuredContent: structured } : {}),
    ...(isError ? { isError: true } : {}),
  };
}

function looksLikeLean(text: string): boolean {
  return /^\s*(import|theorem|lemma|example|def|open|namespace)\b/m.test(text) && /:=/.test(text);
}

function summarize(report: ProofCheckReport, files: { md: string; json: string; html: string }): string {
  const lines: string[] = [];
  lines.push(`VERDICT: ${report.verdict}`);
  lines.push('');
  lines.push(oneLine(report.verdictExplanation));
  lines.push('');
  if (report.lean?.mainTheorem) {
    lines.push(`Theorem checked: ${oneLine(report.lean.mainTheorem.name)} : ${oneLine(report.lean.mainTheorem.readableType ?? report.lean.mainTheorem.prettyType)}`);
    lines.push('');
  }
  const evidence = report.evidence ?? [];
  const notable = evidence.filter((e) => e.severity !== 'info');
  const shown = (notable.length > 0 ? notable : evidence).slice(0, 12);
  if (shown.length > 0) {
    lines.push('Evidence:');
    for (const e of shown) {
      const loc = e.file ? ` (${e.file}${e.line ? `:${e.line}` : ''})` : '';
      lines.push(`- [${e.source === 'machine' ? 'MACHINE' : 'AI'}] ${oneLine(e.message + loc)}`);
    }
    lines.push('');
  }
  lines.push('Checked by machine:');
  if (report.trustBoundary.checkedByMachine.length === 0) lines.push('- (nothing: this verdict is AI opinion only)');
  for (const item of report.trustBoundary.checkedByMachine) lines.push(`- ${oneLine(item)}`);
  if (report.trustBoundary.aiOpinionOnly.length > 0) {
    lines.push('AI opinion only:');
    for (const item of report.trustBoundary.aiOpinionOnly) lines.push(`- ${oneLine(item)}`);
  }
  if (report.trustBoundary.notChecked.length > 0) {
    lines.push('Not checked:');
    for (const item of report.trustBoundary.notChecked) lines.push(`- ${oneLine(item)}`);
  }
  lines.push('');
  lines.push('Full reports:');
  lines.push(`- HTML (easiest to read): ${files.html}`);
  lines.push(`- Markdown: ${files.md}`);
  lines.push(`- JSON: ${files.json}`);
  return lines.join('\n');
}

async function callCheckProof(
  args: Record<string, unknown>,
  progressToken: string | number | undefined,
) {
  const claim = String(args.claim ?? '').trim();
  if (!claim) return textResult('Missing required argument: claim.', true);

  const proofPathArg = typeof args.proof_path === 'string' ? args.proof_path.trim() : '';
  const proofText = typeof args.proof_text === 'string' ? args.proof_text : '';
  if (!proofPathArg && !proofText) return textResult('Give either proof_path or proof_text.', true);

  // An argument we cannot use is never skipped: the check would be a weaker one than asked for
  for (const name of ['reference', 'theorem']) {
    const v = args[name];
    if (v !== undefined && v !== null && (typeof v !== 'string' || !v.trim())) {
      return textResult(`${name} is empty or not text. Leave it out if you have none.`, true);
    }
  }
  if (args.judges !== undefined && args.judges !== null && !Array.isArray(args.judges)) {
    return textResult('judges must be a list, for example ["claude","codex"].', true);
  }

  let tmpDir: string | undefined;
  let proofPath: string;
  if (proofPathArg) {
    proofPath = /^https?:\/\//i.test(proofPathArg) ? proofPathArg : path.resolve(proofPathArg);
    if (!/^https?:\/\//i.test(proofPath) && !fs.existsSync(proofPath)) {
      return textResult(`proof_path not found: ${proofPath}`, true);
    }
  } else {
    const fmt = typeof args.proof_format === 'string' ? args.proof_format : looksLikeLean(proofText) ? 'lean' : 'md';
    const ext = ['lean', 'md', 'tex', 'txt'].includes(fmt) ? fmt : 'md';
    tmpDir = fs.mkdtempSync(path.join(getSafeTmpDir(), 'mcp-input-'));
    proofPath = path.join(tmpDir, ext === 'lean' ? 'Proof.lean' : `proof.${ext}`);
    fs.writeFileSync(proofPath, proofText, 'utf8');
  }

  const agentArg = typeof args.agent === 'string' ? args.agent : 'auto';
  const agent = agentArg as AgentId | 'auto';
  const judges = Array.isArray(args.judges) ? (args.judges.map(String) as AgentId[]) : undefined;
  try {
    checkAgentChoice(agent, judges);
  } catch (err) {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    return textResult((err as Error).message, true);
  }
  const reference = typeof args.reference === 'string' && args.reference.trim() ? args.reference.trim() : undefined;
  const referencePath = reference && (reference.endsWith('.lean') || reference.includes('/')) ? path.resolve(reference) : reference;

  let step = 0;
  try {
    const report = await verifyProof({
      proofPath,
      claim,
      referencePath,
      theoremName: typeof args.theorem === 'string' && args.theorem.trim() ? args.theorem.trim() : undefined,
      agent,
      judges,
      onProgress: (stage, detail) => {
        process.stderr.write(`[${stage}] ${detail}\n`);
        if (progressToken !== undefined) {
          send({
            method: 'notifications/progress',
            params: { progressToken, progress: ++step, message: `[${stage}] ${detail}` },
          });
        }
      },
    });

    const reportDir =
      typeof args.report_dir === 'string' && args.report_dir.trim()
        ? path.resolve(args.report_dir)
        : path.join(os.homedir(), '.cache', 'proofcheck', 'reports');
    fs.mkdirSync(reportDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const prefix = path.join(reportDir, `proofcheck-${stamp}`);
    const files = { md: `${prefix}.md`, json: `${prefix}.json`, html: `${prefix}.html` };
    fs.writeFileSync(files.md, formatMarkdownReport(report), 'utf8');
    fs.writeFileSync(files.json, formatJsonReport(report), 'utf8');
    fs.writeFileSync(files.html, formatHtmlReport(report), 'utf8');

    return textResult(summarize(report, files), false, {
      verdict: report.verdict,
      explanation: report.verdictExplanation,
      reports: files,
    });
  } catch (err) {
    return textResult(`proofcheck failed: ${quoted(err instanceof Error ? err.message : String(err))}`, true);
  } finally {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function callStatus() {
  const agents = detectInstalledAgents();
  const tc = detectToolchain();
  const lines = [
    `proofcheck v${PROOFCHECK_VERSION}`,
    agents.length > 0
      ? `AI CLIs found: ${agents.map((a) => a.id).join(', ')}`
      : 'No AI CLI found (claude, codex, gemini, opencode). Lean proofs still get every machine check, but only an AI CLI or a reference statement can compare the theorem with the claim.',
    tc.leanPath ? `Lean 4: installed (${tc.leanPath})` : 'Lean 4: NOT installed. Run `proofcheck setup-lean` for instructions.',
    `Sandbox: ${sandboxStatus().detail}`,
  ];
  return textResult(lines.join('\n'), false, {
    agents: agents.map((a) => a.id),
    leanInstalled: Boolean(tc.leanPath),
    sandbox: sandboxStatus().kind,
  });
}

async function handle(msg: JsonRpcMessage): Promise<void> {
  const { id, method, params = {} } = msg;
  const isRequest = id !== undefined && id !== null;
  if (!method) return; // a response to something we never send; ignore

  try {
    switch (method) {
      case 'initialize':
        send({
          id,
          result: {
            protocolVersion:
              typeof params.protocolVersion === 'string' ? params.protocolVersion : PROTOCOL_VERSION,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'proofcheck', title: 'proofcheck', version: PROOFCHECK_VERSION },
            instructions:
              'Use check_proof to find out whether a math proof (Lean 4 or informal) really proves the claimed statement. ' +
              'It takes minutes and calls the user\'s own AI CLI. Report the verdict exactly as returned, and say which parts were machine-checked vs AI opinion.',
          },
        });
        return;
      case 'ping':
        if (isRequest) send({ id, result: {} });
        return;
      case 'tools/list':
        send({ id, result: { tools: TOOLS } });
        return;
      case 'tools/call': {
        const name = String(params.name ?? '');
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        const meta = (params._meta ?? {}) as Record<string, unknown>;
        const progressToken = meta.progressToken as string | number | undefined;
        let result;
        if (name === 'check_proof') result = await callCheckProof(args, progressToken);
        else if (name === 'proofcheck_status') result = callStatus();
        else {
          send({ id, error: { code: -32602, message: `Unknown tool: ${name}` } });
          return;
        }
        send({ id, result });
        return;
      }
      default:
        if (method.startsWith('notifications/')) return;
        if (isRequest) send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (isRequest) {
      send({ id, error: { code: -32603, message: err instanceof Error ? err.message : String(err) } });
    }
  }
}

export async function runMcpServer(): Promise<void> {
  // stdout is reserved for JSON-RPC: send any stray logging to stderr.
  console.log = (...a: unknown[]) => process.stderr.write(`${a.map(String).join(' ')}\n`);
  console.info = console.log;

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  const pending = new Set<Promise<void>>();
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg: JsonRpcMessage;
    try {
      msg = JSON.parse(trimmed) as JsonRpcMessage;
    } catch {
      send({ id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const p = handle(msg).finally(() => pending.delete(p));
    pending.add(p);
  });
  await new Promise<void>((resolve) => rl.on('close', resolve));
  await Promise.allSettled([...pending]);
}
