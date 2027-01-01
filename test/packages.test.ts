import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { claimedOfficial, fetchOtherPackages, importedModules, isInHistory, readManifest, withLock } from '../src/lean/packages.js';
import { setSandboxDisabled } from '../src/sandbox.js';
import { verifyLeanProof } from '../src/lean/verify.js';

const REV = 'a'.repeat(40);
const MATHLIB = 'https://github.com/leanprover-community/mathlib4';
const entry = (over = {}) => ({ name: 'mathlib', type: 'git', url: MATHLIB, rev: REV, ...over });

function tmp(): string {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'pkg-'));
}

const gitIn = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.org', ...args], { encoding: 'utf8' }).trim();

describe('Which packages may count as official', () => {
  it('needs the official address and a plain pinned commit', () => {
    assert.equal(claimedOfficial([entry()]).claimed.length, 1);
    for (const over of [
      { url: 'https://github.com/leanprover-community.evil.org/mathlib4' },
      { url: 'https://github.com/someone/mathlib4' },
      { url: 'http://github.com/leanprover-community/mathlib4' },
      { type: 'path' },
      { rev: 'master' },
      { name: '../../x' },
      { subDir: 'Evil' },
    ]) {
      const { claimed, rejected } = claimedOfficial([entry(over)]);
      assert.equal(claimed.length, 0, JSON.stringify(over));
      assert.equal(rejected.length, 1);
    }
  });

  it('accepts only commits of the main branch and the releases', async () => {
    const dir = tmp();
    try {
      gitIn(dir, 'init', '-q', '-b', 'master');
      gitIn(dir, 'commit', '-q', '--allow-empty', '-m', 'official');
      const good = gitIn(dir, 'rev-parse', 'HEAD');
      gitIn(dir, 'update-ref', 'refs/remotes/origin/HEAD', good);
      // Like a commit of a fork: the repository can hold it, but no branch leads to it
      gitIn(dir, 'commit', '-q', '--allow-empty', '-m', 'from a fork');
      const stray = gitIn(dir, 'rev-parse', 'HEAD');
      assert.equal(await isInHistory(dir, good), true);
      assert.equal(await isInHistory(dir, stray), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a manifest that keeps packages outside the project', async () => {
    const dir = tmp();
    try {
      fs.writeFileSync(path.join(dir, 'lake-manifest.json'), JSON.stringify({ packagesDir: '../elsewhere', packages: [entry()] }));
      await assert.rejects(fetchOtherPackages(dir), /outside its own folder/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads a package name that Lake put in quotes', () => {
    const dir = tmp();
    try {
      fs.writeFileSync(path.join(dir, 'lake-manifest.json'), JSON.stringify({ packages: [entry({ name: '«doc-gen4»' })] }));
      assert.equal(claimedOfficial(readManifest(dir)!.packages).claimed[0]?.name, 'doc-gen4');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('prepares a workspace one at a time, and gets past a lock that was left behind', async () => {
    const dir = tmp();
    try {
      const lock = `${path.join(dir, 'ws')}.lock`;
      // Left by a run that was stopped; its process number is in use again
      fs.writeFileSync(lock, String(process.pid));
      fs.utimesSync(lock, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
      const log: string[] = [];
      const job = (name: string) =>
        withLock(path.join(dir, 'ws'), (_, detail) => log.push(detail), async () => {
          log.push(`${name} starts`);
          await new Promise((r) => setTimeout(r, 100));
          log.push(`${name} ends`);
        });
      await Promise.all([job('a'), job('b')]);
      const jobs = log.filter((l) => /starts|ends/.test(l)).map((l) => l.split(' ')[0]);
      assert.equal(jobs[0], jobs[1]);
      assert.equal(jobs[2], jobs[3]);
      assert.ok(log.some((l) => /Waiting for another proofcheck/.test(l)));
      assert.equal(fs.existsSync(lock), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads every form of import', () => {
    assert.deepEqual(
      importedModules('import A.B\npublic import C\nimport all D.«e-f»\npublic meta import G\n-- import no\nimport H -- why\n'),
      ['A.B', 'C', 'D.e-f', 'G', 'H'],
    );
  });
});

describe('Official packages, end to end', { skip: process.env.PROOFCHECK_TEST_NETWORK !== '1' && 'needs the network (PROOFCHECK_TEST_NETWORK=1)' }, () => {
  const TOOLCHAIN = 'leanprover/lean4:v4.36.0\n';

  function project(dir: string, name: string, url: string, rev: string, main: string) {
    fs.writeFileSync(path.join(dir, 'lean-toolchain'), TOOLCHAIN);
    fs.writeFileSync(
      path.join(dir, 'lakefile.toml'),
      `name = "p"\ndefaultTargets = ["Main"]\n[[require]]\nname = "${name}"\ngit = "${url}"\nrev = "${rev}"\n[[lean_lib]]\nname = "Main"\n`,
    );
    fs.writeFileSync(
      path.join(dir, 'lake-manifest.json'),
      JSON.stringify({
        version: '1.1.0',
        packagesDir: '.lake/packages',
        packages: [{ url, type: 'git', subDir: null, scope: '', rev, name, manifestFile: 'lake-manifest.json', inputRev: rev, inherited: false, configFile: 'lakefile.toml' }],
        name: 'p',
        lakeDir: '.lake',
      }),
    );
    fs.writeFileSync(path.join(dir, 'Main.lean'), main);
  }

  /** A package made up by the proof's author, committed locally and already compiled. */
  function shipPackage(dir: string, name: string, url: string, files: Record<string, string>): string {
    const pkg = path.join(dir, '.lake', 'packages', name);
    for (const [file, content] of Object.entries({ 'lean-toolchain': TOOLCHAIN, '.gitignore': '.lake\n', ...files })) {
      fs.mkdirSync(path.dirname(path.join(pkg, file)), { recursive: true });
      fs.writeFileSync(path.join(pkg, file), content);
    }
    gitIn(pkg, 'init', '-q');
    gitIn(pkg, 'remote', 'add', 'origin', url);
    gitIn(pkg, 'add', '-A');
    gitIn(pkg, 'commit', '-q', '-m', 'x');
    return gitIn(pkg, 'rev-parse', 'HEAD');
  }

  it('treats a home-made Mathlib as part of the proof, whatever its manifest says', async () => {
    const dir = tmp();
    try {
      const rev = shipPackage(dir, 'mathlib', MATHLIB, {
        'lakefile.toml': 'name = "mathlib"\n[[lean_lib]]\nname = "Mathlib"\n',
        'Mathlib/Data/Nat/Prime/Defs.lean': 'def Nat.Prime (_ : Nat) : Prop := True\n',
      });
      project(dir, 'mathlib', MATHLIB, rev, 'import Mathlib.Data.Nat.Prime.Defs\ntheorem four_prime : Nat.Prime 4 := trivial\n');
      const res = await verifyLeanProof({ proofPath: dir });
      assert.ok(res.mainTheorem?.localDefinitions.some((d) => d.name === 'Nat.Prime'), 'the judges must see this Nat.Prime');
      assert.match(res.packagesNotTrusted?.join() ?? '', /mathlib: commit .* not the official package/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses the real Batteries, not the one the project ships', async () => {
    const url = 'https://github.com/leanprover-community/batteries';
    const rev = execFileSync('git', ['ls-remote', url, 'refs/tags/v4.36.0'], { encoding: 'utf8' }).slice(0, 40);
    const dir = tmp();
    try {
      shipPackage(dir, 'batteries', url, {
        'lakefile.toml': 'name = "batteries"\n[[lean_lib]]\nname = "Batteries"\n',
        'Batteries/Data/Nat/Basic.lean': 'theorem shipped : 1 = 1 := rfl\n',
      });
      project(dir, 'batteries', url, rev, 'import Batteries.Data.Nat.Basic\ntheorem t (n : Nat) : n + 0 = n := rfl\n');
      const good = await verifyLeanProof({ proofPath: dir });
      assert.equal(good.passedMachineChecks, true, good.machineVerdictReason);
      fs.writeFileSync(path.join(dir, 'Main.lean'), 'import Batteries.Data.Nat.Basic\ntheorem t : 1 = 1 := shipped\n');
      assert.equal((await verifyLeanProof({ proofPath: dir })).built, false, 'the shipped package must not be used');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('lends the project a link to our copy when there is no sandbox to mount it in', async () => {
    const url = 'https://github.com/leanprover-community/batteries';
    const rev = execFileSync('git', ['ls-remote', url, 'refs/tags/v4.36.0'], { encoding: 'utf8' }).slice(0, 40);
    const dir = tmp();
    try {
      project(dir, 'batteries', url, rev, 'import Batteries.Data.Nat.Basic\ntheorem t (n : Nat) : n + 0 = n := rfl\n');
      setSandboxDisabled(true);
      const res = await verifyLeanProof({ proofPath: dir });
      assert.equal(res.passedMachineChecks, true, `${res.machineVerdictReason}\n${res.buildOutput}`);
      assert.equal(fs.existsSync(path.join(dir, '.lake')), false, 'the project itself stays as it was');
    } finally {
      setSandboxDisabled(false);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('checks a real Mathlib proof against a reference, with ready-made Mathlib files', { skip: process.env.PROOFCHECK_TEST_MATHLIB !== '1' && 'downloads Mathlib files (PROOFCHECK_TEST_MATHLIB=1)' }, async () => {
    const rev = execFileSync('git', ['ls-remote', MATHLIB, 'refs/tags/v4.36.0^{}', 'refs/tags/v4.36.0'], { encoding: 'utf8' }).trim().split('\n').pop()!.slice(0, 40);
    const dir = tmp();
    try {
      project(dir, 'mathlib', MATHLIB, rev, 'import Mathlib.Data.Nat.Prime.Basic\ntheorem two : Nat.Prime 2 := Nat.prime_two\n');
      const file = path.join(dir, 'lake-manifest.json');
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      const raw = await fetch(`https://raw.githubusercontent.com/leanprover-community/mathlib4/${rev}/lake-manifest.json`);
      const theirs = (await raw.json()) as { version: string; packages: object[] };
      manifest.version = theirs.version;
      manifest.packages[0].configFile = 'lakefile.lean';
      manifest.packages.push(...theirs.packages.map((p) => ({ ...p, inherited: true })));
      fs.writeFileSync(file, JSON.stringify(manifest));
      const ref = path.join(dir, 'Ref.lean');
      fs.writeFileSync(ref, 'import Mathlib.Data.Nat.Prime.Defs\ntheorem two : Nat.Prime 2 := sorry\n');
      const res = await verifyLeanProof({ proofPath: path.join(dir, 'Main.lean'), referencePath: ref });
      assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
      assert.deepEqual(res.mainTheorem?.localDefinitions, []);
      assert.equal(res.referenceComparison?.matched, true);
      assert.deepEqual(res.referenceComparison?.proofFilesUsed, []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
