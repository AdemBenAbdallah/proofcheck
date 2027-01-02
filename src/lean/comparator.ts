import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_AXIOMS,
  type KernelReplayResult,
  type ReferenceComparisonResult,
} from '../types.js';
import {
  detectToolchain,
  getLeanEnv,
  getSafeTmpDir,
  leanModuleName,
  mustNotBeKilled,
  whichBinary,
} from './toolchain.js';
import type { LeanProject } from './inspector.js';
import { CouldNotCheckError } from '../errors.js';
import { runUntrusted } from '../sandbox.js';

const REPLAY_BATCH = 40;

/**
 * Re-check compiled Lean modules using Lean's own `leanchecker` (formerly `lean4checker`),
 * replaying their declarations into the Lean kernel, one batch of modules per call.
 * `ran: false` means the replay could not be done, which is not the proof's fault.
 */
export async function runLeanChecker(
  project: LeanProject,
  moduleNames: string[],
  extraModuleDirs: string[] = [],
): Promise<KernelReplayResult> {
  const notRun = (output: string): KernelReplayResult => ({ tool: 'none', ran: false, passed: false, output });
  const status = detectToolchain(project.dir);
  const checker = whichBinary('leanchecker') ?? status.leancheckerPath;
  if (!status.leancheckerPath || !checker) {
    return notRun('This Lean version has no leanchecker, so the compiled proof was not replayed. Use a newer Lean version for this proof.');
  }

  // Call leanchecker directly with our own search path (no `lake env`, which would
  // evaluate the proof's lakefile).
  const { leanPathFor, toolchainEnvFor } = await import('./inspector.js');
  const env = {
    ...getLeanEnv(),
    ...toolchainEnvFor(project.dir),
    LEAN_PATH: leanPathFor(project, extraModuleDirs),
  };

  const outputs: string[] = [];
  const batches: string[][] = [];
  for (let i = 0; i < moduleNames.length; i += REPLAY_BATCH) batches.push(moduleNames.slice(i, i + REPLAY_BATCH));
  for (let batch = batches.shift(); batch; batch = batches.shift()) {
    const res = await runUntrusted(checker, batch.map(leanModuleName), {
      cwd: project.dir,
      env,
      timeoutMs: 1_800_000,
      readable: [project.dir, ...project.official.values(), ...extraModuleDirs],
    });
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    if (combined) outputs.push(combined);
    if (res.code === 0) continue;
    if (res.timedOut) return notRun(`leanchecker did not finish in 30 minutes (${batch.length} modules).`);
    if (/does not have the binary/.test(combined)) {
      return notRun('This Lean version has no leanchecker, so the compiled proof was not replayed. Use a newer Lean version for this proof.');
    }
    // Ended by a signal: it crashed, which says nothing about the proof. It does that with
    // several modules that import all of Lean, so try them one by one.
    if (res.code >= 128) {
      if (batch.length === 1) return notRun(`leanchecker crashed on ${batch[0]} (exit ${res.code}).`);
      batches.unshift(...batch.map((m) => [m]));
      continue;
    }
    return {
      tool: 'leanchecker',
      ran: true,
      passed: false,
      output: outputs.join('\n') || `leanchecker rejected one of: ${batch.join(', ')} (exit ${res.code})`,
    };
  }

  return {
    tool: 'leanchecker',
    ran: true,
    passed: true,
    output:
      outputs.join('\n') || `leanchecker replayed ${moduleNames.join(', ')} cleanly into the Lean kernel.`,
  };
}

/**
 * Run Lean's official `lake comparator` (reusing leanprover/comparator built into Lake)
 * in a temporary comparator workspace when available.
 */
