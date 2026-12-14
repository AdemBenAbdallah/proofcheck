import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { describe, it } from 'node:test';
import { verifyProof } from '../src/index.js';
import { formatHtmlReport } from '../src/report/html.js';
import { formatJsonReport } from '../src/report/json.js';
import { formatMarkdownReport } from '../src/report/markdown.js';
import { startUiServer } from '../src/ui/server.js';

function httpRequest(
  url: string,
  method: 'GET' | 'POST' = 'GET',
  body?: string,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname,
        method,
        headers: body
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(body),
            }
          : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

describe('Report generators (Markdown, JSON, HTML)', () => {
  it('generates readable MD, valid JSON, and self-contained HTML with clear trust boundary', async () => {
    const report = await verifyProof({
      proofPath: path.resolve('bench/lean/traps/15_shadowed_prime_def.lean'),
      claim: 'Every natural number is a prime number.',
      agent: 'mock',
    });
    assert.equal(report.verdict, 'PROVES SOMETHING ELSE');

    const md = formatMarkdownReport(report);
    assert.ok(md.includes('PROVES SOMETHING ELSE'));
    assert.ok(md.includes('Checked by Machine'));
    assert.ok(md.includes('AI Opinion Only'));

    const json = formatJsonReport(report);
    const parsed = JSON.parse(json);
    assert.equal(parsed.verdict, 'PROVES SOMETHING ELSE');

    const html = formatHtmlReport(report);
    assert.ok(html.includes('<!DOCTYPE html>'));
    assert.ok(html.includes('PROVES SOMETHING ELSE'));
    assert.ok(html.includes('Trust Boundary: Machine Fact vs. AI Opinion'));
    // Self-contained: zero external script/stylesheet links
    assert.equal(/https?:\/\/.*(?:\.js|\.css|fonts\.googleapis)/i.test(html), false);
  });
});

describe('Local Web UI server (127.0.0.1 only)', () => {
  it('serves the UI page, health check, and /api/verify locally', async () => {
    const server = await startUiServer(0);
    try {
      assert.ok(server.url.startsWith('http://127.0.0.1:'));

      const page = await httpRequest(`${server.url}/`);
      assert.equal(page.status, 200);
      assert.ok(page.body.includes('proofcheck'));
      assert.ok(page.body.includes('Drag &amp; drop'));

      const health = await httpRequest(`${server.url}/api/health`);
      assert.equal(health.status, 200);
      assert.equal(JSON.parse(health.body).ok, true);

      const proofText =
        'Step 1: Let a = b = 1.\n\nStep 2: Divide both sides by (a - b) to get 2 = 1.';
      const verifyResp = await httpRequest(
        `${server.url}/api/verify`,
        'POST',
        JSON.stringify({
          filename: 'fallacy.md',
          contentBase64: Buffer.from(proofText, 'utf8').toString('base64'),
          claim: '2 = 1',
          agent: 'mock',
        }),
      );
      assert.equal(verifyResp.status, 200);
      const data = JSON.parse(verifyResp.body);
      assert.ok(data.report.verdict.startsWith('INFORMAL: GAP AT STEP'));
      assert.ok(data.html.includes('<!DOCTYPE html>'));
      assert.ok(data.markdown.includes('# proofcheck Report'));
    } finally {
      await server.close();
    }
  });
});
