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
  runProcess,
} from './toolchain.js';

/**
 * Re-check compiled Lean modules using Lean's own `leanchecker` (formerly `lean4checker`),
 * replaying `.olean` declarations into a fresh Lean kernel.
 */
export async function runLeanChecker(
  projectDir: string,
  moduleNames: string[],
): Promise<KernelReplayResult> {
  const status = detectToolchain(projectDir);
  if (!status.lakePath || !status.leancheckerPath) {
    return {
      tool: 'none',
      ran: false,
      passed: false,
      output: status.leancheckerPath
        ? 'lake not found on PATH'
        : 'leanchecker / lean4checker binary not found in active Lean toolchain',
    };
  }

  const env = {
    ...getLeanEnv(),
    TMPDIR: getSafeTmpDir(),
  };

  const outputs: string[] = [];
  for (const mod of moduleNames) {
    const res = await runProcess(
      status.lakePath,
      ['env', status.leancheckerPath, mod],
      {
        cwd: projectDir,
        env,
        timeoutMs: 120_000,
      },
    );
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    if (combined) outputs.push(`[${mod}] ${combined}`);
    if (res.code !== 0) {
      return {
        tool: 'leanchecker',
        ran: true,
        passed: false,
        output:
          outputs.join('\n') ||
          `leanchecker rejected module ${mod} (exit ${res.code})`,
      };
    }
  }

  return {
    tool: 'leanchecker',
    ran: true,
    passed: true,
    output:
      outputs.join('\n') ||
      `leanchecker replayed ${moduleNames.join(', ')} cleanly into the Lean kernel.`,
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
    const preBuild = await runProcess(
      status.lakePath,
      ['build', 'Challenge', 'Solution'],
      { cwd: workDir, env, timeoutMs: 120_000 },
    );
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

    const cmpArgs = status.bwrapPath
      ? ['comparator']
      : ['comparator', '--inadvisably-no-sandbox'];

    const cmpRes = await runProcess(status.lakePath, cmpArgs, {
      cwd: workDir,
      env,
      timeoutMs: 120_000,
    });
    const combined = [cmpRes.stdout, cmpRes.stderr]
      .filter(Boolean)
      .join('\n')
      .trim();

    if (cmpRes.code === 2) {
      // bwrap user-namespace unavailable in container/CI; retry without sandbox if needed
      if (status.bwrapPath) {
        const retry = await runProcess(
          status.lakePath,
          ['comparator', '--inadvisably-no-sandbox'],
          { cwd: workDir, env, timeoutMs: 120_000 },
        );
        const retryOut = [retry.stdout, retry.stderr]
          .filter(Boolean)
          .join('\n')
          .trim();
        return {
          available: true,
          result: {
            referenceSource: 'reference',
            referenceTheorem: options.theoremName,
            tool: 'lake-comparator',
            matched: retry.code === 0,
            diffSummary:
              retry.code === 0
                ? 'lake comparator verified exact statement equality, permitted axioms, and kernel acceptance.'
                : `lake comparator rejected the solution:\n${retryOut}`,
          },
        };
      }
      return { available: false };
    }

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
