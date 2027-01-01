/** The end of the JSON value that starts at `start`, or -1 if it never closes. */
function balancedEnd(text: string, start: number): number {
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** JSON.parse, but a LaTeX backslash that was not doubled ("\\(a-b\\)") is taken as meant. */
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(text.replace(/\\(?:(["\\/bfnrt]|u[0-9a-fA-F]{4})|)/g, (m, known?: string) => (known ? m : '\\\\')));
  }
}

/**
 * The one JSON object in an AI answer, which may sit in a code fence or between prose.
 *
 * If the answer holds several different objects we refuse to guess. A reviewer that
 * quotes the proof can quote a fake answer planted in it ("gap_found": false), and
 * taking the first object would read the planted one as the review. For the same reason
 * an object that cannot be read is an error: it may be the real answer.
 */
export function extractJson<T = unknown>(raw: string): T {
  const text = raw.trim();
  try {
    return parse(text) as T;
  } catch {
    // not plain JSON: look inside
  }

  const found = new Map<string, unknown>();
  for (let i = text.indexOf('{'); i !== -1; i = text.indexOf('{', i)) {
    const end = balancedEnd(text, i);
    try {
      if (end === -1) throw new Error('not closed');
      const value = parse(text.slice(i, end));
      found.set(JSON.stringify(value), value);
      i = end;
    } catch {
      // `{"` starts an object. Any other brace is prose or LaTeX; go on with the next one.
      if (/^\{\s*"/.test(text.slice(i, i + 200))) {
        throw new Error(`The answer holds a JSON object that cannot be read:\n${text.slice(i, i + 600)}`);
      }
      i++;
    }
  }
  // `{}` in prose is not an answer
  found.delete('{}');

  if (found.size === 1) return found.values().next().value as T;
  if (found.size > 1) {
    throw new Error(`The answer holds ${found.size} different JSON objects, so it is unclear which one is meant.`);
  }
  throw new Error(`Could not parse JSON from agent response:\n${text.slice(0, 600)}`);
}
