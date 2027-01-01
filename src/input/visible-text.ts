import fs from 'node:fs';
import path from 'node:path';

/**
 * The reviewers must read what a reader of the finished document sees: not the comments in
 * its source, and not less than the whole text either.
 */
export interface VisibleText {
  text: string;
  /** Parts a reader sees and the reviewers do not. Such a proof never gets a pass. */
  missing: string[];
}

/** Blocks and commands that show a % sign as it is, escaped characters, then comments. */
const LATEX_PERCENT =
  /\\begin\{(verbatim\*?|Verbatim|lstlisting|minted)\}[\s\S]*?\\end\{\1\}|\\(?:verb|lstinline)\*?([^A-Za-z\s*{])[^\n]*?\2|\\(?:url|href|nolinkurl|path)\s*\{[^{}]*\}|\\[\s\S]|%[^\n]*\n?[ \t]*/g;

function withoutLatexComments(source: string): string {
  return source.replace(LATEX_PERCENT, (m) => (m.startsWith('%') ? '' : m));
}

/** Without \iffalse ... \fi, up to an \else that belongs to it. */
function withoutIfFalse(source: string): string {
  const start = source.search(/\\iffalse(?![A-Za-z])/);
  if (start === -1) return source;
  const token = /\\(if(?!f(?![A-Za-z]))[A-Za-z@]*|else|fi)(?![A-Za-z@])/g;
  token.lastIndex = start + '\\iffalse'.length;
  let depth = 1;
  let end = -1;
  let elseAt = -1;
  for (let m = token.exec(source); m; m = token.exec(source)) {
    if (m[1] === 'fi') {
      depth--;
      if (depth === 0) {
        end = m.index;
        break;
      }
    } else if (m[1] === 'else') {
      if (depth === 1 && elseAt === -1) elseAt = m.index;
    } else if (m[1] !== 'ifthenelse') depth++;
  }
  // Never closed: TeX would stop with an error. Leave it for the reviewers to see.
  if (end === -1) return source;
  const shown = elseAt === -1 ? '' : source.slice(elseAt + '\\else'.length, end);
  return withoutIfFalse(source.slice(0, start) + shown + source.slice(end + '\\fi'.length));
}

const MAX_FILES = 200;

export function visibleLatex(source: string, folder: string | null): VisibleText {
  const missing: string[] = [];
  let files = 0;

  const read = (text: string, depth: number): string => {
    let out = withoutLatexComments(text);
    // With these commands the document itself decides what counts as hidden
    const changed = out.match(
      /\\(?:re)?newenvironment\*?\s*\{comment\}|\\includecomment\s*\{|\\(?:let|def|edef|gdef|xdef|renewcommand\*?|providecommand\*?)\s*\{?\s*\\(?:iffalse|fi|else|input|include|begin|end)(?![A-Za-z])|\\catcode/,
    );
    if (changed) missing.push(`it changes how LaTeX reads the text (${changed[0].replace(/\s+/g, ' ')})`);
    out = withoutIfFalse(out).replace(/\\begin\{comment\}[\s\S]*?\\end\{comment\}/g, '');
    const end = out.indexOf('\\end{document}');
    if (end !== -1) out = out.slice(0, end);

    out = out.replace(/\\(?:input|include|subfile)\s*(?:\{([^{}]*)\}|(?![A-Za-z{])([^\s\\{}]+))/g, (all, braced?: string, bare?: string) => {
      const name = (braced ?? bare ?? '').trim().replace(/^"|"$/g, '');
      const content = depth < 8 && files < MAX_FILES ? readNear(folder, name) : null;
      if (content === null) {
        missing.push(`the file ${name || '(no name)'} that it includes`);
        return all;
      }
      files++;
      return `\n${read(content, depth + 1)}\n`;
    });
    for (const m of out.matchAll(/\\(?:import|subimport|includepdf|verbatiminput|lstinputlisting)\b[^\n]{0,80}/g)) {
      missing.push(`the file in ${m[0].trim()}`);
    }
    return out.replace(/\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g, (_, name: string) => `[a picture, ${name.trim()}, that the reviewers cannot see]`);
  };

  const text = read(source, 0);
  return { text, missing: Array.from(new Set(missing)) };
}

/** A file next to the proof, never one outside its folder. */
function readNear(folder: string | null, name: string): string | null {
  if (!folder || !name) return null;
  const root = fs.realpathSync(folder);
  for (const candidate of [`${name}.tex`, name]) {
    try {
      const file = fs.realpathSync(path.resolve(root, candidate));
      if (file.startsWith(root + path.sep) && fs.statSync(file).isFile() && /\.(?:tex|ltx|sty|cls|txt|def|cfg)$/i.test(file)) {
        return fs.readFileSync(file, 'utf8');
      }
    } catch {
      // not there
    }
  }
  return null;
}

/** Markdown without <!-- comments -->, except inside code, where a reader sees them. */
export function visibleMarkdown(source: string): VisibleText {
  const text = source.replace(/^(`{3,}|~{3,})[\s\S]*?^\1|(`+)[\s\S]*?\2|<!--[\s\S]*?-->/gm, (m) => (m.startsWith('<!--') ? '' : m));
  return { text, missing: [] };
}
