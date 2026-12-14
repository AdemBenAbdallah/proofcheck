/**
 * Robustly extracts a JSON object or array from an LLM response that may
 * include Markdown code fences or leading/trailing prose.
 */
export function extractJson<T = unknown>(raw: string): T {
  const trimmed = raw.trim();

  // 1. Direct parse
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // continue
  }

  // 2. Markdown ```json ... ``` or ``` ... ``` block
  const fenceMatches = Array.from(
    trimmed.matchAll(/```(?:json)?\s*\n?([\s\S]*?)```/gi),
  );
  for (const m of fenceMatches) {
    try {
      return JSON.parse(m[1].trim()) as T;
    } catch {
      // try next fence
    }
  }

  // 3. Balanced brace/bracket extraction
  const firstObj = trimmed.indexOf('{');
  const firstArr = trimmed.indexOf('[');
  let start = -1;
  let openChar = '{';
  let closeChar = '}';

  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    start = firstObj;
    openChar = '{';
    closeChar = '}';
  } else if (firstArr !== -1) {
    start = firstArr;
    openChar = '[';
    closeChar = ']';
  }

  if (start !== -1) {
    let depth = 0;
    let inStr = false;
    let escape = false;
    for (let i = start; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (inStr) {
        if (escape) {
          escape = false;
        } else if (ch === '\\') {
          escape = true;
        } else if (ch === '"') {
          inStr = false;
        }
        continue;
      }
      if (ch === '"') {
        inStr = true;
      } else if (ch === openChar) {
        depth++;
      } else if (ch === closeChar) {
        depth--;
        if (depth === 0) {
          const candidate = trimmed.slice(start, i + 1);
          return JSON.parse(candidate) as T;
        }
      }
    }
  }

  throw new Error(
    `Could not parse JSON from agent response:\n${trimmed.slice(0, 600)}`,
  );
}
