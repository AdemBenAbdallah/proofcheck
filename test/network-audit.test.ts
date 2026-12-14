import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out.sort();
}

describe('Privacy & zero-network-leakage audit', () => {
  it('contains ZERO direct LLM API calls, SDKs, telemetry, or unauthorized outbound network calls in src/', () => {
    const srcDir = path.resolve('src');
    const files = walkTsFiles(srcDir);
    assert.ok(files.length > 0);

    const forbiddenGlobalPatterns: Array<{ label: string; re: RegExp }> = [
      { label: 'Anthropic API URL', re: /api\.anthropic\.com/i },
      { label: 'OpenAI API URL', re: /api\.openai\.com/i },
      { label: 'Google Generative AI API URL', re: /generativelanguage\.googleapis\.com/i },
      { label: 'Third-party HTTP client (axios/got/superagent/undici)', re: /\b(?:axios|got|superagent|node-fetch|undici)\b/ },
      { label: 'Raw TCP/TLS/UDP/WebSocket', re: /from\s+['"]node:(?:net|tls|dgram)['"]|\bnew\s+WebSocket\b/ },
      { label: 'Shell curl/wget invocation', re: /runProcess\(\s*['"](?:curl|wget)['"]/ },
      { label: 'Outbound POST/PUT/PATCH', re: /\bhttps?\.(?:request|post)\b/ },
    ];

    const allowedHttpImports = new Set([
      path.join('src', 'input', 'url-fetch.ts'), // Read-only GET only when user passes http(s):// URL
    ]);

    for (const file of files) {
      const rel = path.relative(process.cwd(), file);
      const content = fs.readFileSync(file, 'utf8');

      for (const pat of forbiddenGlobalPatterns) {
        assert.equal(
          pat.re.test(content),
          false,
          `Forbidden network pattern (${pat.label}) found in ${rel}`,
        );
      }

      // Check Node http/https imports
      if (/from\s+['"]node:https?['"]/.test(content)) {
        assert.ok(
          allowedHttpImports.has(rel),
          `Unexpected node:http(s) import in ${rel}`,
        );
      }

      // No fetch() anywhere: the only network code is the read-only URL loader (node:https GET)
      assert.equal(/\bfetch\s*\(/.test(content), false, `Unexpected fetch() call in ${rel}`);

      // No listening servers at all (MCP runs over stdio, not a port)
      assert.equal(/\.listen\s*\(|createServer\s*\(/.test(content), false, `Unexpected network server in ${rel}`);
    }

  });
});
