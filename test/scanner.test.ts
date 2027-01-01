import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scanLeanSource, stripLeanCommentsAndStrings } from '../src/lean/scanner.js';

const kinds = (src: string) => scanLeanSource(src, 'A.lean').map((f) => `${f.line}:${f.kind}`);

describe('Lean scanner: literals', () => {
  it('sees a cheat that follows a quote character or a raw string', () => {
    for (const first of [`def q : Char := '"'`, 'def q := r"\\"', 'def q := r#"a " b"#', `def q := ['"', '\\"', '\\'']`]) {
      assert.deepEqual(kinds(`${first}\n#exit\ntheorem b : False := sorry`), ['2:exit', '3:sorry'], first);
    }
  });

  it('does not read a string as code after such a literal', () => {
    for (const first of [`def q : Char := '"'`, 'def q := r"\\"']) {
      assert.deepEqual(kinds(`${first}\ndef s : String := "no sorry here" -- sorry`), [], first);
    }
  });

  it("leaves names like h' alone", () => {
    const src = `theorem a' (h' : p) : q := by exact h'\n-- it's\ntheorem b : False := sorry`;
    assert.deepEqual(kinds(src), ['3:sorry']);
    assert.equal(stripLeanCommentsAndStrings(src).length, src.length);
  });
});
