import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { tryFormalizeWeakestStep } from '../src/informal/formalize.js';
import { whichBinary } from '../src/lean/toolchain.js';
import { verifyLeanProof } from '../src/lean/verify.js';
import { buildBwrapArgs, runUntrusted, setSandboxDisabled } from '../src/sandbox.js';

const hasBwrap = process.platform === 'linux' && Boolean(whichBinary('bwrap'));
const needsBwrap = { skip: !hasBwrap && 'bubblewrap not installed' };
const home = os.homedir();

function tmp(): string {
  const base = path.join(home, '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'limits-'));
}

async function withSetting<T>(name: string, value: string, fn: () => Promise<T>): Promise<T> {
  process.env[name] = value;
  try {
    return await fn();
  } finally {
    delete process.env[name];
  }
}

const node = (code: string, writable: string[] = []) =>
  runUntrusted(process.execPath, ['-e', code], { writable, timeoutMs: 40_000 });

describe('A proof cannot use up the computer', () => {
  const eatMemory = 'const a=[];setInterval(()=>a.push(Buffer.alloc(30e6,1)),20)';

  it('is stopped when it takes too much memory, also through a program it starts', needsBwrap, async () => {
    await withSetting('PROOFCHECK_MAX_MEMORY_GB', '0.4', async () => {
      await assert.rejects(node(eatMemory), /stopped and not checked: it used more than 0\.4 GB of memory/);
      const child = `require('child_process').spawn(process.execPath,['-e',${JSON.stringify(eatMemory)}]);setInterval(()=>{},1e3)`;
      await assert.rejects(node(child), /of memory/);
    });
  });

  const python = whichBinary('python3');
  it('is stopped when it takes too much shared memory', { skip: !(hasBwrap && python) && 'needs Python and bubblewrap' }, async () => {
    const code = 'import mmap,time\nkeep=[]\nfor _ in range(60):\n  m=mmap.mmap(-1,20_000_000); m.write(b"x"*20_000_000); keep.append(m); time.sleep(.02)\ntime.sleep(5)';
    await withSetting('PROOFCHECK_MAX_MEMORY_GB', '0.4', () =>
      assert.rejects(runUntrusted(python!, ['-c', code], { timeoutMs: 40_000 }), /of memory/),
    );
  });

  it('is stopped when it fills the disk', needsBwrap, async () => {
    const dir = tmp();
    try {
      await withSetting('PROOFCHECK_MAX_DISK_GB', '0.1', async () => {
        const fill = `const f=require('fs');const d=f.openSync(${JSON.stringify(path.join(dir, 'big'))},'w');setInterval(()=>f.writeSync(d,Buffer.alloc(30e6,1)),20)`;
        await assert.rejects(node(fill, [dir]), /filled more than 0\.1 GB of the disk/);
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('cannot fill the temporary folders, which live in memory', needsBwrap, () => {
    const args = buildBwrapArgs('/usr/bin/true', [], {});
    for (const dir of ['/tmp', '/dev/shm', home]) {
      const i = args.lastIndexOf(dir);
      assert.deepEqual([args[i - 3], args[i - 1]], ['--size', '--tmpfs'], dir);
      assert.ok(Number(args[i - 2]) <= 2048 * 1024 * 1024);
    }
  });

  it('stops what it started when there is no sandbox', { skip: process.platform !== 'linux' && 'Linux only' }, async () => {
    const dir = tmp();
    const pidFile = path.join(dir, 'pid');
    setSandboxDisabled(true);
    try {
      await withSetting('PROOFCHECK_MAX_MEMORY_GB', '0.4', async () => {
        const child = `const c=require('child_process').spawn(process.execPath,['-e',${JSON.stringify(eatMemory)}]);require('fs').writeFileSync(${JSON.stringify(pidFile)},String(c.pid));setInterval(()=>{},1e3)`;
        await assert.rejects(node(child), /of memory/);
      });
      await new Promise((r) => setTimeout(r, 200));
      const stat = `/proc/${fs.readFileSync(pidFile, 'utf8')}/stat`;
      assert.ok(!fs.existsSync(stat) || / Z /.test(fs.readFileSync(stat, 'utf8')), 'it is still running');
    } finally {
      setSandboxDisabled(false);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('gives no verdict on a Lean file that takes too much', { skip: !(hasBwrap && whichBinary('lean')) && 'needs Lean and bubblewrap' }, async () => {
    const dir = tmp();
    const file = path.join(dir, 'Big.lean');
    fs.writeFileSync(file, '#eval show IO Unit from do\n  let mut a := #[0]\n  while true do a := a.push (a.size * 7)\ntheorem t : True := trivial\n');
    try {
      await withSetting('PROOFCHECK_MAX_MEMORY_GB', '1.5', () => assert.rejects(verifyLeanProof({ proofPath: file }), /of memory/));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('The sandbox shows only the system and the folders a check needs', () => {
  it('hides other disks and the files of servers', needsBwrap, async () => {
    const res = await runUntrusted('/bin/sh', ['-c', 'ls -A /mnt /media /srv /var 2>/dev/null; echo; echo done'], { timeoutMs: 20_000 });
    assert.equal(res.code, 0, res.stderr);
    const left = res.stdout.split('\n').filter((l) => l && !l.endsWith(':') && l !== 'done');
    assert.deepEqual(left, []);
  });

  it('does not open a whole folder for one program in it', () => {
    for (const dir of [path.join(home, 'bin'), path.join(home, '.local', 'bin')]) {
      const file = path.join(dir, 'no-such-program');
      const args = buildBwrapArgs(file, [], {});
      const shown = args.filter((_, i) => /^--(ro-)?bind/.test(args[i - 1] ?? ''));
      assert.ok(shown.includes(file));
      for (const folder of [home, path.join(home, '.local'), dir]) assert.ok(!shown.includes(folder), folder);
    }
  });

  it('finds a program in a temporary folder', needsBwrap, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prog-'));
    try {
      fs.mkdirSync(path.join(dir, 'bin'));
      fs.writeFileSync(path.join(dir, 'bin', 'hello'), '#!/bin/sh\necho hello\n', { mode: 0o755 });
      assert.equal((await runUntrusted(path.join(dir, 'bin', 'hello'), [], { timeoutMs: 20_000 })).stdout.trim(), 'hello');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('opens the install folder of a program, and all packages next to a Node one', () => {
    const at = (file: string) => buildBwrapArgs(path.join(home, file), [], {});
    assert.ok(at('.local/share/uv/python/cpython-3.13/bin/python3').includes(path.join(home, '.local/share/uv/python/cpython-3.13')));
    assert.ok(at('.local/lib/node_modules/@x/cli/bin/cli.js').includes(path.join(home, '.local/lib/node_modules')));
  });
});

describe('Trying one step of a written proof in Lean', () => {
  it('reaches Lean', { skip: !(hasBwrap && whichBinary('lean')) && 'needs Lean and bubblewrap' }, async () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-claude-'));
    const oldPath = process.env.PATH;
    fs.writeFileSync(path.join(bin, 'answer'), JSON.stringify({ feasible: true, stepNumber: 1, leanCode: 'theorem s (n : Nat) : n + 0 = n := rfl', notes: '' }));
    fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\ncat > /dev/null\ncat "${bin}/answer"\n`, { mode: 0o755 });
    process.env.PATH = `${bin}:${oldPath}`;
    try {
      const res = await tryFormalizeWeakestStep({ claim: 'c', steps: [{ number: 1, title: 't', text: 'n + 0 = n' }], attacks: [], agentId: 'claude' });
      assert.equal(res?.compiled, true, JSON.stringify(res));
    } finally {
      process.env.PATH = oldPath;
      fs.rmSync(bin, { recursive: true, force: true });
    }
  });
});
