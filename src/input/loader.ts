import fs from 'node:fs';
import path from 'node:path';
import type { ProofKind } from '../types.js';
import { runProcess, whichBinary } from '../lean/toolchain.js';
import { downloadPublicInputUrl, isHttpUrl } from './url-fetch.js';

export interface LoadedProofInput {
  originalSource: string;
  localPath: string;
  kind: ProofKind;
  textContent?: string;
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
  const pdftotext = whichBinary('pdftotext');
  if (pdftotext) {
    const res = await runProcess(pdftotext, ['-layout', pdfPath, '-'], {
      timeoutMs: 30_000,
    });
    if (res.code === 0 && res.stdout.trim().length > 0) {
      return res.stdout.trim();
    }
  }
  // Minimal fallback: extract printable ASCII strings from uncompressed PDF text runs
  const buf = fs.readFileSync(pdfPath);
  const raw = buf.toString('latin1');
  const matches = Array.from(raw.matchAll(/\(([^()\\]{4,})\)\s*Tj/g)).map((m) => m[1]);
  if (matches.length > 0) {
    return matches.join('\n');
  }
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
        cleanup,
      };
    }

    // .tex, .md, .txt, or other text write-up
    const textContent = fs.readFileSync(localPath, 'utf8');
    return {
      originalSource: proofPath,
      localPath,
      kind: 'informal',
      textContent,
      cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}
