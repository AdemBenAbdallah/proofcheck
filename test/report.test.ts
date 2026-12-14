import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { verifyProof } from '../src/index.js';
import { formatHtmlReport } from '../src/report/html.js';
import { formatJsonReport } from '../src/report/json.js';
import { formatMarkdownReport } from '../src/report/markdown.js';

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
