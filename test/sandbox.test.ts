import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { projectUsesMathlib, toolchainProblem, whichBinary } from '../src/lean/toolchain.js';
import { networkStepProblem } from '../src/lean/trust.js';
import { verifyLeanProof } from '../src/lean/verify.js';
import { buildBwrapArgs, runUntrusted, sandboxEnv } from '../src/sandbox.js';

const hasBwrap = process.platform === 'linux' && Boolean(whichBinary('bwrap'));

/** True if `args` contains `seq` as consecutive items. */
function has(args: string[], ...seq: string[]): boolean {
  return args.some((_, i) => seq.every((s, j) => args[i + j] === s));
}

describe('Sandbox: nothing outside can be reached', () => {
  it('drops API keys and tokens from the environment', () => {
    const env = sandboxEnv({
      PATH: '/usr/bin',
      LC_ALL: 'C.UTF-8',
      LEAN_PATH: '/x',
      ANTHROPIC_API_KEY: 'secret',
      GITHUB_TOKEN: 'secret',
      DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus',
      HTTPS_PROXY: 'http://user:secret@proxy',
    });
    assert.deepEqual(env, { PATH: '/usr/bin', LC_ALL: 'C.UTF-8', LEAN_PATH: '/x' });
  });

  it('passes proxy settings only to the step that uses the network', () => {
    assert.deepEqual(sandboxEnv({ https_proxy: 'http://proxy', NPM_TOKEN: 'secret' }, true), {
      https_proxy: 'http://proxy',
    });
  });

  it('hides /run, before any folder is mounted back', { skip: !fs.existsSync('/run') && 'no /run here' }, () => {
    for (const network of [false, true]) {
      const args = buildBwrapArgs('/usr/bin/true', [], { network, writable: [] });
      assert.ok(has(args, '--tmpfs', '/run'));
      assert.ok(args.indexOf('/run') > args.lastIndexOf('/proc'));
      assert.equal(args.includes('--unshare-net'), !network);
    }
  });

  it('really does both, inside bubblewrap', { skip: !hasBwrap && 'bubblewrap not installed' }, async () => {
    const res = await runUntrusted('/bin/sh', ['-c', 'ls -A /run; echo ---; env'], {
      env: { PATH: process.env.PATH, FAKE_TOKEN: 'do-not-leak' },
      timeoutMs: 20_000,
    });
    assert.equal(res.code, 0, res.stderr);
    const [run, env] = res.stdout.split('---');
    assert.doesNotMatch(env, /do-not-leak/);
    assert.ok(run.split('\n').every((l) => ['', 'current-system', 'systemd'].includes(l)), `visible in /run: ${run}`);
  });

  const runtimeDir = process.env.XDG_RUNTIME_DIR ?? `/run/user/${os.userInfo().uid}`;
  const canListen = hasBwrap && runtimeDir.startsWith('/run/') && fs.existsSync(runtimeDir);
  it('cannot talk to a program that runs outside', { skip: !canListen && 'needs bubblewrap and a folder in /run' }, async () => {
    const sock = path.join(runtimeDir, `proofcheck-test-${process.pid}`);
    let calls = 0;
    const server = net.createServer((c) => {
      calls++;
      c.end();
    });
    await new Promise<void>((done) => server.listen(sock, done));
    try {
      const code = `const c=require('net').connect(${JSON.stringify(sock)});c.on('connect',()=>process.exit(0));c.on('error',()=>process.exit(7))`;
      const res = await runUntrusted(process.execPath, ['-e', code], { timeoutMs: 20_000 });
      assert.equal(res.code, 7, res.stderr);
      assert.equal(calls, 0);
    } finally {
      server.close();
    }
  });
});

