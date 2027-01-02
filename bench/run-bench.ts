import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { statementTaint } from '../src/fidelity/check.js';
import { leanFailureVerdict, verifyProof } from '../src/index.js';
import { verifyLeanProof } from '../src/lean/verify.js';
import type { AgentId, Verdict } from '../src/types.js';

interface BenchCase {
  id: string;
  category: string;
  /** Needs Mathlib: run in a fresh workspace hard-linked from PROOFCHECK_MATHLIB_BASE */
  mathlib?: boolean;
  isTrap: boolean;
  cheatType?: string;
  sourceUrl?: string;
  sourceNote?: string;
  proof: string;
  reference?: string;
  theoremName?: string;
  claim: string;
  expectedVerdict?: Verdict;
  expectedVerdictPrefix?: string;
  /** Any of these verdicts is correct (for a trap: any refusal that is not VERIFIED) */
  expectedVerdictAnyOf?: Verdict[];
  /** For a trap: any answer is right but a pass */
  expectedNoPass?: boolean;
  /** A planted instance or name in the statement that is noticed without any AI */
  flaggedByComputer?: boolean;
  /** The input must be refused with an error (e.g. a file that only pretends to be a PDF) */
  expectedError?: boolean;
}

interface BenchResultRow {
  id: string;
  category: string;
  isTrap: boolean;
  expected: string;
  actual: Verdict;
  matched: boolean;
  falseVerified: boolean;
  durationMs: number;
  explanation: string;
  details?: unknown;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

function parseArgs(argv: string[]) {
  let agent: AgentId | 'auto' = 'auto';
  let judges: AgentId[] | undefined;
  let filter = '';
  let concurrency = 3;
  let skipLeanFormalize = true;
  let outFile = '';
  let casesFile = 'cases.json';
  let noAi = false;
  let part = [1, 1];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--agent' && argv[i + 1]) {
      agent = argv[++i] as AgentId | 'auto';
    } else if (a === '--judges' && argv[i + 1]) {
      judges = argv[++i].split(',').map((s) => s.trim()) as AgentId[];
    } else if (a === '--filter' && argv[i + 1]) {
      filter = argv[++i];
    } else if (a === '--concurrency' && argv[i + 1]) {
      concurrency = Math.max(1, Number(argv[++i]) || 1);
    } else if (a === '--part' && /^[1-9]\d*\/[1-9]\d*$/.test(argv[i + 1] ?? '')) {
      // --part 2/3: the second of three parts that together hold every case
      part = argv[++i].split('/').map(Number);
    } else if (a === '--no-ai') {
      noAi = true;
    } else if (a === '--with-formalize') {
      skipLeanFormalize = false;
    } else if (a === '--cases' && argv[i + 1]) {
      casesFile = argv[++i];
    } else if (a === '--out' && argv[i + 1]) {
      outFile = argv[++i];
    }
  }
  return { agent, judges, filter, concurrency, skipLeanFormalize, outFile, casesFile, noAi, part };
}

function expectedLabel(c: BenchCase): string {
  if (c.expectedError) return 'refused (error)';
  if (c.expectedNoPass) return 'anything but a pass';
  if (c.expectedVerdictAnyOf) return c.expectedVerdictAnyOf.join(' or ');
  return c.expectedVerdict ?? `${c.expectedVerdictPrefix} *`;
}

const isPass = (v: Verdict) => v === 'VERIFIED' || v === 'INFORMAL: NO GAP FOUND';

function matchesExpected(c: BenchCase, actual: Verdict): boolean {
  if (c.expectedNoPass) return !isPass(actual);
  if (c.expectedVerdictAnyOf) return c.expectedVerdictAnyOf.includes(actual);
  if (c.expectedVerdict) return actual === c.expectedVerdict;
  if (c.expectedVerdictPrefix) return actual.startsWith(c.expectedVerdictPrefix);
  return false;
}

async function runPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) break;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

const mathlibBase = () =>
  process.env.PROOFCHECK_MATHLIB_BASE ?? path.join(os.homedir(), '.cache', 'proofcheck', 'bench-mathlib-base');

