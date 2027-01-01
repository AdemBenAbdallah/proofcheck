import fs from 'node:fs';
import path from 'node:path';
import type { ProofKind } from '../types.js';
import { runProcess, whichBinary } from '../lean/toolchain.js';
import { runUntrusted, sandboxStatus } from '../sandbox.js';
import { visibleLatex, visibleMarkdown, type VisibleText } from './visible-text.js';
import { downloadPublicInputUrl, isHttpUrl } from './url-fetch.js';

export interface LoadedProofInput {
  originalSource: string;
  localPath: string;
  kind: ProofKind;
  textContent?: string;
  /** What a reader sees and the reviewers do not: never a pass */
  missing?: string[];
  /** Limits of reading this kind of file */
  notes?: string[];
  cleanup: () => void;
}

function isLeanProjectDir(p: string): boolean {
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) return false;
  return (
    fs.existsSync(path.join(p, 'lakefile.toml')) ||
    fs.existsSync(path.join(p, 'lakefile.lean'))
  );
}

async function extractPdfText(pdfPath: string): Promise<string> {
  const head = Buffer.alloc(5);
  const fd = fs.openSync(pdfPath, 'r');
  try {
    fs.readSync(fd, head, 0, 5, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.toString('latin1') !== '%PDF-') {
    throw new Error(
      `${path.basename(pdfPath)} is named .pdf but is not a PDF file. Rename it to its real type (.md, .tex, .txt) so it is read as the text a human sees.`,
    );
  }
  const pdftotext = whichBinary('pdftotext');
  if (pdftotext) {
    // A PDF from a stranger can attack the program that reads it, so sandbox that when we can
    const args = ['-layout', pdfPath, '-'];
    const res =
      sandboxStatus().kind === 'bwrap'
        ? await runUntrusted(pdftotext, args, { timeoutMs: 30_000, readable: [pdfPath] })
        : await runProcess(pdftotext, args, { timeoutMs: 30_000 });
    if (res.code === 0 && res.stdout.trim().length > 0) {
      return res.stdout.trim();
    }
  }
  // No home-made PDF parsing: a crude parser can be shown different text than a
  // human sees. Without pdftotext we refuse.
  throw new Error(
    'Could not extract text from PDF. Install `pdftotext` (poppler-utils) for reliable PDF reading.',
  );
}

export async function loadProofInput(
  proofPath: string,
  options: { allowUrlFetch?: boolean } = {},
): Promise<LoadedProofInput> {
  let localPath = proofPath;
  let cleanupDir: string | null = null;

  if (isHttpUrl(proofPath)) {
    if (options.allowUrlFetch === false) {
      throw new Error(
        'URL input disabled (--no-fetch). Download the file locally or omit --no-fetch.',
      );
    }
    const dl = await downloadPublicInputUrl(proofPath);
    localPath = dl.localPath;
    cleanupDir = dl.cleanupDir;
  } else {
    localPath = path.resolve(proofPath);
    if (!fs.existsSync(localPath)) {
      throw new Error(`Proof path does not exist: ${localPath}`);
    }
  }

  const cleanup = () => {
    if (cleanupDir) {
      try {
        fs.rmSync(cleanupDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  };

  try {
    const stat = fs.statSync(localPath);
    if (stat.isDirectory()) {
      if (isLeanProjectDir(localPath)) {
        return {
          originalSource: proofPath,
          localPath,
          kind: 'lean-project',
          cleanup,
        };
      }
      // Check if directory contains .lean files
      const entries = fs.readdirSync(localPath);
      const mainLean =
        entries.find((e) => e.toLowerCase() === 'main.lean') ??
        entries.find((e) => e.endsWith('.lean'));
      if (mainLean) {
        return {
          originalSource: proofPath,
          localPath: path.join(localPath, mainLean),
          kind: 'lean-file',
          cleanup,
        };
      }
      throw new Error(
        `Directory ${localPath} is neither a Lake Lean 4 project nor contains a .lean file.`,
      );
    }

    const ext = path.extname(localPath).toLowerCase();
    if (ext === '.lean') {
      return {
        originalSource: proofPath,
        localPath,
        kind: 'lean-file',
        textContent: fs.readFileSync(localPath, 'utf8'),
        cleanup,
      };
    }

    if (ext === '.pdf') {
      const textContent = await extractPdfText(localPath);
      return {
        originalSource: proofPath,
        localPath,
        kind: 'informal',
        textContent,
        notes: ['Pictures in the PDF, and text in it that is invisible on the page (proofcheck cannot tell it apart)'],
        cleanup,
      };
    }

    // .tex, .md, .txt, or other text write-up
    const source = fs.readFileSync(localPath, 'utf8');
    let visible: VisibleText = { text: source, missing: [] };
    if (ext === '.tex' || ext === '.ltx' || /^\s*\\documentclass\b/m.test(source)) {
      visible = visibleLatex(source, cleanupDir ? null : path.dirname(localPath));
    } else if (ext === '.md' || ext === '.markdown') {
      visible = visibleMarkdown(source);
    }
    if (/[\u202d\u202e]/.test(visible.text)) {
      visible.missing.push('it holds characters that show text in another order than it is written');
    }
    return {
      originalSource: proofPath,
      localPath,
      kind: 'informal',
      textContent: visible.text,
      missing: visible.missing,
      cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}