/** A throwaway project folder; `files` maps names to contents, or to { link } for a symlink. */
function project(files: Record<string, string | { link: string }>): { dir: string; remove: () => void } {
  const root = path.join(os.homedir(), '.cache', 'proofcheck');
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, 'sandbox-test-'));
  for (const [name, content] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    if (typeof content === 'string') fs.writeFileSync(p, content);
    else fs.symlinkSync(content.link, p);
  }
  return { dir, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const PROOF = 'theorem t (n : Nat) : n + 0 = n := rfl\n';
const TOML = 'name = "p"\ndefaultTargets = ["Main"]\n\n[[lean_lib]]\nname = "Main"\n';

describe('Sandbox: a project cannot choose what runs outside', () => {
  it('accepts official Lean releases', () => {
    for (const name of ['leanprover/lean4:v4.36.0', 'leanprover/lean4:v4.34.0-rc2', 'leanprover/lean4:nightly-2026-12-01', 'v4.36.0', '4.36.0', 'stable']) {
      const p = project({ 'lean-toolchain': `${name}\n` });
      try {
        assert.equal(toolchainProblem(p.dir), null, name);
      } finally {
        p.remove();
      }
    }
  });

  it('refuses a fork, a pull request build or a folder as the Lean version', async () => {
    for (const name of ['someone/lean4:v4.36.0', 'leanprover/lean4-pr-releases:pr-release-1', './tools', '/tmp/tools', 'tools', 'v4.36.0\nx']) {
      const p = project({ 'lean-toolchain': name, 'lakefile.toml': TOML, 'Main.lean': PROOF });
      try {
        assert.ok(toolchainProblem(p.dir), name);
        await assert.rejects(verifyLeanProof({ proofPath: p.dir }), /not an official Lean release/, name);
        await assert.rejects(verifyLeanProof({ proofPath: path.join(p.dir, 'Main.lean') }), /not an official Lean release/, name);
      } finally {
        p.remove();
      }
    }
  });

  it('refuses a folder that carries the name of an official release', () => {
    for (const name of ['v4.36.0', 'leanprover/lean4:v4.36.0']) {
      const p = project({ 'lean-toolchain': name, [`${name}/bin/lean`]: '#!/bin/sh\n' });
      try {
        assert.match(toolchainProblem(p.dir) ?? '', /would be run in place of/);
      } finally {
        p.remove();
      }
    }
  });

  it('refuses links that lead out of the project', async () => {
    const secret = project({ key: 'private' });
    try {
      for (const files of [
        { 'lean-toolchain': { link: path.join(secret.dir, 'key') } },
        { '.lake': { link: secret.dir } },
        { 'lake-manifest.json': { link: path.join(secret.dir, 'key') } },
      ] as Array<Record<string, { link: string }>>) {
        const p = project({ 'lakefile.toml': TOML, 'Main.lean': PROOF, ...files });
        try {
          await assert.rejects(verifyLeanProof({ proofPath: p.dir }), /is a link/);
        } finally {
          p.remove();
        }
      }
    } finally {
      secret.remove();
    }
  });

  it('does not copy a linked private file next to the proof', async () => {
    const secret = project({ 'key': 'very-private-text' });
    const p = project({ 'Main.lean': `import Util\n${PROOF}`, 'Util.lean': { link: path.join(secret.dir, 'key') } });
    try {
      const res = await verifyLeanProof({ proofPath: path.join(p.dir, 'Main.lean') });
      assert.equal(res.built, false);
      assert.doesNotMatch(JSON.stringify(res), /very-private-text/);
    } finally {
      p.remove();
      secret.remove();
    }
  });

  const canBuild = hasBwrap && whichBinary('lean');
  it('lets a project write build results, and nothing else', { skip: !canBuild && 'needs bubblewrap and Lean' }, async () => {
    const write = (name: string) => `#eval show IO Unit from try IO.FS.writeFile ${JSON.stringify(name)} "x" catch _ => pure ()\n`;
    for (const manifest of [false, true]) {
      const p = project({
        'lakefile.toml': TOML,
        'lean-toolchain': 'leanprover/lean4:v4.36.0',
        '.git/hooks/keep': '',
        'Main.lean': `${write('.git/hooks/post-checkout')}${write('planted.txt')}${write('.lake/allowed.txt')}${PROOF}`,
        ...(manifest ? { 'lake-manifest.json': '{"version": "1.1.0", "packagesDir": ".lake/packages", "packages": [], "name": "p", "lakeDir": ".lake"}' } : {}),
      });
      try {
        const res = await verifyLeanProof({ proofPath: p.dir });
        assert.equal(res.built, true, res.buildOutput);
        assert.ok(fs.existsSync(path.join(p.dir, '.lake', 'allowed.txt')), 'the code in the proof did run');
        assert.equal(fs.existsSync(path.join(p.dir, '.git', 'hooks', 'post-checkout')), false);
        assert.equal(fs.existsSync(path.join(p.dir, 'planted.txt')), false);
        assert.equal(fs.existsSync(path.join(p.dir, 'lake-manifest.json')), manifest, 'the project is left as it was');
      } finally {
        p.remove();
      }
    }
  });

  it('knows a Mathlib package from a folder called Mathlib', () => {
    const cases: Array<[Record<string, string>, boolean]> = [
      [{ 'lakefile.toml': '[[lean_lib]]\nname = "Mathlib"\n' }, false],
      [{ 'lakefile.toml': '[[require]]\nname = "mathlib"\n' }, true],
      [{ 'lakefile.lean': 'require mathlib from git "https://github.com/leanprover-community/mathlib4"' }, true],
      [{ 'lakefile.toml': '[[lean_lib]]\nname = "Mathlib"\n', 'lake-manifest.json': '{"packages": []}' }, false],
      [{ 'lake-manifest.json': '{"packages": [{"name": "mathlib"}]}' }, true],
    ];
    for (const [files, expected] of cases) {
      const p = project(files);
      try {
        assert.equal(projectUsesMathlib(p.dir), expected, JSON.stringify(files));
      } finally {
        p.remove();
      }
    }
  });

  it('turns the network on only when no code of the project can run', async () => {
    const pkg = { name: 'mathlib', type: 'git', url: 'https://github.com/leanprover-community/mathlib4', rev: 'a', configFile: 'lakefile.lean' };
    const manifest = (packages: object[], extra = {}) => JSON.stringify({ packages, ...extra });
    const ok = { 'lakefile.toml': TOML, 'lake-manifest.json': manifest([pkg]) };
    const cases: Array<[Record<string, string>, boolean]> = [
      [ok, true],
      [{ ...ok, 'lakefile.lean': 'import Lake' }, false],
      [{ 'lakefile.toml': TOML }, false],
      [{ ...ok, 'lakefile.toml': `${TOML}\n[[lean_exe]]\nname = "cache"\n` }, false],
      [{ ...ok, 'lakefile.toml': `${TOML}\n[[lean_exe]]\nname = "\\u0063ache"\n` }, false],
      [{ ...ok, 'lake-manifest.json': manifest([{ ...pkg, url: 'https://github.com/someone/mathlib4' }]) }, false],
      [{ ...ok, 'lake-manifest.json': manifest([{ ...pkg, configFile: '../../../Evil.lean' }]) }, false],
      [{ ...ok, 'lake-manifest.json': manifest([{ ...pkg, name: '../evil' }]) }, false],
      [{ ...ok, 'lake-manifest.json': manifest([{ name: 'x', type: 'path', dir: 'x' }]) }, false],
      [{ ...ok, 'lake-manifest.json': manifest([pkg], { packagesDir: 'elsewhere' }) }, false],
    ];
    for (const [files, allowed] of cases) {
      const p = project(files);
      try {
        const problem = await networkStepProblem(p.dir);
        assert.equal(problem === null, allowed, `${JSON.stringify(files)} -> ${problem}`);
      } finally {
        p.remove();
      }
    }
  });
});
