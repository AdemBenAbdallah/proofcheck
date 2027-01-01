import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { downloadPublicInputUrl, rawFileUrl } from '../src/input/url-fetch.js';
import { runProcess } from '../src/lean/toolchain.js';

const node = (code: string, options = {}) => runProcess(process.execPath, ['-e', code], options);

describe('Running other programs', () => {
  it('keeps ∀ and ≤ intact in long output', async () => {
    const res = await node('process.stdout.write("x" + "∀≤".repeat(200000))');
    assert.equal(res.stdout, `x${'∀≤'.repeat(200000)}`);
  });

  it('survives a program that exits without reading its input', async () => {
    const res = await node('process.exit(3)', { stdin: 'x'.repeat(5_000_000) });
    assert.equal(res.code, 3);
  });

  it('stops a program that prints without end', async () => {
    const res = await node('const b = "x".repeat(1 << 20); const f = () => { while (process.stdout.write(b)); process.stdout.once("drain", f); }; f()', {
      timeoutMs: 60_000,
    });
    assert.notEqual(res.code, 0);
    assert.equal(res.timedOut, false);
    assert.match(res.stderr, /printed more than/);
  });
});

describe('Proofs given as a web address', () => {
  async function download(body: string, urlPath: string) {
    const server = http.createServer((_, res) => res.end(body));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const dl = await downloadPublicInputUrl(`http://127.0.0.1:${(server.address() as AddressInfo).port}${urlPath}`);
      fs.rmSync(dl.cleanupDir, { recursive: true, force: true });
      return dl.localPath;
    } finally {
      server.close();
    }
  }

  it('turns the page of a GitHub file into the file itself', () => {
    assert.equal(
      rawFileUrl('https://github.com/o/r/blob/main/src/A.lean#L3'),
      'https://raw.githubusercontent.com/o/r/main/src/A.lean',
    );
    assert.equal(rawFileUrl('https://example.org/blob/a.lean'), 'https://example.org/blob/a.lean');
  });

  it('refuses a web page instead of reviewing its HTML', async () => {
    await assert.rejects(download('\n<!DOCTYPE html><html></html>', '/Proof.lean'), /is a web page, not a proof file/);
  });

  it('recognises a PDF without .pdf in its address', async () => {
    assert.match(await download('%PDF-1.7 ...', '/pdf/2401.00001'), /2401\.00001\.pdf$/);
    assert.match(await download('theorem t : True := trivial', '/A.lean'), /A\.lean$/);
  });
});