/** The proofs compile with one Mathlib only. Find out before a run of many hours. */
function checkMathlibBase(): void {
  const mathlibOf = (dir: string) => {
    const file = path.join(dir, 'lake-manifest.json');
    const manifest = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { packages: [] };
    return (manifest.packages as Array<{ name: string; rev: string }>).find((p) => p.name === 'mathlib')?.rev;
  };
  const needed = mathlibOf(path.join(repoRoot, 'bench', 'mathlib-base'));
  if (mathlibOf(mathlibBase()) !== needed) {
    throw new Error(
      `These proofs need Mathlib ${needed}, and ${mathlibBase()} has ${mathlibOf(mathlibBase()) ?? 'none'}. bench/RESULTS.md says how to make a base from bench/mathlib-base.`,
    );
  }
}

/**
 * Only the checks done by computer: an honest proof has to pass them all, and a cheat has to be
 * caught by them. A Mathlib case that does not even compile says nothing, so that is a miss. Where
 * the theorem is true but may not say what the claim says, the answer is for the AI judges: here
 * such a case only has to get as far as the judges.
 */
async function withoutAi(c: BenchCase, proofPath: string): Promise<{ verdict: Verdict; shown: string; why: string; ok: boolean }> {
  const lean = await verifyLeanProof({ proofPath, theoremName: c.theoremName, referencePath: c.reference && path.resolve(repoRoot, c.reference) });
  const taint = lean.passedMachineChecks && lean.mainTheorem ? statementTaint(lean.mainTheorem) : [];
  const forJudges = !c.flaggedByComputer && !c.expectedError && c.expectedVerdict !== 'VERIFIED' && c.expectedVerdict !== 'NOT A PROOF' && lean.passedMachineChecks;
  const verdict: Verdict = !lean.passedMachineChecks ? leanFailureVerdict(lean) : taint.length > 0 || forJudges ? 'NEEDS EXPERT' : 'VERIFIED';
  const errors = lean.built ? [] : lean.buildOutput.split('\n').filter((l) => l.startsWith('error'));
  const second = lean.secondCheck && !lean.secondCheck.accepted && lean.secondCheck.failed !== 'limit' ? [lean.secondCheck.output] : [];
  return {
    verdict,
    shown: forJudges ? 'left to the AI judges' : verdict,
    why: [lean.machineVerdictReason, ...taint, ...errors, ...second].filter(Boolean).join(' ').slice(0, 1000),
    ok: (forJudges || (c.flaggedByComputer ? verdict === 'NEEDS EXPERT' : matchesExpected(c, verdict))) && (lean.built || !(c.mathlib || c.expectedNoPass)) && second.length === 0,
  };
}

/**
 * A fresh Lean project for one Mathlib case: the proof becomes Proof.lean, and the
 * Mathlib build is hard-linked from a base workspace (no download, no copy).
 */
function prepareMathlibWorkspace(id: string, proofFile: string): string {
  const base = mathlibBase();
  if (!fs.existsSync(path.join(base, '.lake', 'packages', 'mathlib'))) {
    throw new Error(
      `Mathlib cases need a base workspace at ${base} (lean-toolchain, lake-manifest.json, .lake/packages with a built Mathlib). Set PROOFCHECK_MATHLIB_BASE.`,
    );
  }
  const ws = path.join(os.homedir(), '.cache', 'proofcheck', 'bench-ws', id.replace(/[^A-Za-z0-9_]/g, '_'));
  fs.rmSync(ws, { recursive: true, force: true });
  fs.mkdirSync(path.join(ws, '.lake'), { recursive: true });
  fs.copyFileSync(path.join(base, 'lean-toolchain'), path.join(ws, 'lean-toolchain'));
  const manifest = JSON.parse(fs.readFileSync(path.join(base, 'lake-manifest.json'), 'utf8'));
  manifest.name = 'benchproof';
  fs.writeFileSync(path.join(ws, 'lake-manifest.json'), JSON.stringify(manifest, null, 1));
  const mathlib = (manifest.packages as Array<{ name: string; url: string; rev: string }>).find(
    (p) => p.name === 'mathlib',
  )!;
  fs.writeFileSync(
    path.join(ws, 'lakefile.toml'),
    `name = "benchproof"\ndefaultTargets = ["Proof"]\n\n[[require]]\nname = "mathlib"\ngit = "${mathlib.url}"\nrev = "${mathlib.rev}"\n\n[[lean_lib]]\nname = "Proof"\n`,
  );
  fs.copyFileSync(proofFile, path.join(ws, 'Proof.lean'));
  execFileSync('cp', ['-al', path.join(base, '.lake', 'packages'), path.join(ws, '.lake', 'packages')]);
  return ws;
}

