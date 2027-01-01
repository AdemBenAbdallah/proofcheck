import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SecondCheckResult } from '../types.js';
import { ALLOWED_AXIOMS } from '../types.js';
import { CouldNotCheckError } from '../errors.js';
import { runUntrusted } from '../sandbox.js';
import { leanPathFor, toolchainEnvFor, type LeanProject } from './inspector.js';
import { detectToolchain, getLeanEnv, getSafeTmpDir, leanModuleName } from './toolchain.js';

/**
 * Check the theorem, and everything that it uses, library included, with nanoda: a checker for
 * Lean proofs in Rust that shares no code with Lean. Lean writes the compiled proof out as text,
 * and nanoda reads only that text, so neither a mistake in Lean's kernel nor data that the proof
 * forged in its compiled files can reach it.
 *
 * Both programs come with newer Lean versions. `ran: false` means that there is no second opinion.
 */
export async function runSecondChecker(
  project: LeanProject,
  theorem: { kernelName?: string; module?: string },
  extraModuleDirs: string[] = [],
): Promise<SecondCheckResult> {
  const notRun = (why: string, failed?: SecondCheckResult['failed']): SecondCheckResult => ({ ran: false, accepted: false, output: why, failed });
  const bin = detectToolchain(project.dir).toolchainBin;
  const tool = (name: string) => bin && path.join(bin, name);
  const [exporter, nanoda] = [tool('leanexport'), tool('nanoda_bin')];
  if (!exporter || !nanoda || !fs.existsSync(exporter) || !fs.existsSync(nanoda)) {
    return notRun('the Lean version of this proof does not come with one. Lean 4.36 does.');
  }
  const { kernelName, module } = theorem;
  if (!kernelName || !module) return notRun('the theorem has no name in the compiled file.', 'stopped');

  const dir = fs.mkdtempSync(path.join(getSafeTmpDir(), 'second-'));
  try {
    const text = path.join(dir, 'proof.ndjson');
    const config = path.join(dir, 'config.json');
    const exported = await runUntrusted(
      '/bin/sh',
      // A panic does not stop a Lean program by itself
      ['-c', 'out="$1"; shift; LEAN_ABORT_ON_PANIC=1 "$@" > "$out"', 'sh', text, exporter, leanModuleName(module), '--', kernelName],
      {
        cwd: dir,
        env: { ...getLeanEnv(), ...toolchainEnvFor(project.dir), LEAN_PATH: leanPathFor(project, extraModuleDirs) },
        timeoutMs: 600_000,
        readable: [bin!, project.dir, ...project.official.values(), ...extraModuleDirs],
        writable: [dir],
      },
    );
    if (exported.timedOut) return notRun('writing the proof out as text took more than 10 minutes.', 'limit');
    if (exported.code !== 0) return notRun(`the proof could not be written out as text (exit ${exported.code}).`, 'stopped');

    const plainName = !/[«»]/.test(kernelName);
    fs.writeFileSync(
      config,
      JSON.stringify({
        export_file_path: text,
        num_threads: Math.min(4, os.availableParallelism()),
        stack_size_bytes: 256 * 1024 * 1024,
        permitted_axioms: ALLOWED_AXIOMS,
        unpermitted_axiom_hard_error: true,
        nat_extension: true,
        string_extension: true,
        print_success_message: true,
        ...(plainName ? { pp_declars: [kernelName], pp_to_stdout: true } : {}),
      }),
    );
    const res = await runUntrusted(nanoda, [config], { cwd: dir, timeoutMs: 900_000, readable: [bin!, dir] });
    const output = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    if (res.timedOut) return notRun('it did not finish in 15 minutes.', 'limit');
    const checked = /^Checked (\d+) declarations/m.exec(res.stdout);
    if (res.code === 0 && checked) {
      return { ran: true, accepted: true, output: `nanoda accepted the theorem and everything it uses (${checked[1]} declarations).` };
    }
    // 101: it found a mistake and gave up. Anything else says nothing about the proof.
    if (res.code === 101 || /unpermitted axiom/.test(output)) {
      return { ran: true, accepted: false, output: output.slice(0, 2000) };
    }
    return notRun(`it stopped early (exit ${res.code}).`, 'stopped');
  } catch (err) {
    if (err instanceof CouldNotCheckError) return notRun(err.message, 'limit');
    throw err;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
