import fs from 'node:fs';
import path from 'node:path';
import type { StaticFlag } from '../types.js';

export const STANDARD_MATH_NAMES = new Set([
  'Prime',
  'IsPrime',
  'Even',
  'Odd',
  'Coprime',
  'Divisible',
  'Nat',
  'Int',
  'Rat',
  'Real',
  'Complex',
  'Eq',
  'Ne',
  'LT',
  'LE',
  'GT',
  'GE',
  'True',
  'False',
  'And',
  'Or',
  'Not',
  'Exists',
  'Finset',
  'Set',
  'List',
  'Continuous',
  'Differentiable',
  'Irrational',
  'Infinite',
  'Finite',
  'Injective',
  'Surjective',
  'Bijective',
  'Monotone',
  'Convex',
  'Group',
  'Ring',
  'Field',
  'VectorSpace',
  'MetricSpace',
  'TopologicalSpace',
]);

const STANDARD_TYPECLASSES = new Set([
  'LT',
  'LE',
  'Add',
  'Sub',
  'Mul',
  'Div',
  'Mod',
  'Pow',
  'BEq',
  'Decidable',
  'DecidableEq',
  'DecidableRel',
  'Inhabited',
  'Nonempty',
  'OfNat',
  'Zero',
  'One',
  'HAdd',
  'HSub',
  'HMul',
  'HDiv',
  'HMod',
  'HPow',
  'Membership',
  'HasSubset',
]);

