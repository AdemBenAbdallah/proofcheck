import type { DetectedAgent } from '../agents/types.js';
import type { ToolchainStatus } from '../lean/toolchain.js';
import { REPORT_CSS } from '../report/html.js';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderUiHtml(options: {
  agents: DetectedAgent[];
  toolchain: ToolchainStatus;
}): string {
  const agentBadges =
    options.agents.length > 0
      ? options.agents
          .map((a) => `<span class="env-pill env-ok">✓ ${esc(a.id)}</span>`)
          .join('')
      : '<span class="env-pill env-warn">No AI CLI detected (mock mode available)</span>';

  const leanBadge = options.toolchain.leanPath
    ? `<span class="env-pill env-ok">✓ ${esc(options.toolchain.leanVersion?.split(',')[0] ?? 'Lean 4')}</span>`
    : '<span class="env-pill env-warn">Lean 4 not installed (informal mode ready)</span>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>proofcheck — Local Proof Auditor</title>
  <style>
    ${REPORT_CSS}
    .app-wrap { max-width: 1020px; margin: 0 auto; display: flex; flex-direction: column; gap: 22px; }
    .topbar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px;
      padding: 18px 22px; background: #fff; border: 1px solid var(--border); border-radius: 16px;
      box-shadow: 0 2px 10px rgba(15,23,42,0.04);
    }
    .env-pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .env-pill { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; }
    .env-ok { background: #dcfce7; color: #166534; }
    .env-warn { background: #fef3c7; color: #92400e; }
    .privacy-banner {
      background: #0f172a; color: #e2e8f0; border-radius: 12px; padding: 12px 18px;
      font-size: 13px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    }
    .privacy-banner strong { color: #fb923c; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
    @media (max-width: 780px) { .form-grid { grid-template-columns: 1fr; } }
    label.field-label { display: block; font-weight: 700; font-size: 13px; margin-bottom: 6px; color: #1e293b; }
    textarea, input[type="text"], select {
      width: 100%; font-family: inherit; font-size: 14px; padding: 10px 12px;
      border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; color: var(--ink);
    }
    textarea:focus, input[type="text"]:focus, select:focus { outline: none; border-color: #ea580c; }
    .dropzone {
      border: 2px dashed #94a3b8; border-radius: 12px; padding: 24px 18px; text-align: center;
      background: #f8fafc; cursor: pointer; transition: all 0.15s ease;
    }
    .dropzone.dragover { border-color: #ea580c; background: #fff7ed; }
    .dropzone-title { font-weight: 700; font-size: 15px; color: #0f172a; }
    .dropzone-sub { font-size: 12.5px; color: var(--muted); margin-top: 4px; }
    .file-chip {
      margin-top: 10px; display: inline-flex; align-items: center; gap: 8px;
      background: #fff7ed; border: 1px solid #fdba74; color: #9a3412; padding: 4px 12px;
      border-radius: 999px; font-size: 12.5px; font-weight: 600;
    }
    .controls-row {
      display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px; margin-top: 16px;
    }
    .controls-row > div { flex: 1; min-width: 170px; }
    .btn-primary {
      background: #ea580c; color: #fff; border: none; border-radius: 10px;
      padding: 12px 24px; font-size: 15px; font-weight: 700; cursor: pointer;
      box-shadow: 0 2px 10px rgba(234,88,12,0.28); transition: background 0.15s ease;
    }
    .btn-primary:hover { background: #c2410c; }
    .btn-primary:disabled { opacity: 0.55; cursor: wait; }
    .btn-secondary {
      background: #fff; color: #0f172a; border: 1.5px solid #cbd5e1; border-radius: 8px;
      padding: 7px 14px; font-size: 13px; font-weight: 600; cursor: pointer;
    }
    .btn-secondary:hover { background: #f1f5f9; }
    .progress-box {
      display: none; background: #0f172a; color: #e2e8f0; border-radius: 12px;
      padding: 14px 18px; font-family: ui-monospace, monospace; font-size: 13px;
    }
    .progress-box.active { display: block; }
    .progress-line { padding: 2px 0; }
    .export-bar {
      display: none; align-items: center; justify-content: flex-end; gap: 10px;
    }
    .export-bar.active { display: flex; }
  </style>
</head>
<body>
  <div class="app-wrap">
    <div class="topbar">
      <div class="brand">
        <svg width="40" height="40" viewBox="0 0 64 64" aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#ea580c"/>
          <text x="32" y="32" dy="0.35em" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="32" font-weight="600" fill="#ffffff">P</text>
        </svg>
        <div>
          <div class="brand-name">proofcheck</div>
          <div class="brand-sub">Does this proof actually prove what it claims?</div>
        </div>
      </div>
      <div class="env-pills">
        ${leanBadge}
        ${agentBadges}
      </div>
    </div>

    <div class="privacy-banner">
      <span><strong>100% Local Server (127.0.0.1)</strong> — No API keys, no cloud backend. Your proof never leaves this computer except to your own local AI CLI.</span>
    </div>

    <section class="card">
      <form id="verify-form">
        <div class="form-grid">
          <div>
            <label class="field-label" for="dropzone">1. Drop a proof file (.lean, .tex, .md, .pdf) or paste below</label>
            <div id="dropzone" class="dropzone" tabindex="0">
              <div class="dropzone-title">Drag &amp; drop a proof file here</div>
              <div class="dropzone-sub">or click to browse — Lean 4 (.lean), LaTeX (.tex), Markdown (.md), Text, or PDF</div>
              <input id="file-input" type="file" accept=".lean,.tex,.md,.txt,.pdf" style="display:none">
              <div id="file-chip" style="display:none" class="file-chip"></div>
            </div>
            <div style="margin-top:12px;">
              <label class="field-label" for="proof-text">Or paste Lean 4 / informal proof text</label>
              <textarea id="proof-text" rows="6" placeholder="theorem add_comm_nat (a b : Nat) : a + b = b + a := Nat.add_comm a b"></textarea>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <label class="field-label" for="claim">2. What does this proof claim to prove? (plain English or LaTeX)</label>
              <textarea id="claim" rows="4" required placeholder="For all natural numbers a and b, a + b = b + a."></textarea>
            </div>
            <div>
              <label class="field-label" for="file-kind">Pasted proof format (if pasting text)</label>
              <select id="file-kind">
                <option value="auto">Auto-detect (.lean vs informal)</option>
                <option value="lean">Lean 4 (.lean)</option>
                <option value="md">Informal Markdown / LaTeX (.md)</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="ref-path">Optional reference formal statement (local .lean path or theorem name)</label>
              <input id="ref-path" type="text" placeholder="e.g. bench/lean/refs/mul_add_ref.lean">
            </div>
          </div>
        </div>

        <div class="controls-row">
          <div>
            <label class="field-label" for="agent">AI CLI Backend</label>
            <select id="agent">
              <option value="auto">Auto-detect installed CLIs (2 judges if available)</option>
              <option value="claude">Claude Code CLI (claude -p)</option>
              <option value="codex">Codex CLI (codex exec)</option>
              <option value="gemini">Gemini CLI (gemini -p)</option>
              <option value="opencode">OpenCode CLI (opencode run)</option>
              <option value="mock">Offline Mock Agent (no CLI calls)</option>
            </select>
          </div>
          <div style="flex:0 0 auto;">
            <button id="submit-btn" class="btn-primary" type="submit">Verify Proof</button>
          </div>
        </div>
      </form>
    </section>

    <div id="progress-box" class="progress-box" aria-live="polite"></div>

    <div id="export-bar" class="export-bar">
      <button type="button" class="btn-secondary" id="dl-html">Download HTML</button>
      <button type="button" class="btn-secondary" id="dl-md">Download Markdown</button>
      <button type="button" class="btn-secondary" id="dl-json">Download JSON</button>
    </div>

    <div id="result-root"></div>
  </div>

  <script>
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('file-input');
    const fileChip = document.getElementById('file-chip');
    const proofTextEl = document.getElementById('proof-text');
    const claimEl = document.getElementById('claim');
    const refPathEl = document.getElementById('ref-path');
    const agentEl = document.getElementById('agent');
    const fileKindEl = document.getElementById('file-kind');
    const submitBtn = document.getElementById('submit-btn');
    const progressBox = document.getElementById('progress-box');
    const resultRoot = document.getElementById('result-root');
    const exportBar = document.getElementById('export-bar');

    let selectedFile = null;
    let lastExports = null;

    function setFile(f) {
      selectedFile = f;
      if (f) {
        fileChip.textContent = f.name + ' (' + Math.ceil(f.size / 1024) + ' KB)';
        fileChip.style.display = 'inline-flex';
      } else {
        fileChip.style.display = 'none';
      }
    }

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) setFile(fileInput.files[0]);
    });

    function addProgress(msg) {
      const line = document.createElement('div');
      line.className = 'progress-line';
      line.textContent = '> ' + msg;
      progressBox.appendChild(line);
      progressBox.scrollTop = progressBox.scrollHeight;
    }

    function downloadText(filename, text, mime) {
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    document.getElementById('dl-html').addEventListener('click', () => {
      if (lastExports) downloadText('proofcheck-report.html', lastExports.html, 'text/html');
    });
    document.getElementById('dl-md').addEventListener('click', () => {
      if (lastExports) downloadText('proofcheck-report.md', lastExports.markdown, 'text/markdown');
    });
    document.getElementById('dl-json').addEventListener('click', () => {
      if (lastExports) downloadText('proofcheck-report.json', lastExports.json, 'application/json');
    });

    document.getElementById('verify-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const claim = claimEl.value.trim();
      if (!claim) return;

      let filename = '';
      let contentBase64 = '';
      if (selectedFile) {
        filename = selectedFile.name;
        const buf = await selectedFile.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        contentBase64 = btoa(bin);
      } else {
        const pasted = proofTextEl.value.trim();
        if (!pasted) {
          alert('Drop a proof file or paste proof text first.');
          return;
        }
        const kind = fileKindEl.value;
        const looksLean = kind === 'lean' || (kind === 'auto' && /\\b(theorem|lemma|def|import)\\b/.test(pasted) && /:/.test(pasted));
        filename = looksLean ? 'PastedProof.lean' : 'PastedProof.md';
        contentBase64 = btoa(unescape(encodeURIComponent(pasted)));
      }

      submitBtn.disabled = true;
      progressBox.innerHTML = '';
      progressBox.classList.add('active');
      exportBar.classList.remove('active');
      resultRoot.innerHTML = '';
      addProgress('Starting local verification for ' + filename + '...');

      try {
        const resp = await fetch('/api/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename,
            contentBase64,
            claim,
            referencePath: refPathEl.value.trim() || undefined,
            agent: agentEl.value,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || data.error) {
          addProgress('ERROR: ' + (data.error || ('HTTP ' + resp.status)));
        } else {
          for (const step of (data.progress || [])) addProgress(step);
          addProgress('Done — verdict: ' + data.report.verdict);
          lastExports = { html: data.html, markdown: data.markdown, json: data.json };
          resultRoot.innerHTML = data.htmlBody;
          exportBar.classList.add('active');
        }
      } catch (err) {
        addProgress('ERROR: ' + err.message);
      } finally {
        submitBtn.disabled = false;
      }
    });
  </script>
</body>
</html>
`;
}