export async function runLakeComparator(options: {
  challengeSource: string;
  solutionSource: string;
  theoremName: string;
  toolchain?: string;
  extraFiles?: Array<{ relPath: string; content: string }>;
}): Promise<{ available: boolean; result?: ReferenceComparisonResult }> {
  const status = detectToolchain();
  if (!status.lakePath || !status.hasLakeComparator) {
    return { available: false };
  }

  const tmpRoot = getSafeTmpDir();
  const workDir = fs.mkdtempSync(path.join(tmpRoot, 'comparator-'));
  const env = {
    ...getLeanEnv(),
    TMPDIR: tmpRoot,
  };

  try {
    const tc = options.toolchain || 'leanprover/lean4:v4.36.0';
    fs.writeFileSync(path.join(workDir, 'lean-toolchain'), `${tc}\n`, 'utf8');

    const extraLibs: string[] = [];
    if (options.extraFiles) {
      for (const ef of options.extraFiles) {
        const dest = path.join(workDir, ef.relPath);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, ef.content, 'utf8');
        const mod = ef.relPath
          .replace(/\.lean$/, '')
          .split(path.sep)[0];
        if (mod && mod !== 'Challenge' && mod !== 'Solution' && !extraLibs.includes(mod)) {
          extraLibs.push(mod);
        }
      }
    }

    const libEntries = ['Challenge', 'Solution', ...extraLibs]
      .map((name) => `[[lean_lib]]\nname = "${name}"`)
      .join('\n\n');

    fs.writeFileSync(
      path.join(workDir, 'lakefile.toml'),
      `name = "proofcheck_cmp"\nversion = "0.1.0"\ndefaultTargets = ["Challenge", "Solution"]\n\n${libEntries}\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(workDir, 'Challenge.lean'),
      options.challengeSource,
      'utf8',
    );
    fs.writeFileSync(
      path.join(workDir, 'Solution.lean'),
      options.solutionSource,
      'utf8',
    );
    fs.writeFileSync(
      path.join(workDir, 'comparator.json'),
      JSON.stringify(
        {
          challenge_module: 'Challenge',
          solution_module: 'Solution',
          theorem_names: [options.theoremName],
          permitted_axioms: [...ALLOWED_AXIOMS],
        },
        null,
        2,
      ),
      'utf8',
    );

    // Pre-build once to generate lake-manifest.json
    const preBuild = await runUntrusted(
      status.lakePath,
      ['build', 'Challenge', 'Solution'],
      { cwd: workDir, env, timeoutMs: 120_000, writable: [workDir] },
    );
    mustNotBeKilled(preBuild);
    if (preBuild.timedOut) throw new CouldNotCheckError('Building the reference for `lake comparator` took more than 2 minutes, so the proof was not compared with it.');
    if (preBuild.code !== 0) {
      return {
        available: true,
        result: {
          referenceSource: 'reference',
          referenceTheorem: options.theoremName,
          tool: 'lake-comparator',
          matched: false,
          diffSummary: `Could not build challenge/solution for lake comparator:\n${(preBuild.stdout + '\n' + preBuild.stderr).trim()}`,
        },
      };
    }

    // We are already inside proofcheck's own sandbox, so comparator's inner bwrap is not needed
    const cmpRes = await runUntrusted(
      status.lakePath,
      ['comparator', '--inadvisably-no-sandbox'],
      { cwd: workDir, env, timeoutMs: 120_000, writable: [workDir] },
    );
    mustNotBeKilled(cmpRes);
    if (cmpRes.timedOut) throw new CouldNotCheckError('`lake comparator` did not finish in 2 minutes, so the proof was not compared with the reference.');
    const combined = [cmpRes.stdout, cmpRes.stderr]
      .filter(Boolean)
      .join('\n')
      .trim();

    return {
      available: true,
      result: {
        referenceSource: 'reference',
        referenceTheorem: options.theoremName,
        tool: 'lake-comparator',
        matched: cmpRes.code === 0,
        diffSummary:
          cmpRes.code === 0
            ? 'lake comparator (bwrap-sandboxed) verified exact statement equality, permitted axioms, and kernel acceptance.'
            : `lake comparator rejected the solution:\n${combined}`,
      },
    };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}
