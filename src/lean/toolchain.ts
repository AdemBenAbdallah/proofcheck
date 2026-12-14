import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ToolchainStatus {
  elanPath: string | null;
  leanPath: string | null;
  lakePath: string | null;
  leancheckerPath: string | null;
  bwrapPath: string | null;
  leanVersion: string | null;
  hasLakeComparator: boolean;
  hasLakeCheck: boolean;
}

export function whichBinary(name: string, extraDirs: string[] = []): string | null {
  const pathEnv = process.env.PATH ?? '';
  const dirs = [
    ...extraDirs,
    path.join(os.homedir(), '.elan', 'bin'),
    ...pathEnv.split(path.delimiter).filter(Boolean),
  ];
  for (const dir of dirs) {
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // keep searching
    }
  }
  return null;
}

export function getLeanEnv(): NodeJS.ProcessEnv {
  const elanBin = path.join(os.homedir(), '.elan', 'bin');
  const curPath = process.env.PATH ?? '';
  const nextPath = curPath.includes(elanBin)
    ? curPath
    : `${elanBin}${path.delimiter}${curPath}`;
  return {
    ...process.env,
    PATH: nextPath,
  };
}

export function getSafeTmpDir(): string {
  const dir = path.join(os.homedir(), '.cache', 'proofcheck', 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function detectToolchain(cwd?: string): ToolchainStatus {
  const env = getLeanEnv();
  const elanPath = whichBinary('elan');
  const leanPath = whichBinary('lean');
  const lakePath = whichBinary('lake');
  const bwrapPath = whichBinary('bwrap');

  let leanVersion: string | null = null;
  let leancheckerPath: string | null = null;
  let hasLakeComparator = false;
  let hasLakeCheck = false;

  if (leanPath) {
    try {
      leanVersion = execFileSync(leanPath, ['--version'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 10_000,
      }).trim();
    } catch {
      leanVersion = null;
    }
  }

  if (elanPath) {
    try {
      const actualLean = execFileSync(elanPath, ['which', 'lean'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 10_000,
      }).trim();
      const tcBinDir = path.dirname(actualLean);
      leancheckerPath =
        whichBinary('leanchecker', [tcBinDir]) ??
        whichBinary('lean4checker', [tcBinDir]);
    } catch {
      leancheckerPath = whichBinary('leanchecker') ?? whichBinary('lean4checker');
    }
  } else {
    leancheckerPath = whichBinary('leanchecker') ?? whichBinary('lean4checker');
  }

  if (lakePath) {
    try {
      const help = execFileSync(lakePath, ['--help'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 10_000,
      });
      hasLakeComparator = /\bcomparator\b/.test(help);
      hasLakeCheck = /\bcheck\b/.test(help);
    } catch {
      // ignore
    }
  }

  return {
    elanPath,
    leanPath,
    lakePath,
    leancheckerPath,
    bwrapPath,
    leanVersion,
    hasLakeComparator,
    hasLakeCheck,
  };
}

export function readPinnedToolchain(projectDir: string): string | null {
  const tcFile = path.join(projectDir, 'lean-toolchain');
  if (fs.existsSync(tcFile)) {
    const content = fs.readFileSync(tcFile, 'utf8').trim();
    return content || null;
  }
  return null;
}

export function projectUsesMathlib(projectDir: string): boolean {
  for (const name of ['lakefile.lean', 'lakefile.toml', 'lake-manifest.json']) {
    const full = path.join(projectDir, name);
    if (fs.existsSync(full)) {
      const content = fs.readFileSync(full, 'utf8');
      if (/\bmathlib\b/i.test(content)) return true;
    }
  }
  return false;
}

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export function runProcess(
  cmd: string,
  args: string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    stdin?: string;
    timeoutMs?: number;
  } = {},
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd,
      env: options.env ?? getLeanEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer =
      options.timeoutMs && options.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill('SIGTERM');
            setTimeout(() => {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
            }, 2000);
          }, options.timeoutMs)
        : null;

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      resolve({
        code: 127,
        stdout,
        stderr: stderr + (err?.message ? `\n${err.message}` : ''),
        timedOut,
      });
    });

    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({
        code: timedOut ? 124 : (code ?? 1),
        stdout,
        stderr,
        timedOut,
      });
    });

    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

export async function ensureMathlibCache(
  projectDir: string,
  onProgress?: (stage: string, detail: string) => void,
): Promise<{ attempted: boolean; ok: boolean; output: string }> {
  if (!projectUsesMathlib(projectDir)) {
    return { attempted: false, ok: true, output: '' };
  }
  const lakePath = whichBinary('lake');
  if (!lakePath) {
    return { attempted: false, ok: false, output: 'lake not found on PATH' };
  }
  onProgress?.('lean-cache', 'Fetching cached Mathlib build via `lake exe cache get`...');
  const { runUntrusted } = await import('../sandbox.js');
  const res = await runUntrusted(lakePath, ['exe', 'cache', 'get'], {
    cwd: projectDir,
    network: true,
    writable: [projectDir, path.join(os.homedir(), '.cache', 'mathlib')],
    timeoutMs: 300_000,
  });
  return {
    attempted: true,
    ok: res.code === 0,
    output: (res.stdout + '\n' + res.stderr).trim(),
  };
}

export function formatGuidedLeanSetup(status: ToolchainStatus): string {
  const lines: string[] = [];
  lines.push('Lean 4 Toolchain Setup Guide');
  lines.push('============================');
  lines.push('');
  if (status.leanPath && status.lakePath) {
    lines.push(`✓ Lean detected: ${status.leanVersion ?? status.leanPath}`);
    lines.push(`✓ Lake detected: ${status.lakePath}`);
    lines.push(`✓ elan detected: ${status.elanPath ?? 'not found (recommended)'}`);
    lines.push(
      status.leancheckerPath
        ? `✓ leanchecker detected: ${status.leancheckerPath}`
        : '! leanchecker not detected in active toolchain (update to Lean >= 4.11 or install lean4checker)',
    );
    lines.push(
      status.hasLakeComparator
        ? `✓ lake comparator available (bwrap: ${status.bwrapPath ?? 'not installed'})`
        : '• lake comparator not built into this toolchain (proofcheck will use its built-in Lean MetaM comparator)',
    );
  } else {
    lines.push('✗ Lean 4 / elan is not installed on this machine.');
    lines.push('');
    lines.push('To verify Lean 4 proofs locally, install elan (the official Lean version manager):');
    lines.push('');
    lines.push('  macOS / Linux:');
    lines.push('    curl https://elan.lean-lang.org/elan-init.sh -sSf | sh');
    lines.push('');
    lines.push('  Windows (PowerShell):');
    lines.push('    Invoke-WebRequest -Uri https://elan.lean-lang.org/elan-init.ps1 -OutFile elan-init.ps1; .\\elan-init.ps1');
    lines.push('');
    lines.push('Then restart your shell (or add ~/.elan/bin to PATH) and re-run:');
    lines.push('    proofcheck setup-lean');
  }
  lines.push('');
  lines.push('Mathlib Projects:');
  lines.push('  When checking a Mathlib project, proofcheck automatically runs `lake exe cache get`');
  lines.push('  to download prebuilt Mathlib .olean caches instead of compiling from scratch.');
  return lines.join('\n');
}
