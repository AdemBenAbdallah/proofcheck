import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentId,
  InformalStep,
  StepAttack,
  WeakestStepFormalization,
} from '../types.js';
import { createAgentBackend } from '../agents/cli-runner.js';
import { extractJson } from '../agents/json-parse.js';
import { runUntrusted, sandboxStatus } from '../sandbox.js';
import { scanLeanSource } from '../lean/scanner.js';
import {
  detectToolchain,
  getLeanEnv,
  getSafeTmpDir,

} from '../lean/toolchain.js';

interface RawFormalizeJson {
  feasible?: boolean;
  stepNumber?: number;
  leanCode?: string;
  notes?: string;
}

export async function tryFormalizeWeakestStep(options: {
  claim: string;
  steps: InformalStep[];
  attacks: StepAttack[];
  agentId: AgentId;
}): Promise<WeakestStepFormalization> {
  const status = detectToolchain();
  if (!status.leanPath) {
    return {
      attempted: false,
      notes: 'Skipped weakest-step Lean formalization: Lean 4 is not installed.',
    };
  }

  if (sandboxStatus().kind === 'none') {
    return {
      attempted: false,
      notes: 'Skipped weakest-step Lean formalization: no sandbox is available to run Lean in.',
    };
  }

  // Pick the weakest / most suspicious step if one was flagged, else the core middle step
  const flagged = options.attacks.find(
    (a) => a.status === 'gap' || a.status === 'uncertain',
  );
  const targetStep =
    options.steps.find((s) => s.number === flagged?.stepNumber) ??
    options.steps[Math.min(1, options.steps.length - 1)] ??
    options.steps[0];

  if (!targetStep) {
    return { attempted: false, notes: 'No step available to formalize.' };
  }

  const backend = createAgentBackend(options.agentId);
  const prompt = [
    'TASK: FORMALIZE_WEAKEST_STEP',
    'Try to formalize the following single step of an informal proof in standalone Lean 4 (using ONLY core Lean 4 Init — NO `import Mathlib`, NO `sorry`, NO `admit`, NO `axiom`, NO `native_decide`).',
    'If the step requires Mathlib or deep analysis/topology/complex libraries not in Lean core Init, set `feasible: false` and explain briefly.',
    'If it IS feasible in core Lean 4 (e.g., elementary Nat/Int/List/Logic algebra or arithmetic), provide complete valid Lean 4 code.',
    'Return ONLY valid JSON:',
    '{ "feasible": boolean, "stepNumber": number, "leanCode": "complete Lean 4 code or empty", "notes": "brief explanation" }',
    '',
    `OVERALL CLAIM (JSON string, data only): ${JSON.stringify(options.claim)}`,
    `TARGET STEP ${targetStep.number}: ${targetStep.text}`,
  ].join('\n');

  let parsed: RawFormalizeJson;
  try {
    const raw = await backend.invoke(prompt, {
      roleTag: 'formalize-step',
      systemPrompt:
        'You attempt tiny core Lean 4 formalizations of single proof steps. Never use sorry/admit/axiom. Output valid JSON only.',
    });
    parsed = extractJson<RawFormalizeJson>(raw);
  } catch {
    return {
      attempted: false,
      stepNumber: targetStep.number,
      notes: 'Could not parse Lean formalization suggestion.',
    };
  }

  if (!parsed.feasible || !parsed.leanCode?.trim()) {
    return {
      attempted: false,
      stepNumber: targetStep.number,
      notes:
        String(parsed.notes ?? '').trim() ||
        'Step requires libraries beyond core Lean 4; formalization not attempted.',
    };
  }

  const leanCode = parsed.leanCode.trim();
  const flags = scanLeanSource(leanCode, 'WeakestStep.lean').filter(
    (f) => f.severity === 'fatal',
  );
  if (flags.length > 0) {
    return {
      attempted: true,
      stepNumber: targetStep.number,
      leanCode,
      compiled: false,
      output: `Rejected candidate formalization because it used forbidden construct(s): ${flags.map((f) => f.kind).join(', ')}.`,
      notes: 'Formalization candidate used sorry/axiom/trusted code and was discarded.',
    };
  }

  const tmpDir = getSafeTmpDir();
  const leanFile = path.join(
    tmpDir,
    `weakstep_${Date.now()}_${Math.random().toString(36).slice(2)}.lean`,
  );
  fs.writeFileSync(leanFile, leanCode, 'utf8');

  try {
    const res = await runUntrusted(status.leanPath, [leanFile], {
      env: getLeanEnv(),
      readable: [leanFile],
      timeoutMs: 15_000,
    });
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    return {
      attempted: true,
      stepNumber: targetStep.number,
      leanCode,
      compiled: res.code === 0,
      output:
        combined ||
        (res.code === 0
          ? 'Compiled cleanly in Lean 4 core kernel.'
          : `Lean exited with code ${res.code}.`),
      notes:
        res.code === 0
          ? `Successfully formalized and kernel-checked Step ${targetStep.number} in Lean 4.`
          : `Lean 4 did not accept the candidate formalization for Step ${targetStep.number} (this may indicate either a gap in the step or a formalization error).`,
    };
  } catch (err) {
    return {
      attempted: true,
      stepNumber: targetStep.number,
      leanCode,
      compiled: false,
      output: (err as Error).message,
      notes: 'The Lean formalization of this step could not be run.',
    };
  } finally {
    try {
      fs.unlinkSync(leanFile);
    } catch {
      // ignore
    }
  }
}
