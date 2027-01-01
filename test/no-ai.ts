import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const AI = new Set(['claude', 'codex', 'gemini', 'opencode']);

/**
 * Runs fn with a PATH that has every program of this computer except the AI CLIs, so that a
 * test never uses anybody's AI subscription. `claude` can be a stand-in: a shell script.
 */
export async function withoutAi<T>(fn: () => Promise<T> | T, claude?: string): Promise<T> {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'no-ai-'));
  const old = process.env.PATH;
  const taken = new Set<string>();
  for (const dir of (old ?? '').split(path.delimiter).filter((d) => d && fs.existsSync(d))) {
    for (const name of fs.readdirSync(dir)) {
      if (AI.has(name) || taken.has(name)) continue;
      taken.add(name);
      fs.symlinkSync(path.join(dir, name), path.join(bin, name));
    }
  }
  if (claude !== undefined) fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\ncat > /dev/null\n${claude}\n`, { mode: 0o755 });
  process.env.PATH = bin;
  try {
    return await fn();
  } finally {
    process.env.PATH = old;
    fs.rmSync(bin, { recursive: true, force: true });
  }
}
