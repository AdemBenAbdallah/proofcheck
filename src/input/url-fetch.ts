import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { getSafeTmpDir } from '../lean/toolchain.js';

/**
 * Isolated read-only GET downloader used ONLY when the user explicitly supplies
 * an http(s):// URL as the <proof> or --ref input path.
 * Never transmits user proofs, claims, credentials, or telemetry.
 */
export function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

export async function downloadPublicInputUrl(
  rawUrl: string,
  maxRedirects = 5,
): Promise<{ localPath: string; cleanupDir: string }> {
  const tmpRoot = getSafeTmpDir();
  const cleanupDir = fs.mkdtempSync(path.join(tmpRoot, 'url-input-'));

  async function fetchOnce(targetUrl: string, redirectsLeft: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const parsed = new URL(targetUrl);
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(
        parsed,
        {
          headers: { 'User-Agent': 'proofcheck-cli/0.1' },
          timeout: 30_000,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status >= 300 && status < 400 && res.headers.location) {
            res.resume();
            if (redirectsLeft <= 0) {
              reject(new Error('Too many HTTP redirects while downloading proof URL.'));
              return;
            }
            const nextUrl = new URL(res.headers.location, parsed).toString();
            fetchOnce(nextUrl, redirectsLeft - 1).then(resolve, reject);
            return;
          }
          if (status < 200 || status >= 300) {
            res.resume();
            reject(new Error(`HTTP ${status} while downloading ${targetUrl}`));
            return;
          }
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          const MAX_BYTES = 20 * 1024 * 1024; // 20 MiB cap
          res.on('data', (chunk: Buffer) => {
            totalBytes += chunk.length;
            if (totalBytes > MAX_BYTES) {
              req.destroy();
              reject(new Error('Downloaded proof exceeds 20 MiB safety limit.'));
              return;
            }
            chunks.push(chunk);
          });
          res.on('end', () => resolve(Buffer.concat(chunks)));
          res.on('error', reject);
        },
      );
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Timed out downloading proof URL.'));
      });
      req.on('error', reject);
    });
  }

  try {
    const data = await fetchOnce(rawUrl, maxRedirects);
    const parsed = new URL(rawUrl);
    const baseName = path.basename(parsed.pathname) || 'proof.txt';
    const ext = path.extname(baseName) || '.txt';
    const safeName = baseName.replace(/[^A-Za-z0-9._-]/g, '_') || `proof${ext}`;
    const localPath = path.join(cleanupDir, safeName);
    fs.writeFileSync(localPath, data);
    return { localPath, cleanupDir };
  } catch (err) {
    try {
      fs.rmSync(cleanupDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    throw err;
  }
}
