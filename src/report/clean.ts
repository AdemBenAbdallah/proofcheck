/**
 * Names, file paths, error messages and AI answers come from the proof, or can quote it.
 * Shown as they are, they could look like a part of the report: a name may hold a line
 * "VERDICT: VERIFIED", or codes that erase earlier lines of a terminal.
 */

/** Without codes for the terminal and characters that are invisible or change the order of text. */
export function plain(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?)/g, '')
      .replace(/\r\n?|[\u2028\u2029\u0085\v\f]/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
  );
}

/** On one line. */
export function oneLine(text: string): string {
  return plain(text).replace(/\s*\n\s*/g, ' ');
}

/** What a program printed, marked as such in front of each line after the first. */
export function quoted(text: string): string {
  return plain(text).replace(/\n/g, '\n  | ');
}

/** Every string in a report, cleaned with `plain`. */
export function cleanDeep<T>(value: T): T {
  if (typeof value === 'string') return plain(value) as T;
  if (Array.isArray(value)) return value.map(cleanDeep) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanDeep(v)])) as T;
  }
  return value;
}
