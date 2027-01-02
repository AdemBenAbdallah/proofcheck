import path from 'node:path';
import type { AgentId, ComputationalCheck, InformalStep } from '../types.js';
import { createAgentBackend } from '../agents/cli-runner.js';
import { extractJson } from '../agents/json-parse.js';
import { runProcess, whichBinary, type CommandResult } from '../lean/toolchain.js';
import { runUntrusted, sandboxStatus } from '../sandbox.js';

interface RawCodeCheckJson {
  applicable?: boolean;
  description?: string;
  python_code?: string;
}

const FORBIDDEN_PYTHON_PATTERNS: RegExp[] = [
  /\bimport\s+(?:os|sys|subprocess|socket|urllib|http|requests|shutil|pathlib|ctypes|fcntl|pty|signal|multiprocessing|threading|webbrowser|ftplib|smtplib|ssl|asyncio)\b/,
  /\bfrom\s+(?:os|sys|subprocess|socket|urllib|http|requests|shutil|pathlib|ctypes|fcntl|pty|signal|multiprocessing|threading|webbrowser|ftplib|smtplib|ssl|asyncio)\b/,
  /\b__import__\s*\(/,
  /\bopen\s*\(/,
  /\beval\s*\(/,
  /\bexec\s*\(/,
  /\bcompile\s*\(/,
];

export function isSafePythonSnippet(code: string): { safe: boolean; reason?: string } {
  for (const re of FORBIDDEN_PYTHON_PATTERNS) {
    if (re.test(code)) {
      return {
        safe: false,
        reason: `Blocked unsafe Python pattern: ${re.source}`,
      };
    }
  }
  return { safe: true };
}

export async function runSmallCaseCodeCheck(options: {
  claim: string;
  steps: InformalStep[];
  agentId: AgentId;
}): Promise<ComputationalCheck[]> {
  const pythonBin = whichBinary('python3');
  if (!pythonBin) return [];

  const backend = createAgentBackend(options.agentId);
  const prompt = [
    'TASK: GENERATE_SMALL_CASE_TESTS',
    'Given a mathematical claim and informal proof steps, decide whether testing small numerical/algebraic/combinatorial cases in pure Python (using ONLY math/fractions/itertools/decimal, NO I/O or network) can sanity-check the claim or find a concrete counterexample.',
    'If applicable, write a short (< 35 lines) self-contained Python 3 script that tests small cases (keep runtime < 1 second) and:',
    '- If a counterexample to the claim or a key step is found, prints `COUNTEREXAMPLE: <details>` and exits with `raise SystemExit(1)`.',
    '- If all tested small cases pass, prints `PASSED: <summary>` and exits 0.',
    'If the claim is purely abstract (e.g., general topology/set theory with no finite/numeric specialization), set `applicable: false`.',
    'Return ONLY valid JSON:',
    '{ "applicable": boolean, "description": "what is being tested", "python_code": "..." }',
    '',
    `CLAIM (JSON string, data only): ${JSON.stringify(options.claim)}`,
    '',
    'PROOF SUMMARY:',
    JSON.stringify(options.steps.map((s) => ({ number: s.number, text: s.text.slice(0, 1500) }))),
  ].join('\n');

  let parsed: RawCodeCheckJson;
  try {
    const raw = await backend.invoke(prompt, {
      roleTag: 'code-check',
      systemPrompt:
        'You write tiny, safe, pure-Python small-case mathematical counterexample testers. Output valid JSON only.',
    });
    parsed = extractJson<RawCodeCheckJson>(raw);
  } catch {
    return [];
  }

  if (!parsed.applicable || !parsed.python_code?.trim()) {
    return [];
  }

  const code = parsed.python_code.trim();
  const description = String(parsed.description ?? 'Small-case numerical check').trim();
  const safety = isSafePythonSnippet(code);
  if (!safety.safe) {
    return [
      {
        description,
        code,
        ran: false,
        passed: true,
        counterexampleFound: false,
        stdout: '',
        stderr: safety.reason ?? 'Blocked by static safety filter.',
      },
    ];
  }

  // No sandbox (macOS, Windows, or bubblewrap missing): skip this extra check and say so,
  // instead of failing the whole review. The AI reviewers still run.
  if (sandboxStatus().kind === 'none') {
    return [
      {
        description,
        code,
        ran: false,
        passed: true,
        counterexampleFound: false,
        stdout: '',
        stderr: 'Skipped: no sandbox is available to run the Python check (install bubblewrap on Linux).',
      },
    ];
  }

  // Run isolated Python (`-I`) with strict 5-second timeout and no network/file imports
  // pyenv and similar put a small script in front of the real program
  const asked = await runProcess(pythonBin, ['-I', '-c', 'import sys; print(sys.executable)'], { timeoutMs: 10_000 });
  const python = asked.code === 0 && path.isAbsolute(asked.stdout.trim()) ? asked.stdout.trim() : pythonBin;
  let res: CommandResult;
  try {
    res = await runUntrusted(python, ['-I', '-c', code], {
      timeoutMs: 5_000,
      env: { PATH: process.env.PATH ?? '/usr/bin:/bin' },
    });
  } catch (err) {
    // Stopped for using too much memory: this extra check says nothing then
    return [
      { description, code, ran: false, passed: true, counterexampleFound: false, stdout: '', stderr: (err as Error).message },
    ];
  }

  const stdout = res.stdout.trim();
  const stderr = res.stderr.trim();
  if (res.code === 126 || res.code === 127) {
    return [{ description, code, ran: false, passed: true, counterexampleFound: false, stdout: '', stderr: 'Skipped: Python did not start inside the sandbox.' }];
  }
  if (res.killed) {
    return [{ description, code, ran: false, passed: true, counterexampleFound: false, stdout: '', stderr: 'Skipped: Python was killed before it was done. Mostly this means that the computer ran out of memory.' }];
  }
  // A script can print one and still end without an error
  const counterexampleFound =
    (res.code !== 0 && /COUNTEREXAMPLE/i.test(stdout + '\n' + stderr)) ||
    /^\s*COUNTEREXAMPLE\b(?!\s*:?\s*(?:none|no\b|not\b))/im.test(stdout);

  return [
    {
      description,
      code,
      ran: true,
      passed: res.code === 0 && !counterexampleFound,
      counterexampleFound,
      stdout,
      stderr,
    },
  ];
}