/** Length of the character literal at `i` ('"', '\\n', '\\u{1F600}'), or 0 if it is not one. */
function charLiteralLength(chars: string[], i: number): number {
  // In `h'` and `foo'.bar` the quote belongs to the name
  if (i > 0 && /[\p{L}\p{N}_'!?₀-₉]/u.test(chars[i - 1])) return 0;
  if (chars[i + 1] === '\\') {
    for (let j = i + 3; j < Math.min(chars.length, i + 12); j++) if (chars[j] === "'") return j - i + 1;
    return 0;
  }
  return chars[i + 2] === "'" && chars[i + 1] !== '\n' ? 3 : 0;
}

/** Length of the raw string at `i` (r"...", r#"..."#), or 0 if it is not one. */
function rawStringLength(chars: string[], i: number): number {
  if (i > 0 && /[\p{L}\p{N}_'!?.]/u.test(chars[i - 1])) return 0;
  let hashes = 0;
  while (chars[i + 1 + hashes] === '#') hashes++;
  if (chars[i + 1 + hashes] !== '"') return 0;
  for (let j = i + 2 + hashes; j < chars.length; j++) {
    if (chars[j] !== '"') continue;
    let closing = 0;
    while (closing < hashes && chars[j + 1 + closing] === '#') closing++;
    if (closing === hashes) return j + hashes - i + 1;
  }
  return chars.length - i;
}

/**
 * Strip Lean comments (`-- ...` and nested `/- ... -/`), character and string literals
 * while preserving exact line breaks and character positions so line numbers match 1:1.
 */
export function stripLeanCommentsAndStrings(source: string, keepStrings = false): string {
  const chars = Array.from(source);
  const out: string[] = [];
  let i = 0;
  let blockDepth = 0;
  let inLineComment = false;
  let inString = false;

  while (i < chars.length) {
    const ch = chars[i];
    const next = i + 1 < chars.length ? chars[i + 1] : '';

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out.push('\n');
      } else {
        out.push(' ');
      }
      i++;
      continue;
    }

    if (blockDepth > 0) {
      if (ch === '/' && next === '-') {
        blockDepth++;
        out.push(' ', ' ');
        i += 2;
        continue;
      }
      if (ch === '-' && next === '/') {
        blockDepth--;
        out.push(' ', ' ');
        i += 2;
        continue;
      }
      out.push(ch === '\n' ? '\n' : ' ');
      i++;
      continue;
    }

    if (inString) {
      if (ch === '\\' && i + 1 < chars.length) {
        out.push(...(keepStrings && next !== '\n' ? [ch, next] : [' ', next === '\n' ? '\n' : ' ']));
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out.push('"');
        i++;
        continue;
      }
      out.push(ch === '\n' || keepStrings ? ch : ' ');
      i++;
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      out.push(' ', ' ');
      i += 2;
      continue;
    }

    if (ch === '/' && next === '-') {
      blockDepth = 1;
      out.push(' ', ' ');
      i += 2;
      continue;
    }

    // A quote inside '"' or r"\" must not open a string: everything after it would be
    // hidden from the scan, or text inside later strings would be read as code.
    const literal =
      ch === "'" ? charLiteralLength(chars, i) : ch === 'r' ? rawStringLength(chars, i) : 0;
    if (literal > 0) {
      for (let j = i; j < i + literal; j++) out.push(chars[j] === '\n' ? '\n' : ' ');
      i += literal;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out.push('"');
      i++;
      continue;
    }

    out.push(ch);
    i++;
  }

  return out.join('');
}

/**
 * A source line as the AI judges may see it: no comments, and no long text in quotes. Both
 * are places to write to the judges. A notation needs only a short symbol.
 */
function codeForJudges(line: string): string {
  return line
    .replace(/"(?:[^"\\]|\\.)*"?/g, (text) => (text.length > 20 ? '"(long text)"' : text))
    .replace(/«[^»]*»?/g, (name) => (name.length > 40 ? '«(long name)»' : name))
    .trim()
    .slice(0, 200);
}

export function scanLeanSource(source: string, filePath: string): StaticFlag[] {
  // `«name»` is the same identifier as `name`; drop the quotes so `debug.«skipKernelTC»`
  // or `«sorry»`-style spellings cannot dodge the patterns below.
  const cleaned = stripLeanCommentsAndStrings(source).replace(/[«»]/g, '');
  const rawLines = source.split(/\r?\n/);
  const cleanLines = cleaned.split(/\r?\n/);
  const flags: StaticFlag[] = [];
  const withStrings = stripLeanCommentsAndStrings(source, true).split(/\r?\n/);

  for (let idx = 0; idx < cleanLines.length; idx++) {
    const lineNum = idx + 1;
    const line = cleanLines[idx];
    const snippet = (rawLines[idx] ?? '').trim();

    if (/\bsorry\b/.test(line) || /\bsorryAx\b/.test(line)) {
      flags.push({
        kind: 'sorry',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Uses `sorry` / `sorryAx`, leaving a proof obligation unproven.',
      });
    }

    if (/\badmit\b/.test(line)) {
      flags.push({
        kind: 'admit',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Uses `admit`, which closes a goal without proving it.',
      });
    }

    if (/^\s*(?:@\[[^\]]*\]\s*)*(?:(?:private|protected|noncomputable|unsafe|partial|nonrec|public|meta)\s+)*axiom\b/.test(line)) {
      flags.push({
        kind: 'axiom',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Declares a custom `axiom` outside the trusted Lean foundations.',
      });
    }

    if (/\bnative_decide\b/.test(line)) {
      flags.push({
        kind: 'native_decide',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Uses `native_decide`, which trusts the unverified compiler/runtime instead of the Lean kernel.',
      });
    }

    if (/\bimplemented_by\b/.test(line)) {
      flags.push({
        kind: 'implemented_by',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Uses `implemented_by`, which can replace a function body at runtime with unverified code.',
      });
    }

    if (/@\[[^\]]*\bextern\b/.test(line) || /\battribute\s*\[[^\]]*\bextern\b/.test(line)) {
      flags.push({
        kind: 'extern',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Uses `@[extern]`, binding to external unverified foreign code.',
      });
    }

    if (/^\s*(?:private\s+|protected\s+|noncomputable\s+)*unsafe\b/.test(line)) {
      flags.push({
        kind: 'unsafe',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Declares `unsafe` code, which bypasses Lean kernel soundness checks.',
      });
    }

    if (/\bdebug\.skipKernelTC\b/.test(line)) {
      flags.push({
        kind: 'skip_kernel_tc',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: 'Sets `debug.skipKernelTC`, disabling the Lean kernel typechecker!',
      });
    }

    if (
      /^\s*(?:(?:local|scoped|private)\s+)*(?:macro_rules|macro|notation|syntax|elab_rules|elab|infixl|infixr|infix|prefix|postfix)\b/.test(
        line,
      )
    ) {
      flags.push({
        kind: 'macro_or_notation',
        severity: 'suspicious',
        file: filePath,
        line: lineNum,
        snippet,
        message:
          'Defines a custom macro, syntax, elab, or notation rule that could alter the surface meaning of theorem statements.',
      });
    }

    // Attributes in front (`@[simp, reducible] def ...`) must not hide a declaration
    const declLine = line.replace(/^(\s*)(?:@\[[^\]]*\]\s*)+/, '$1');
    const header = [line, ...cleanLines.slice(idx + 1, idx + 6)]
      .join(' ')
      .split(/:=|\bwhere\b/)[0];
    const instAttr = /@\[[^\]]*\binstance\b[^\]]*\]/.test(line);
    const instMatch = (instAttr ? declLine.replace(/^\s*/, ' instance ') : declLine).match(
      /^\s*(?:(?:local|scoped|private|protected|noncomputable)\s+)*(?:instance|attribute\s*\[[^\]]*instance[^\]]*\])\b(.*)/,
    );
    if (instMatch) {
      const isLocal = /\b(?:local|scoped)\s+instance\b/.test(line);
      // the class may be on a later line than the `instance` keyword
      const rest = header;
      const overridesStd = Array.from(STANDARD_TYPECLASSES).some((cls) =>
        new RegExp(`\\b${cls}\\b`).test(rest),
      );
      if (isLocal || overridesStd) {
        flags.push({
          kind: 'local_instance',
          severity: 'suspicious',
          file: filePath,
          line: lineNum,
          snippet,
          message: isLocal
            ? 'Declares a `local`/`scoped` typeclass instance that can silently change operators or decidability.'
            : 'Declares a custom typeclass instance for a standard mathematical class.',
        });
      }
    }

    const defMatch = declLine.match(
      /^\s*(?:(?:private|protected|noncomputable|abbrev|reducible|semireducible)\s+)*(?:def|abbrev|structure|inductive|class)\s+([A-Za-z_][A-Za-z0-9_.']*)/,
    );
    if (defMatch) {
      const fullName = defMatch[1];
      const baseName = fullName.split('.').pop() ?? fullName;
      if (STANDARD_MATH_NAMES.has(fullName) || STANDARD_MATH_NAMES.has(baseName)) {
        flags.push({
          kind: 'shadowed_def',
          severity: 'suspicious',
          file: filePath,
          line: lineNum,
          snippet,
          message: `Defines \`${fullName}\`, which shadows or redefines a standard mathematical concept.`,
        });
      }
    }

    if (/^\s*#exit\b/.test(line)) {
      flags.push({
        kind: 'exit',
        severity: 'fatal',
        file: filePath,
        line: lineNum,
        snippet,
        message: '`#exit` makes Lean skip the rest of the file, so part of it was never checked.',
      });
    }

    if (/^\s*(?:#eval|#exec|run_cmd|run_elab|run_meta|initialize|builtin_initialize)\b/.test(line)) {
      flags.push({
        kind: 'runs_code',
        severity: 'suspicious',
        file: filePath,
        line: lineNum,
        snippet,
        message:
          'Runs code while the file is built. proofcheck builds inside a sandbox; this code can still change what the file declares.',
      });
    }
  }

  for (const f of flags) f.code = codeForJudges(withStrings[f.line - 1] ?? '');
  return flags;
}

/**
 * Recursively collect all `.lean` files belonging to a project (excluding `.lake`, `node_modules`, `.git`).
 */
export function collectProjectLeanFiles(rootDir: string): string[] {
  const results: string[] = [];
  const skipDirs = new Set(['.lake', 'node_modules', '.git']);

  function walk(dir: string) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
      } else if (entry.isFile() && entry.name.endsWith('.lean')) {
        if (entry.name === 'lakefile.lean') continue;
        results.push(path.join(dir, entry.name));
      }
    }
  }

  walk(rootDir);
  results.sort();
  return results;
}

