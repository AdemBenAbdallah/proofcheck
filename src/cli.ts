#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { detectInstalledAgents } from './agents/detect.js';
import { PROOFCHECK_VERSION, verifyProof } from './index.js';
import { detectToolchain, formatGuidedLeanSetup } from './lean/toolchain.js';
import { formatHtmlReport } from './report/html.js';
import { formatJsonReport } from './report/json.js';
import { oneLine, quoted } from './report/clean.js';
import { formatMarkdownReport } from './report/markdown.js';
import type { AgentId } from './types.js';
import { sandboxStatus, setSandboxDisabled } from './sandbox.js';

function printHelp(): void {
  console.log(`proofcheck v${PROOFCHECK_VERSION} — Does this proof actually prove what it claims?

USAGE:
  proofcheck <proof> --claim "<text>" [options]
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
  --agent <name>           auto | claude | codex | gemini | opencode (default: auto)
  --judges <a,b>           Two independent judge CLIs (default: 2 different installed CLIs,
                           or the same one twice: claude,claude)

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
  --no-sandbox             Run the proof's code WITHOUT the bubblewrap sandbox.
                           Only for proofs you trust: building a Lean file runs its code.
  --help, -h               Show this help
  --version, -v            Show version
`);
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
    console.log(`\nSandbox: ${sandboxStatus().detail}`);
    return;
  }

  if (cmd === 'agents') {
    const detected = detectInstalledAgents();
    if (detected.length === 0) {
      console.log('No supported AI CLI detected on PATH (checked: claude, codex, gemini, opencode).');
      console.log('Lean proofs still get every machine check, but only an AI CLI or --ref can compare the theorem with your claim.');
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

  const usageError = (message: string): never => {
    console.error(`Error: ${message} Run \`proofcheck --help\` for usage.`);
    process.exit(2);
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    // A misspelled option must not be skipped: without `--ref`, the check is a weaker one
    const value = (): string => {
      const v = argv[i + 1];
      if (v === undefined || v.trim() === '') return usageError(`${a} needs a value${v === undefined ? '' : ', and this one is empty'}.`);
      i++;
      return v;
    };
    if (a === '--claim') claim = value();
    else if (a === '--ref') referencePath = value();
    else if (a === '--theorem') theoremName = value();
    else if (a === '--agent') agent = value() as AgentId | 'auto';
    else if (a === '--judges') judges = value().split(',').map((s) => s.trim()) as AgentId[];
    else if (a === '--out') outPrefix = value();
    else if (a === '--no-write') writeFiles = false;
    else if (a === '--json') printJson = true;
    else if (a === '--markdown') printMarkdown = true;
    else if (a === '--no-fetch') allowUrlFetch = false;
    else if (a === '--no-code-check') skipCodeCheck = true;
    else if (a === '--no-sandbox') setSandboxDisabled(true);
    else if (a === '--no-formalize') skipLeanFormalize = true;
    else if (a.startsWith('-')) usageError(`unknown option ${a}.`);
    else if (proofPath) usageError(`unexpected argument "${a}". Put a claim with spaces in quotes.`);
    else proofPath = a;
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
        process.stderr.write(`[${stage}] ${oneLine(detail)}\n`);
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
    console.log(oneLine(report.verdictExplanation));
    console.log('');
    if (report.lean?.mainTheorem) {
      const t = report.lean.mainTheorem;
      const others = report.lean.allTheorems.filter((o) => o.writtenInSource && o.name !== t.name).length;
      console.log(`Theorem checked: ${oneLine(t.name)}${t.file ? ` (${oneLine(path.relative('.', t.file))}${t.line ? `:${t.line}` : ''})` : ''}`);
      console.log(`  ${(t.readableType ?? t.prettyType).replace(/\s+/g, ' ')}`);
      if (others > 0) console.log(`  ${others} other theorem(s) in the proof. Pick one with --theorem <name>.`);
      console.log('');
    }
    console.log('Checked by machine:');
    for (const item of report.trustBoundary.checkedByMachine) {
      console.log(`  [MACHINE] ${oneLine(item)}`);
    }
    if (report.trustBoundary.aiOpinionOnly.length > 0) {
      console.log('AI opinion only:');
      for (const item of report.trustBoundary.aiOpinionOnly) {
        console.log(`  [AI]      ${oneLine(item)}`);
      }
    }
    if (report.trustBoundary.notChecked.length > 0) {
      console.log('Not checked:');
      for (const item of report.trustBoundary.notChecked) console.log(`  ${oneLine(item)}`);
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
  console.error(`proofcheck error: ${quoted(err instanceof Error ? err.message : String(err))}`);
  process.exit(1);
});
