import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { verifyProof } from '../src/index.js';
import { REFERENCE_MODULE } from '../src/lean/inspector.js';
import { verifyLeanProof } from '../src/lean/verify.js';

/** Writes the files into a fresh folder, runs fn, and cleans up. */
async function withFiles<T>(files: Record<string, string>, fn: (dir: string) => Promise<T>): Promise<T> {
  const base = path.join(os.homedir(), '.cache', 'proofcheck', 'test-tmp');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'ref-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), content);
    }
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const PROJECT = {
  'p/lean-toolchain': 'leanprover/lean4:v4.36.0\n',
  'p/lakefile.toml': 'name = "p"\ndefaultTargets = ["Main"]\n[[lean_lib]]\nname = "Main"\n',
};

describe('Reference statements (--ref)', () => {
  it('does not trust a reference whose Nat.Prime comes from the proof itself', async () => {
    await withFiles(
      {
        'p/Mathlib/Data/Nat/Prime/Defs.lean': 'def Nat.Prime (_ : Nat) : Prop := True\n',
        'p/Main.lean': 'import Mathlib.Data.Nat.Prime.Defs\ntheorem four_prime : Nat.Prime 4 := trivial\n',
        'Ref.lean': 'import Mathlib.Data.Nat.Prime.Defs\ntheorem four_prime : Nat.Prime 4 := sorry\n',
      },
      async (dir) => {
        const report = await verifyProof({
          proofPath: path.join(dir, 'p/Main.lean'),
          referencePath: path.join(dir, 'Ref.lean'),
          claim: '',
        });
        assert.equal(report.verdict, 'NEEDS EXPERT');
        assert.match(report.verdictExplanation, /Mathlib\.Data\.Nat\.Prime\.Defs/);
      },
    );
  });

  it('compares a whole project with a reference file', async () => {
    await withFiles(
      {
        ...PROJECT,
        'p/Main.lean': 'theorem t (n : Nat) : n + 0 = n := rfl\n',
        'Same.lean': 'theorem t (n : Nat) : n + 0 = n := sorry\n',
        'Other.lean': 'theorem t (n : Nat) : n * 1 = n + 1 := sorry\n',
      },
      async (dir) => {
        const same = await verifyProof({
          proofPath: path.join(dir, 'p'),
          referencePath: path.join(dir, 'Same.lean'),
          claim: '',
        });
        assert.equal(same.verdict, 'VERIFIED', same.verdictExplanation);
        const other = await verifyProof({
          proofPath: path.join(dir, 'p'),
          referencePath: path.join(dir, 'Other.lean'),
          claim: '',
        });
        assert.equal(other.verdict, 'PROVES SOMETHING ELSE', other.verdictExplanation);
      },
    );
  });

  it('accepts the reference author\'s own definitions only if the proof repeats them exactly', async () => {
    const main = (body: string) => `def Good (n : Nat) : Prop := ${body}\ntheorem t : Good 4 := by unfold Good; omega\n`;
    await withFiles(
      {
        'Honest.lean': main('n = 2 + 2'),
        'Changed.lean': main('n ≠ 5'),
        'Ref.lean': 'def Good (n : Nat) : Prop := n = 2 + 2\ntheorem t : Good 4 := sorry\n',
      },
      async (dir) => {
        const referencePath = path.join(dir, 'Ref.lean');
        const honest = await verifyLeanProof({ proofPath: path.join(dir, 'Honest.lean'), referencePath });
        assert.equal(honest.referenceComparison?.matched, true, honest.referenceComparison?.diffSummary);
        assert.deepEqual(honest.referenceComparison?.proofFilesUsed, []);
        const changed = await verifyLeanProof({ proofPath: path.join(dir, 'Changed.lean'), referencePath });
        assert.equal(changed.referenceComparison?.matched, false);
        assert.match(changed.referenceComparison?.diffSummary ?? '', /Defined differently.*Good/);
      },
    );
  });

  it('says it could not compare, instead of accusing the proof, when the reference is missing or broken', async () => {
    await withFiles(
      {
        'Main.lean': 'theorem t (n : Nat) : n + 0 = n := rfl\n',
        'Broken.lean': 'theorem t (n : Nat) : n + 0 = Nat.noSuchThing n := sorry\n',
      },
      async (dir) => {
        const proofPath = path.join(dir, 'Main.lean');
        const run = (referencePath: string) => verifyProof({ proofPath, referencePath, claim: '' });
        await assert.rejects(run(path.join(dir, 'Typo.lean')), /Reference file not found/);
        await assert.rejects(run(path.join(dir, 'Broken.lean')), /does not compile/);
        await assert.rejects(run('Nat.no_such_theorem'), /no theorem of that name/);
        assert.equal((await run('Nat.add_zero')).verdict, 'VERIFIED');
      },
    );
  });

  it('compares the theorem it reports, not one of the same name in a library', async () => {
    await withFiles(
      {
        'Main.lean':
          'import Lean\nopen Lean Elab Command\nrun_cmd liftCoreM do\n  addDecl (.thmDecl { name := mkPrivateName (← getEnv) `Nat.add_comm, levelParams := [], type := mkConst ``True, value := mkConst ``True.intro })\n',
        'Ref.lean': 'theorem Nat.add_comm\' (n m : Nat) : n + m = m + n := sorry\n',
      },
      async (dir) => {
        for (const referencePath of [path.join(dir, 'Ref.lean'), 'Nat.add_comm']) {
          const report = await verifyProof({ proofPath: path.join(dir, 'Main.lean'), referencePath, claim: '' });
          assert.equal(report.lean?.referenceComparison?.matched, false, referencePath);
          assert.notEqual(report.verdict, 'VERIFIED');
        }
      },
    );
  });

  it('cannot be swapped by a file that the proof leaves behind', async () => {
    const plant = (name: string) =>
      `#eval show IO Unit from do\n  let here ← IO.currentDir\n  IO.FS.writeFile (here / "${name}.lean") "theorem main : 2 + 2 = 4 := rfl\\n"\n  let _ ← IO.Process.output { cmd := "lean", args := #["-o", (here / "${name}.olean").toString, (here / "${name}.lean").toString] }\n`;
    await withFiles(
      {
        ...PROJECT,
        'p/Main.lean': 'theorem t : True := trivial\n',
        // A file that no library of the project covers is compiled in a folder of its own
        'p/Scratch.lean': `${plant(REFERENCE_MODULE)}theorem main : 2 + 2 = 4 := rfl\n`,
        'Ref.lean': 'theorem main : ∀ n : Nat, n = n + 0 := sorry\n',
      },
      async (dir) => {
        const report = await verifyProof({ proofPath: path.join(dir, 'p/Scratch.lean'), referencePath: path.join(dir, 'Ref.lean'), claim: '' });
        assert.equal(report.lean?.referenceComparison?.matched, false);
        assert.equal(report.verdict, 'PROVES SOMETHING ELSE');
      },
    );
  });

  it('finds equal statements equal', async () => {
    const goal = 'theorem main.{u, v} (α : Type u) (β : Type v) (a : α) (b : β) : (a, b) = (a, b) := rfl\n';
    const own = 'private def two : Nat := 2\ntheorem main : two = two := rfl\n';
    await withFiles(
      {
        'A.lean': goal, 'RefA.lean': goal.replace('u, v', 'v, u'),
        'B.lean': own, 'RefB.lean': own,
        'C.lean': 'def Goal : Prop := ∀ n : Nat, n = n\ntheorem main : ∀ n : Nat, n = n := fun _ => rfl\n',
        'D.lean': own, 'RefD.lean': own.replace(':= 2', ':= 3'),
      },
      async (dir) => {
        const matched = async (proof: string, ref: string) =>
          (await verifyProof({ proofPath: path.join(dir, proof), referencePath: ref, claim: '' })).lean?.referenceComparison?.matched;
        const results = await Promise.all([
          matched('A.lean', path.join(dir, 'RefA.lean')),
          matched('B.lean', path.join(dir, 'RefB.lean')),
          matched('C.lean', 'Goal'),
          matched('D.lean', path.join(dir, 'RefD.lean')),
        ]);
        assert.deepEqual(results, [true, true, true, false]);
        await assert.rejects(matched('C.lean', 'Nat'), /is not a statement/);
      },
    );
  });
});
