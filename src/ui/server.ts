import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { detectInstalledAgents } from '../agents/detect.js';
import { verifyProof } from '../index.js';
import { detectToolchain, getSafeTmpDir } from '../lean/toolchain.js';
import { formatHtmlReport, formatHtmlReportBody } from '../report/html.js';
import { formatJsonReport } from '../report/json.js';
import { formatMarkdownReport } from '../report/markdown.js';
import type { AgentId } from '../types.js';
import { renderUiHtml } from './page.js';

export interface UiServerHandle {
  url: string;
  port: number;
  close: () => Promise<void>;
}

function readJsonBody(req: http.IncomingMessage, maxBytes = 25 * 1024 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Request payload exceeds 25 MiB limit.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Start the local-only proofcheck web UI server.
 * Strictly binds to 127.0.0.1 (loopback only) — never exposed to the network.
 */
export function startUiServer(port = 4173): Promise<UiServerHandle> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const method = req.method ?? 'GET';
      const urlPath = (req.url ?? '/').split('?')[0];

      if (method === 'GET' && urlPath === '/') {
        const html = renderUiHtml({
          agents: detectInstalledAgents(),
          toolchain: detectToolchain(),
        });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (method === 'GET' && urlPath === '/api/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            agents: detectInstalledAgents().map((a) => a.id),
            leanInstalled: Boolean(detectToolchain().leanPath),
          }),
        );
        return;
      }

      if (method === 'POST' && urlPath === '/api/verify') {
        const tmpRoot = getSafeTmpDir();
        const workDir = fs.mkdtempSync(path.join(tmpRoot, 'ui-upload-'));
        try {
          const body = await readJsonBody(req);
          const rawName = String(body.filename ?? 'Proof.md');
          const safeName = path.basename(rawName).replace(/[^A-Za-z0-9._-]/g, '_') || 'Proof.md';
          const contentBase64 = String(body.contentBase64 ?? '');
          const claim = String(body.claim ?? '').trim();
          const referencePath = body.referencePath ? String(body.referencePath).trim() : undefined;
          const agent = (String(body.agent ?? 'auto') || 'auto') as AgentId | 'auto';

          const proofPath = path.join(workDir, safeName);
          fs.writeFileSync(proofPath, Buffer.from(contentBase64, 'base64'));

          const progress: string[] = [];
          const rawReport = await verifyProof({
            proofPath,
            claim,
            referencePath,
            agent,
            onProgress: (stage, detail) => {
              progress.push(`[${stage}] ${detail}`);
            },
          });

          // Show the uploaded file's own name, not the temporary folder it was saved in.
          const report = JSON.parse(
            JSON.stringify(rawReport).split(JSON.stringify(workDir + path.sep).slice(1, -1)).join(''),
          ) as typeof rawReport;
          const cleanProgress = progress.map((line) => line.split(workDir + path.sep).join(''));

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              report,
              progress: cleanProgress,
              html: formatHtmlReport(report),
              htmlBody: formatHtmlReportBody(report),
              markdown: formatMarkdownReport(report),
              json: formatJsonReport(report),
            }),
          );
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        } finally {
          try {
            fs.rmSync(workDir, { recursive: true, force: true });
          } catch {
            // ignore
          }
        }
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    });

    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        url: `http://127.0.0.1:${actualPort}`,
        port: actualPort,
        close: () =>
          new Promise<void>((resClose, rejClose) => {
            server.closeAllConnections?.();
            server.close((e) => (e ? rejClose(e) : resClose()));
          }),
      });
    });
  });
}