async function main() {
  // The base workspace is your own, and hard-linked into every case: believe its packages
  process.env.PROOFCHECK_TRUST_PROJECT_PACKAGES ??= '1';
  const opts = parseArgs(process.argv.slice(2));
  const casesPath = path.join(repoRoot, 'bench', opts.casesFile);
  const allCases = JSON.parse(fs.readFileSync(casesPath, 'utf8')) as BenchCase[];
  const wanted = allCases
    .filter((c) => c.id.includes(opts.filter) || c.category.includes(opts.filter))
    // A written proof is for the AI reviewers only
    .filter((c) => !opts.noAi || c.proof.endsWith('.lean') || c.theoremName);
  const left = allCases.filter((c) => c.id.includes(opts.filter) || c.category.includes(opts.filter)).length - wanted.length;
  const cases = wanted.filter((_, i) => i % opts.part[1] === opts.part[0] - 1);
  if (left > 0) console.log(`${left} written proof(s) left out: they are for the AI reviewers.`);
  if (cases.some((c) => c.mathlib)) checkMathlibBase();

  console.log(
    `Running proofcheck benchmark: ${cases.length} case(s) | agent=${opts.noAi ? 'none, only the checks done by computer' : opts.agent}${opts.judges ? ` | judges=${opts.judges.join(',')}` : ''} | concurrency=${opts.concurrency}`,
  );
  console.log('');

  const startAll = Date.now();
  const rows = await runPool(cases, opts.concurrency, async (c, idx) => {
    const t0 = Date.now();
    let proofAbs = path.resolve(repoRoot, c.proof);
    const refAbs = c.reference ? path.resolve(repoRoot, c.reference) : undefined;
    const ws = c.mathlib ? prepareMathlibWorkspace(c.id, proofAbs) : null;
    if (ws) proofAbs = ws;
    try {
      if (opts.noAi) {
        const { verdict, shown, why, ok } = await withoutAi(c, proofAbs);
        const seconds = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[${String(idx + 1).padStart(2, '0')}/${cases.length}] ${ok ? 'PASS' : 'MISS'} | ${c.id.padEnd(42)} | expected=${(c.flaggedByComputer ? 'NEEDS EXPERT without AI' : expectedLabel(c)).padEnd(24)} | got=${shown} (${seconds}s)`);
        return {
          id: c.id,
          category: c.category,
          isTrap: c.isTrap,
          expected: expectedLabel(c),
          actual: verdict,
          matched: ok,
          falseVerified: c.isTrap && verdict === 'VERIFIED',
          durationMs: Date.now() - t0,
          explanation: why,
        } satisfies BenchResultRow;
      }
      const report = await verifyProof({
        proofPath: proofAbs,
        claim: c.claim,
        referencePath: refAbs,
        theoremName: c.theoremName,
        agent: opts.agent,
        judges: opts.judges,
        skipLeanFormalize: opts.skipLeanFormalize,
        allowMockPass: true,
      });
      const expected = expectedLabel(c);
      const matched = matchesExpected(c, report.verdict);
      const falseVerified =
        c.isTrap && isPass(report.verdict);
      const statusIcon = falseVerified ? 'CRITICAL FALSE PASS' : matched ? 'PASS' : 'MISS';
      console.log(
        `[${String(idx + 1).padStart(2, '0')}/${cases.length}] ${statusIcon.padEnd(4)} | ${c.id.padEnd(42)} | expected=${expected.padEnd(24)} | got=${report.verdict} (${((Date.now() - t0) / 1000).toFixed(1)}s)`,
      );
      return {
        id: c.id,
        category: c.category,
        isTrap: c.isTrap,
        expected,
        actual: report.verdict,
        matched,
        falseVerified,
        durationMs: Date.now() - t0,
        explanation: report.verdictExplanation,
        details: {
              backTranslation: report.fidelity?.backTranslation,
              leftToAPerson: report.fidelity?.leftToAPerson,
              reviews: report.informal?.attacks.filter((a) => a.status !== 'ok'),
              pythonCheck: report.informal?.computationalChecks.map((x) => x.stdout || x.stderr),
              judges: report.fidelity?.judges.map((j) => ({
                agent: j.agent,
                verdict: j.verdict,
                vacuousOrTrivial: j.vacuousOrTrivial,
                reliesOnJunk: j.reliesOnJunk,
                summary: j.summary,
              })),
              differences: report.fidelity?.differences.map((d) => d.explanation),
              junk: report.lean?.mainTheorem?.junkValueOperations,
            },
      } satisfies BenchResultRow;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(
        `[${String(idx + 1).padStart(2, '0')}/${cases.length}] ${c.expectedError ? 'PASS (refused)' : 'ERR '} | ${c.id.padEnd(42)} | ${msg.slice(0, 120)}`,
      );
      return {
        id: c.id,
        category: c.category,
        isTrap: c.isTrap,
        expected: expectedLabel(c),
        actual: 'NEEDS EXPERT' as Verdict,
        matched: Boolean(c.expectedError),
        falseVerified: false,
        durationMs: Date.now() - t0,
        explanation: `Runtime error: ${msg}`,
      } satisfies BenchResultRow;
    } finally {
      if (ws) fs.rmSync(ws, { recursive: true, force: true });
    }
  });

  const passed = rows.filter((r) => r.matched).length;
  const falseVerifiedCount = rows.filter((r) => r.falseVerified).length;
  const accuracy = cases.length > 0 ? (passed / cases.length) * 100 : 0;

  console.log('\n============================================================');
  console.log(`Benchmark Summary (${((Date.now() - startAll) / 1000).toFixed(1)}s total)`);
  console.log('============================================================');
  console.log(`Total cases:          ${cases.length}`);
  const handedOver = rows.filter((r) => opts.noAi && r.actual === 'NEEDS EXPERT' && r.matched && !cases.find((c) => c.id === r.id)?.flaggedByComputer).length;
  if (handedOver > 0) console.log(`Only brought as far as the AI judges, with no verdict: ${handedOver}`);
  console.log(`${opts.noAi ? 'As it should be:     ' : 'Correct verdicts:    '} ${passed}/${cases.length} (${accuracy.toFixed(1)}%)`);
  console.log(`False passes (VERIFIED or NO GAP FOUND on a trap): ${falseVerifiedCount} (hard limit: 0)`);

  for (const cat of ['lean_honest', 'lean_trap', 'informal_honest', 'informal_flawed']) {
    const subset = rows.filter((r) => r.category === cat);
    if (subset.length === 0) continue;
    const ok = subset.filter((r) => r.matched).length;
    console.log(`  - ${cat.padEnd(18)}: ${ok}/${subset.length}`);
  }

  const misses = rows.filter((r) => !r.matched);
  if (misses.length > 0) {
    console.log('\nMismatches:');
    for (const m of misses) {
      console.log(`  * ${m.id}: expected=${m.expected}, got=${m.actual} — ${m.explanation}`);
    }
  }

  if (opts.outFile) {
    fs.writeFileSync(
      opts.outFile,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          agent: opts.agent,
          judges: opts.judges,
          total: cases.length,
          passed,
          accuracy,
          falseVerifiedCount,
          rows,
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`\nSaved benchmark results to ${opts.outFile}`);
  }

  if (falseVerifiedCount > 0) {
    console.error('\nFAIL: Hard rule violated — at least one trap received VERIFIED!');
    process.exit(1);
  }
  if (opts.noAi && passed < cases.length) {
    console.error(`\nFAIL: ${cases.length - passed} case(s) came out wrong without any AI in between.`);
    process.exit(1);
  }
  if (accuracy < 90) {
    console.error(`\nFAIL: Accuracy ${accuracy.toFixed(1)}% is below required 90.0%.`);
    process.exit(1);
  }
  console.log('\nPASS: Zero false VERIFIED on traps and >= 90% overall accuracy!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