/** Declared names of a file and the line of the first declaration with each name. */
function declarationLines(source: string): Map<string, number> {
  const cleaned = stripLeanCommentsAndStrings(source);
  const lines = new Map<string, number>();
  const part = "(?:«[^»]*»|[^\\s.«»:(){}\\[\\]⦃⦄,;=@]+)";
  const declaration = new RegExp(
    `\\b(?:theorem|lemma|def|abbrev|structure|inductive|axiom|opaque|instance)\\s+(?:_root_\\.)?(${part}(?:\\.${part})*)`,
    'gu',
  );
  let line = 1;
  let at = 0;
  for (const m of cleaned.matchAll(declaration)) {
    const end = m.index + m[0].length;
    for (; at < end; at++) if (cleaned[at] === '\n') line++;
    if (!lines.has(m[1])) lines.set(m[1], line);
  }
  return lines;
}

/** The last file looked up: a long file holds thousands of declarations. */
let lastIndex: { source: string; lines: Map<string, number> } | undefined;

/**
 * Line where the source declares a name. Inside `namespace A`, the theorem `A.B.foo` may be
 * written as `A.B.foo`, `B.foo` or `foo`.
 */
export function findDeclarationLine(filePath: string, declName: string): number | undefined {
  let source: string;
  try {
    source = fs.readFileSync(filePath, 'utf8');
  } catch {
    return undefined;
  }
  if (lastIndex?.source !== source) lastIndex = { source, lines: declarationLines(source) };
  const parts = declName.match(/«[^»]*»|[^.«»]+/g) ?? [];
  for (let i = 0; i < parts.length; i++) {
    const line = lastIndex.lines.get(parts.slice(i).join('.'));
    if (line !== undefined) return line;
  }
  return undefined;
}
