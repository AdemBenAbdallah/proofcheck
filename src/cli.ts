#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { detectInstalledAgents } from './agents/detect.js';
import { PROOFCHECK_VERSION, verifyProof } from './index.js';
import { detectToolchain, formatGuidedLeanSetup } from './lean/toolchain.js';
import { formatHtmlReport } from './report/html.js';
import { formatJsonReport } from './report/json.js';
import { formatMarkdownReport } from './report/markdown.js';
import type { AgentId } from './types.js';
import { startUiServer } from './ui/server.js';

function printHelp(): void {
  console.log(`proofcheck v${PROOFCHECK_VERSION} — Does this proof actually prove what it claims?

USAGE:
  proofcheck <proof> --claim "<text>" [options]
  proofcheck ui [--port 4173] [--no-open]
  proofcheck mcp           Run as an MCP server over stdio (for T3 Code, Claude Code, Codex...)
  proofcheck setup-lean
  proofcheck agents

INPUTS:
  <proof>                  Path to a .lean file, a Lean 4 Lake project directory,
                           a .tex/.md/.txt/.pdf write-up, or a public http(s) URL.
  --claim <text>           Plain English or LaTeX claim being proved.
  --ref <path-or-thm>      Optional reference formal statement (.lean file,
                           Mathlib constant, or formal-conjectures file).
  --theorem <name>         Specific Lean theorem name to audit (default: main/last).

AGENT OPTIONS (uses your local AI CLI subscription — zero API keys):
  --agent <name>           auto | claude | codex | gemini | opencode | mock (default: auto)
  --judges <a,b>           Two independent judge CLIs (default: 2 different installed CLIs)

OUTPUT OPTIONS:
  --out <prefix>           Write <prefix>.md, <prefix>.json, <prefix>.html
                           (default: ./proofcheck-report.{md,json,html})
  --no-write               Do not write report files to disk
  --json                   Print JSON report to stdout
  --markdown               Print Markdown report to stdout

OTHER OPTIONS:
  --no-fetch               Disallow downloading http(s):// proof URLs
  --no-code-check          Skip Python small-case counterexample testing (informal)
  --no-formalize           Skip weakest-step Lean 4 formalization attempt (informal)
  --help, -h               Show this help
  --version, -v            Show version
`);
}

