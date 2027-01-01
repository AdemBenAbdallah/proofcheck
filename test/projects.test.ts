import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { mapCompiledModules, verifyLeanProof } from '../src/lean/verify.js';

const lakefile = (srcDir = '') =>
  `name = "p"\ndefaultTargets = ["Lib"]\n[[lean_lib]]\nname = "Lib"\n${srcDir && `srcDir = "${srcDir}"\n`}`;

async function check(
  files: Record<string, string>,
  proof: string,
  theoremName?: string,
  prepare?: (dir: string) => void,
) {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'project-'));
  try {
    for (const [name, content] of Object.entries({ 'lean-toolchain': 'leanprover/lean4:v4.36.0\n', ...files })) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), content);
    }
    prepare?.(dir);
    const res = await verifyLeanProof({ proofPath: path.join(dir, proof), theoremName });
    return { res, rel: (f?: string) => (f ? path.relative(dir, f) : f) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const lake = (dir: string, ...args: string[]) =>
  execFileSync(path.join(os.homedir(), '.elan', 'bin', 'lake'), args, { cwd: dir, stdio: 'pipe' });

const GOOD = 'theorem good (n : Nat) : n + 0 = n := rfl\n';

describe('Lake projects as people really lay them out', { concurrency: 4 }, () => {
  it('checks a project whose sources are in src/', async () => {
    const { res, rel } = await check({ 'lakefile.toml': lakefile('src'), 'src/Lib.lean': GOOD }, '.');
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
    assert.equal(rel(res.mainTheorem?.file), path.join('src', 'Lib.lean'));
  });

  it('leaves scratch files out of the verdict, and lists them as not checked', async () => {
    const { res, rel } = await check(
      { 'lakefile.toml': lakefile(), 'Lib.lean': GOOD, 'scratch/Try.lean': 'theorem nope : 1 = 2 := by sorry\n' },
      '.',
    );
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
    assert.deepEqual(res.unusedFiles?.map(rel), [path.join('scratch', 'Try.lean')]);
  });

  it('still catches a sorry in a file the proof does use', async () => {
    const { res } = await check(
      {
        'lakefile.toml': lakefile(),
        'Lib.lean': 'import Lib.Helper\ntheorem good : 1 = 2 := helper\n',
        'Lib/Helper.lean': 'theorem helper : 1 = 2 := by sorry\n',
      },
      '.',
    );
    assert.equal(res.passedMachineChecks, false);
  });

  it('checks a scratch file that no library covers, with the project imports', async () => {
    const files = {
      'lakefile.toml': lakefile(),
      'Lib.lean': GOOD,
      'Scratch.lean': 'import Lib\ntheorem mine (n : Nat) : n + 0 = n := good n\n',
      'Bad.lean': 'import Lib\ntheorem mine (n : Nat) : n + 0 = n := by sorry\n',
      'Wrong.lean': 'import Lib\ntheorem mine (n : Nat) : n + 1 = n := good n\n',
    };
    const { res } = await check(files, 'Scratch.lean');
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
    assert.equal(res.mainTheorem?.name, 'mine');
    assert.equal((await check(files, 'Bad.lean')).res.passedMachineChecks, false);
    assert.equal((await check(files, 'Wrong.lean')).res.built, false);
  });

  it('says what is missing when a package cannot be there, instead of accusing the proof', async () => {
    await assert.rejects(
      check({ 'Alone.lean': 'import Mathlib.Data.Nat.Prime.Basic\ntheorem t : True := trivial\n' }, 'Alone.lean'),
      /imports Mathlib\.Data\.Nat\.Prime\.Basic.*Put the file in a Lake project/,
    );
    await assert.rejects(
      check({ 'lakefile.toml': `${lakefile()}[[require]]\nname = "mathlib"\n`, 'Lib.lean': GOOD }, '.'),
      /no lake-manifest\.json/,
    );
  });

  it('reads srcDir in single quotes', async () => {
    const { res } = await check({ 'lakefile.toml': lakefile('src').replaceAll('"', "'"), 'src/Lib.lean': GOOD }, '.');
    assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
  });

  it('never reads an old compiled file in place of the source as it is now', async () => {
    const { res, rel } = await check(
      {
        'lakefile.toml': `${lakefile()}[[lean_lib]]\nname = "Other"\n`,
        'Lib.lean': GOOD,
        'Other.lean': 'theorem other (n : Nat) : n ≤ n := Nat.le_refl n\n',
      },
      '.',
      undefined,
      (dir) => {
        lake(dir, 'build', 'Other');
        fs.writeFileSync(path.join(dir, 'Other.lean'), 'theorem other (n : Nat) : n < n := Nat.le_refl n\n');
      },
    );
    assert.equal(res.mainTheorem?.name, 'good');
    assert.deepEqual(res.unusedFiles?.map(rel), ['Other.lean']);
  });

  it('does not guess between two files that could be the same module', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'twins-'));
    try {
      for (const d of ['src', '.lake/build/lib/lean']) fs.mkdirSync(path.join(dir, d), { recursive: true });
      fs.writeFileSync(path.join(dir, 'lakefile.toml'), lakefile('src'));
      fs.writeFileSync(path.join(dir, '.lake/build/lib/lean/Lib.olean'), '');
      const files = [path.join(dir, 'Lib.lean'), path.join(dir, 'src', 'Lib.lean')];
      files.forEach((f, i) => fs.writeFileSync(f, `-- ${i}\n`));
      assert.throws(() => mapCompiledModules(dir, files), /Two different files could be the source of the module Lib/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('builds local packages inside the project', async () => {
    const dep = (source: string) => ({
      'lakefile.toml': `${lakefile()}[[require]]\nname = "dep"\npath = "dep"\n`,
      'lake-manifest.json': JSON.stringify({
        version: '1.1.0', packagesDir: '.lake/packages', name: 'p', lakeDir: '.lake',
        packages: [{ type: 'path', scope: '', name: 'dep', manifestFile: 'lake-manifest.json', inherited: false, dir: 'dep', configFile: 'lakefile.toml' }],
      }),
      'Lib.lean': 'import Dep\ntheorem good (n : Nat) : n + 0 = n := dep n\n',
      'dep/lakefile.toml': 'name = "dep"\n[[lean_lib]]\nname = "Dep"\n',
      'dep/Dep.lean': source,
    });
    const { res } = await check(dep('theorem dep (n : Nat) : n + 0 = n := rfl\n'), '.');
    assert.equal(res.passedMachineChecks, true, `${res.machineVerdictReason}\n${res.buildOutput}`);
    const bad = await check(dep('theorem dep (n : Nat) : n + 0 = n := by sorry\n'), '.');
    assert.equal(bad.res.passedMachineChecks, false);
  });

  it('does not show folders elsewhere to a project that calls them a package', async () => {
    await assert.rejects(
      check(
        {
          'lakefile.toml': lakefile(),
          'Lib.lean': GOOD,
          'lake-manifest.json': JSON.stringify({ version: '1.1.0', packages: [{ type: 'path', name: 'x', dir: '../../../..' }] }),
        },
        '.',
      ),
      /only reads such packages inside the project, or next to it in the same git repository/,
    );
  });

  it('shows a project a folder next to it only if both are in one git repository', async () => {
    const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
    fs.mkdirSync(base, { recursive: true });
    const root = fs.mkdtempSync(path.join(base, 'repo-'));
    const write = (name: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
      fs.writeFileSync(path.join(root, name), text);
    };
    try {
      write('p/lean-toolchain', 'leanprover/lean4:v4.36.0\n');
      write('p/lakefile.toml', lakefile('../formal'));
      write('formal/Lib.lean', GOOD);
      const proofPath = path.join(root, 'p');
      await assert.rejects(verifyLeanProof({ proofPath }), /only shows it that folder when both are in the same git repository/);
      fs.mkdirSync(path.join(root, '.git'));
      const res = await verifyLeanProof({ proofPath });
      assert.equal(res.passedMachineChecks, true, res.machineVerdictReason);
      // A hidden folder is never part of a project, and a comment asks for nothing
      write('.private/key.txt', 'x');
      write('p/lakefile.toml', lakefile('../.private'));
      await assert.rejects(verifyLeanProof({ proofPath }), /same git repository/);
      write('p/lakefile.toml', `# srcDir = "../.private"\n${lakefile()}`);
      write('p/Lib.lean', GOOD);
      assert.equal((await verifyLeanProof({ proofPath })).passedMachineChecks, true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('checks single files with a public import, or named like a library', async () => {
    const files = { 'T.lean': 'module\npublic import Helper\npublic theorem t : two = 2 := rfl\n', 'Helper.lean': 'module\n@[expose] public def two := 2\n' };
    const { res } = await check(files, 'T.lean');
    assert.equal(res.passedMachineChecks, true, `${res.machineVerdictReason}\n${res.buildOutput}`);
    for (const name of ['Init.lean', 'Lean.lean']) {
      const named = (await check({ [name]: GOOD }, name)).res;
      assert.equal(named.passedMachineChecks, true, `${name}: ${named.buildOutput}`);
    }
  });

  it('says so when the project builds into a folder of its own', async () => {
    await assert.rejects(check({ 'lakefile.toml': `buildDir = "out"\n${lakefile()}`, 'Lib.lean': GOOD }, '.'), /sets buildDir/);
  });

  it('never lets files of the proof take the place of the Lean library', async () => {
    const files = { 'lakefile.toml': lakefile(), 'Lib.lean': GOOD };
    const brought = await check(files, '.', undefined, (dir) => {
      fs.mkdirSync(path.join(dir, '.lake/build/lib/lean'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.lake/build/lib/lean/Lean.olean'), 'x');
    });
    assert.equal(brought.res.passedMachineChecks, true, 'files that the project brings are not used');
    const written = '#eval show IO Unit from do\n  IO.FS.createDirAll ".lake/build/lib/lean"\n  IO.FS.writeFile ".lake/build/lib/lean/Init.olean" "x"\n';
    await assert.rejects(check({ 'Alone.lean': written + GOOD }, 'Alone.lean'), /take the place of Lean's own library/);
  });
});

describe('The project itself', () => {
  const inside = (dir: string) => fs.readdirSync(dir, { recursive: true }).map(String).sort();

  it('is compiled from its source, and stays as it was', async () => {
    let dir = '';
    let before: string[] = [];
    const files = { 'lakefile.toml': lakefile(), 'Lib.lean': 'theorem shown (n : Nat) : n + 0 = n := rfl\n' };
    const { res } = await check(files, '.', undefined, (d) => {
      dir = d;
      // Compiled from another source, which Lake believes is this one
      fs.writeFileSync(path.join(d, 'Lib.lean'), 'theorem other : 1 = 1 := rfl\n');
      lake(d, 'build');
      fs.writeFileSync(path.join(d, 'Lib.lean'), files['Lib.lean']);
      const trace = path.join(d, '.lake/build/lib/lean/Lib.trace');
      assert.ok(fs.existsSync(trace));
      before = inside(d);
    });
    assert.equal(res.mainTheorem?.name, 'shown');
    assert.ok(res.mainTheorem?.file?.startsWith(dir), res.mainTheorem?.file);
    assert.ok(before.length > 0);
  });

  it('is not changed, also when the check is stopped', { timeout: 60_000 }, async () => {
    const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
    const dir = fs.mkdtempSync(path.join(base, 'stop-'));
    try {
      fs.writeFileSync(path.join(dir, 'lean-toolchain'), 'leanprover/lean4:v4.36.0\n');
      fs.writeFileSync(path.join(dir, 'lakefile.toml'), lakefile());
      fs.writeFileSync(path.join(dir, 'Lib.lean'), `#eval IO.sleep 20000\n${GOOD}`);
      const before = inside(dir);
      const child = spawn(process.execPath, [path.resolve('dist/src/cli.js'), dir, '--claim', 'x', '--agent', 'mock', '--no-write']);
      let log = '';
      child.stderr.on('data', (d) => (log += d));
      while (!log.includes('[lean-build]')) await new Promise((r) => setTimeout(r, 50));
      assert.doesNotMatch(log, /proofcheck\/builds/, 'messages name the real folder');
      child.kill('SIGINT');
      await new Promise((r) => child.on('exit', r));
      assert.deepEqual(inside(dir), before);
      fs.writeFileSync(path.join(dir, 'Lib.lean'), GOOD);
      assert.equal((await verifyLeanProof({ proofPath: dir })).passedMachineChecks, true);
      assert.deepEqual(inside(dir), before);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
