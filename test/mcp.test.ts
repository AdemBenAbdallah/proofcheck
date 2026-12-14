import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { describe, it } from 'node:test';

const CLI = path.resolve('dist/src/cli.js');

function startServer() {
  const child = spawn(process.execPath, [CLI, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map<number, (msg: Record<string, unknown>) => void>();
  const rl = readline.createInterface({ input: child.stdout });
  const nonJson: string[] = [];
  rl.on('line', (line) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      nonJson.push(line);
      return;
    }
    const id = msg.id as number | undefined;
    if (id !== undefined && waiting.has(id)) {
      waiting.get(id)!(msg);
      waiting.delete(id);
    }
  });
  let next = 1;
  const request = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Record<string, unknown>>((resolve) => {
      const id = next++;
      waiting.set(id, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  return { child, request, nonJson };
}

describe('MCP server (stdio)', () => {
  it('initializes, lists tools, and checks an informal proof with the mock agent', async () => {
    const { child, request, nonJson } = startServer();
    const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'proofcheck-mcp-test-'));
    try {
      const init = await request('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      });
      const initResult = init.result as Record<string, any>;
      assert.equal(initResult.serverInfo.name, 'proofcheck');
      assert.ok(initResult.capabilities.tools);

      const list = await request('tools/list');
      const names = ((list.result as any).tools as Array<{ name: string }>).map((t) => t.name);
      assert.deepEqual(names.sort(), ['check_proof', 'proofcheck_status']);

      const call = await request('tools/call', {
        name: 'check_proof',
        arguments: {
          claim: '2 = 1',
          proof_path: path.resolve('bench/informal/flawed/05_div_by_zero.md'),
          agent: 'mock',
          report_dir: reportDir,
        },
      });
      const result = call.result as any;
      assert.notEqual(result.isError, true, JSON.stringify(result));
      assert.match(result.content[0].text, /^VERDICT: INFORMAL: GAP AT STEP \d+/);
      assert.match(result.structuredContent.verdict, /^INFORMAL: GAP AT STEP/);
      assert.ok(fs.existsSync(result.structuredContent.reports.html));

      const bad = await request('tools/call', { name: 'check_proof', arguments: { claim: 'x' } });
      assert.equal((bad.result as any).isError, true);

      const unknown = await request('nope/method');
      assert.equal((unknown.error as any).code, -32601);

      assert.deepEqual(nonJson, [], 'stdout must carry only JSON-RPC messages');
    } finally {
      child.kill();
      fs.rmSync(reportDir, { recursive: true, force: true });
    }
  });
});