function tryOpenBrowser(url: string): void {
  const opener =
    process.platform === 'darwin'
      ? 'open'
      : process.platform === 'win32'
        ? 'cmd'
        : 'xdg-open';
  const args =
    process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    const child = spawn(opener, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {
    // non-fatal
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    return;
  }
  if (argv.includes('--version') || argv.includes('-v')) {
    console.log(PROOFCHECK_VERSION);
    return;
  }

  const cmd = argv[0];

  if (cmd === 'setup-lean') {
    const status = detectToolchain();
    console.log(formatGuidedLeanSetup(status));
    return;
  }

  if (cmd === 'agents') {
    const detected = detectInstalledAgents();
    if (detected.length === 0) {
      console.log('No supported AI CLI detected on PATH (checked: claude, codex, gemini, opencode).');
      console.log('Tip: you can still run Lean machine checks and offline tests with `--agent mock`.');
    } else {
      console.log('Detected local AI CLIs:');
      for (const a of detected) {
        console.log(`  ✓ ${a.id.padEnd(10)} ${a.displayName} (${a.binaryPath})`);
      }
    }
    return;
  }

  if (cmd === 'mcp') {
    const { runMcpServer } = await import('./mcp/server.js');
    await runMcpServer();
    return;
  }

  if (cmd === 'ui') {
    let port = 4173;
    let shouldOpen = true;
    for (let i = 1; i < argv.length; i++) {
      if (argv[i] === '--port' && argv[i + 1]) port = Number(argv[++i]) || 4173;
      if (argv[i] === '--no-open') shouldOpen = false;
    }
    const handle = await startUiServer(port);
    console.log(`proofcheck UI running locally at ${handle.url}`);
    console.log('Bound strictly to 127.0.0.1. Press Ctrl+C to stop.');
    if (shouldOpen) tryOpenBrowser(handle.url);
    await new Promise(() => {
      // keep running until interrupted
    });
    return;
  }

  // Standard verification command: proofcheck <proof> --claim "..."
  let proofPath = '';
  let claim = '';
  let referencePath: string | undefined;
  let theoremName: string | undefined;
  let agent: AgentId | 'auto' = 'auto';
  let judges: AgentId[] | undefined;
  let outPrefix = 'proofcheck-report';
  let writeFiles = true;
  let printJson = false;
  let printMarkdown = false;
  let allowUrlFetch = true;
  let skipCodeCheck = false;
  let skipLeanFormalize = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--claim' && argv[i + 1] !== undefined) {
      claim = argv[++i];
    } else if (a === '--ref' && argv[i + 1] !== undefined) {
      referencePath = argv[++i];
    } else if (a === '--theorem' && argv[i + 1] !== undefined) {
      theoremName = argv[++i];
    } else if (a === '--agent' && argv[i + 1] !== undefined) {
      agent = argv[++i] as AgentId | 'auto';
    } else if (a === '--judges' && argv[i + 1] !== undefined) {
      judges = argv[++i].split(',').map((s) => s.trim()) as AgentId[];
    } else if (a === '--out' && argv[i + 1] !== undefined) {
      outPrefix = argv[++i];
    } else if (a === '--no-write') {
      writeFiles = false;
    } else if (a === '--json') {
      printJson = true;
    } else if (a === '--markdown') {
      printMarkdown = true;
    } else if (a === '--no-fetch') {
      allowUrlFetch = false;
    } else if (a === '--no-code-check') {
      skipCodeCheck = true;
    } else if (a === '--no-formalize') {
      skipLeanFormalize = true;
    } else if (!a.startsWith('-') && !proofPath) {
      proofPath = a;
    }
  }

  if (!proofPath) {
    console.error('Error: missing <proof> path. Run `proofcheck --help` for usage.');
    process.exit(2);
  }
  if (!claim && !referencePath) {
    console.error('Error: provide `--claim "<statement>"` (or `--ref <reference.lean>`).');
    process.exit(2);
  }

  const report = await verifyProof({
    proofPath,
    claim,
    referencePath,
    theoremName,
    agent,
    judges,
    allowUrlFetch,
    skipCodeCheck,
    skipLeanFormalize,
    onProgress: (stage, detail) => {
      if (!printJson && !printMarkdown) {
        process.stderr.write(`[${stage}] ${detail}\n`);
      }
    },
  });

  const md = formatMarkdownReport(report);
  const json = formatJsonReport(report);
  const html = formatHtmlReport(report);

  if (writeFiles) {
    const resolvedPrefix = path.resolve(outPrefix);
    fs.mkdirSync(path.dirname(resolvedPrefix), { recursive: true });
    fs.writeFileSync(`${resolvedPrefix}.md`, md, 'utf8');
    fs.writeFileSync(`${resolvedPrefix}.json`, json, 'utf8');
    fs.writeFileSync(`${resolvedPrefix}.html`, html, 'utf8');
  }

  if (printJson) {
    process.stdout.write(json);
  } else if (printMarkdown) {
    process.stdout.write(md);
  } else {
    console.log('');
    console.log('============================================================');
    console.log(`VERDICT: ${report.verdict}`);
    console.log('============================================================');
    console.log(report.verdictExplanation);
    console.log('');
    console.log('Checked by machine:');
    for (const item of report.trustBoundary.checkedByMachine) {
      console.log(`  [MACHINE] ${item}`);
    }
    if (report.trustBoundary.aiOpinionOnly.length > 0) {
      console.log('AI opinion only:');
      for (const item of report.trustBoundary.aiOpinionOnly) {
        console.log(`  [AI]      ${item}`);
      }
    }
    if (writeFiles) {
      console.log('');
      console.log(`Reports written:`);
      console.log(`  Markdown: ${outPrefix}.md`);
      console.log(`  JSON:     ${outPrefix}.json`);
      console.log(`  HTML:     ${outPrefix}.html`);
    }
  }
}

main().catch((err) => {
  console.error(`proofcheck error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
