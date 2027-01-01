import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * How much of the computer a proof may use. Time is limited elsewhere; a program can also
 * fill the memory until everything freezes, or write until the disk is full.
 */
const GB = 1024 ** 3;
const MAX_PROCESSES = 2000;

function setting(name: string): number | undefined {
  const value = Number(process.env[name]);
  return value > 0 ? value * GB : undefined;
}

/** Memory of this computer, or of the container we run in if that has less. */
function totalMemory(): number {
  const limit = process.constrainedMemory?.() ?? 0;
  return limit > 0 ? Math.min(limit, os.totalmem()) : os.totalmem();
}

export function maxMemory(): number {
  return setting('PROOFCHECK_MAX_MEMORY_GB') ?? totalMemory() * 0.8;
}

export function maxDisk(): number {
  return setting('PROOFCHECK_MAX_DISK_GB') ?? 10 * GB;
}

const show = (bytes: number) => `${Number((bytes / GB).toFixed(1))} GB`;

/** The process and everything it started, also inside the sandbox. */
function family(pid: number): number[] {
  const all = [pid];
  for (let i = 0; i < all.length && all.length <= MAX_PROCESSES; i++) {
    try {
      for (const task of fs.readdirSync(`/proc/${all[i]}/task`)) {
        const children = fs.readFileSync(`/proc/${all[i]}/task/${task}/children`, 'utf8');
        all.push(...children.split(' ').filter(Boolean).map(Number));
      }
    } catch {
      // it has ended in the meantime
    }
  }
  return all;
}

function memoryOf(pid: number): number {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    let kb = 0;
    for (const m of status.matchAll(/^(?:RssAnon|RssShmem|VmSwap):\s+(\d+) kB/gm)) kb += Number(m[1]);
    return kb * 1024;
  } catch {
    return 0;
  }
}

function freeDisk(dir: string): number | undefined {
  try {
    const s = fs.statfsSync(dir);
    return s.bavail * s.bsize;
  } catch {
    return undefined;
  }
}

/** Size of the files in a folder that changed after a moment. That time cannot be set back. */
function writtenSince(dir: string, since: number): number {
  let total = 0;
  const walk = (d: string) => {
    try {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, entry.name);
        if (entry.isDirectory()) walk(p);
        else {
          const s = fs.lstatSync(p);
          if (s.ctimeMs >= since) total += s.blocks * 512;
        }
      }
    } catch {
      // it changed while we looked
    }
  };
  walk(dir);
  return total;
}

/** End a program and everything it started. */
export function endFamily(pid: number): void {
  for (const p of process.platform === 'linux' ? family(pid).reverse() : [pid]) {
    try {
      process.kill(p, 'SIGKILL');
    } catch {
      // it has ended
    }
  }
}

/**
 * Watch a running program and stop it when it uses too much. `onStop` gets the reason.
 * Returns a function that ends the watch. Memory is only watched on Linux.
 */
export function watchUse(child: ChildProcess, writable: string[], onStop: (reason: string) => void): () => void {
  const pid = child.pid;
  if (!pid) return () => {};
  const atStart = writable.map((dir) => ({ dir, free: freeDisk(dir) }));
  const since = Date.now() - 1000;
  const known = new Set<number>();
  let tick = 0;

  const look = (): string | undefined => {
    const pids = process.platform === 'linux' ? family(pid) : [pid];
    if (pids.length > MAX_PROCESSES) return `started more than ${MAX_PROCESSES} processes`;
    let memory = 0;
    for (const p of pids) {
      memory += memoryOf(p);
      if (known.has(p)) continue;
      known.add(p);
      try {
        // If memory does run out, Linux ends the proof first and not your other programs
        fs.writeFileSync(`/proc/${p}/oom_score_adj`, '1000');
      } catch {
        // not Linux, or it has ended
      }
    }
    if (memory > maxMemory()) {
      return `used more than ${show(maxMemory())} of memory (to allow more, set PROOFCHECK_MAX_MEMORY_GB)`;
    }
    if (os.freemem() < os.totalmem() * 0.03 && memory > totalMemory() * 0.25) {
      return `used ${show(memory)} of memory, and this computer has almost none left`;
    }
    if (tick++ % 4 === 0) {
      for (const start of atStart) {
        const { dir, free } = start;
        const now = freeDisk(dir);
        if (free === undefined || now === undefined || free - now < Math.min(maxDisk(), 0.2 * GB)) continue;
        const full = now < 0.2 * GB;
        if (!full && free - now <= maxDisk()) continue;
        // Another program may have used the space: look at what was written here
        if (writtenSince(dir, since) < (free - now) / 2) {
          start.free = now;
          continue;
        }
        if (!full) {
          return `filled more than ${show(maxDisk())} of the disk (to allow more, set PROOFCHECK_MAX_DISK_GB). Its build results are in ${dir}`;
        }
        return `filled the disk. Its build results are in ${dir}`;
      }
    }
    return undefined;
  };

  const timer = setInterval(() => {
    const reason = look();
    if (!reason) return;
    clearInterval(timer);
    // Without the sandbox, the programs it started would go on without it
    endFamily(pid);
    onStop(reason);
  }, 250);
  return () => clearInterval(timer);
}
