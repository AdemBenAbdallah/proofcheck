import type { DetectedAgent } from '../agents/types.js';
import { logoFaviconDataUri, logoSvg } from '../brand.js';
import type { ToolchainStatus } from '../lean/toolchain.js';
import { REPORT_CSS } from '../report/html.js';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const AGENT_LABELS: Record<string, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
};

export function renderUiHtml(options: {
  agents: DetectedAgent[];
  toolchain: ToolchainStatus;
}): string {
  const installed = new Set(options.agents.map((a) => a.id));
  const leanVersion = options.toolchain.leanPath
    ? (options.toolchain.leanVersion?.match(/version\s+([\d.]+)/i)?.[1] ?? '4')
    : null;

  const statusItems = [
    leanVersion
      ? `<span class="stat"><i class="dot on"></i>Lean ${esc(leanVersion)}</span>`
      : `<span class="stat" title="Run: proofcheck setup-lean"><i class="dot off"></i>Lean not installed</span>`,
    ...(options.agents.length > 0
      ? options.agents.map((a) => `<span class="stat"><i class="dot on"></i>${esc(a.id)}</span>`)
      : ['<span class="stat"><i class="dot off"></i>no AI CLI found</span>']),
  ].join('');

  const agentOptions = [
    `<option value="auto">Auto${installed.size >= 2 ? ' (two different AIs as judges)' : ''}</option>`,
    ...Object.entries(AGENT_LABELS).map(
      ([id, label]) =>
        `<option value="${id}"${installed.has(id as DetectedAgent['id']) ? '' : ' disabled'}>${label}${
          installed.has(id as DetectedAgent['id']) ? '' : ' (not installed)'
        }</option>`,
    ),
    '<option value="mock">Offline mock (for testing, no AI)</option>',
  ].join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>proofcheck</title>
  <link rel="icon" href="${logoFaviconDataUri()}">
  <style>
    ${REPORT_CSS}
    [hidden] { display: none !important; }
    body { padding: 0 18px 64px; }
    .app { max-width: 760px; margin: 0 auto; }
    .result-wrap { max-width: 920px; margin: 28px auto 0; }

    .nav { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 22px 0; }
    .nav .brand { gap: 10px; }
    .nav .brand-name { font-size: 16px; }
    .stats { display: flex; flex-wrap: wrap; gap: 6px 14px; font-family: var(--mono); font-size: 12px; color: var(--muted); }
    .stat { display: inline-flex; align-items: center; gap: 6px; }
    .dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; }
    .dot.on { background: var(--green); box-shadow: 0 0 8px var(--green); }
    .dot.off { background: #4b4b5c; }

    .intro { padding: 40px 0 28px; }
    .intro h1 { text-wrap: balance; margin: 0 0 10px; font-size: clamp(28px, 5vw, 40px); line-height: 1.1; letter-spacing: -0.03em; font-weight: 650; }
    .intro h1 em { font-style: normal; color: var(--green); text-shadow: 0 0 24px rgba(57,255,136,.35); }
    .intro p { text-wrap: pretty; margin: 0; color: var(--muted); font-size: 15px; max-width: 560px; }

    .panel { background: var(--surface); border: 1px solid var(--border); border-radius: 18px; padding: 8px; }
    .field { padding: 16px 16px 14px; }
    .field + .field { border-top: 1px solid var(--border); }
    .label { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
    .label span { font-size: 13px; font-weight: 600; color: var(--ink); }
    .label small { font-size: 12px; color: var(--muted); }
    .label .step { font-family: var(--mono); color: var(--green); margin-right: 8px; font-weight: 500; }

    textarea, input[type="text"], select {
      width: 100%; font: inherit; font-size: 14.5px; color: var(--ink); background: var(--bg);
      border: 1px solid var(--border-2); border-radius: 10px; padding: 11px 13px; transition: border-color .15s, box-shadow .15s;
    }
    textarea { resize: vertical; line-height: 1.5; }
    textarea.mono { font-family: var(--mono); font-size: 13px; }
    textarea::placeholder, input::placeholder { color: #55556a; }
    textarea:focus, input[type="text"]:focus, select:focus {
      outline: none; border-color: rgba(57,255,136,.6); box-shadow: 0 0 0 3px rgba(57,255,136,.12);
    }
    select { appearance: none; cursor: pointer; padding-right: 34px;
      background-image: linear-gradient(45deg, transparent 50%, var(--muted) 50%), linear-gradient(135deg, var(--muted) 50%, transparent 50%);
      background-position: calc(100% - 17px) 50%, calc(100% - 12px) 50%; background-size: 5px 5px; background-repeat: no-repeat; }
    option:disabled { color: #55556a; }

    .dropzone {
      border: 1px dashed var(--border-2); border-radius: 12px; padding: 26px 16px; text-align: center; cursor: pointer;
      background: var(--bg); transition: border-color .15s, background .15s;
    }
    .dropzone:hover, .dropzone:focus-visible { border-color: rgba(57,255,136,.5); outline: none; }
    .dropzone.dragover { border-color: var(--green); background: rgba(57,255,136,.04); }
    .dropzone.has-file { border-style: solid; border-color: rgba(57,255,136,.45); }
    .dz-title { font-size: 14px; font-weight: 500; }
    .dz-sub { font-size: 12.5px; color: var(--muted); margin-top: 4px; }
    .file-name { font-family: var(--mono); color: var(--green); }
    .linkish { background: none; border: 0; padding: 0; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
    .linkish:hover { color: var(--ink); }
    .paste-area { margin-top: 10px; }

    .options summary { list-style: none; font-size: 13px; color: var(--muted); padding: 2px 0; }
    .options summary::-webkit-details-marker { display: none; }
    .options summary::before { content: '+'; font-family: var(--mono); color: var(--green); margin-right: 8px; }
    .options[open] summary::before { content: '−'; }
    .options-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 14px; }
    .options-grid .full { grid-column: 1 / -1; }
    .options-grid label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 6px; }
    @media (max-width: 620px) { .options-grid { grid-template-columns: 1fr; } }

    .actions { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; padding: 12px 16px 14px; border-top: 1px solid var(--border); }
    .kbd { font-family: var(--mono); font-size: 11.5px; color: var(--muted); }
    .kbd b { font-weight: 500; border: 1px solid var(--border-2); border-radius: 5px; padding: 1px 6px; color: var(--ink-2); }
    .btn {
      background: var(--green); color: #05140b; border: 0; border-radius: 10px; padding: 11px 22px; font: inherit;
      font-size: 14.5px; font-weight: 650; cursor: pointer; box-shadow: 0 0 0 1px rgba(57,255,136,.4), 0 0 24px rgba(57,255,136,.25);
      transition: transform .1s, box-shadow .15s, opacity .15s;
    }
    .btn:hover { box-shadow: 0 0 0 1px rgba(57,255,136,.6), 0 0 32px rgba(57,255,136,.4); }
    .btn:active { transform: translateY(1px); }
    .btn:disabled { opacity: .5; cursor: wait; box-shadow: none; }
    .btn-ghost { background: transparent; color: var(--ink-2); border: 1px solid var(--border-2); border-radius: 8px; padding: 6px 12px; font: inherit; font-size: 12.5px; cursor: pointer; }
    .btn-ghost:hover { color: var(--ink); border-color: #44445a; }

    .error { margin: 12px 0 0; padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(255,92,122,.4); background: rgba(255,92,122,.06); color: var(--red); font-size: 13.5px; }

    .running { margin-top: 16px; padding: 16px 18px; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); display: flex; align-items: center; gap: 14px; }
    .spinner { width: 18px; height: 18px; border-radius: 50%; border: 2px solid rgba(57,255,136,.2); border-top-color: var(--green); animation: spin .8s linear infinite; flex: none; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
    .running-text { flex: 1; font-size: 14px; }
    .running-text small { display: block; color: var(--muted); font-size: 12.5px; }
    .elapsed { font-family: var(--mono); font-size: 13px; color: var(--muted); }

    .result-wrap .hero-top .brand { display: none; }
    .result-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .result-bar .left { font-size: 13px; color: var(--muted); }
    .result-bar .right { display: flex; gap: 8px; flex-wrap: wrap; }
    .log { margin-top: 16px; }
    .log pre { margin: 8px 0 0; font-family: var(--mono); font-size: 12px; color: var(--muted); background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; white-space: pre-wrap; max-height: 260px; overflow: auto; }

    .foot { margin-top: 40px; text-align: center; font-size: 12px; color: var(--muted); }
    .foot .dot { margin-right: 6px; vertical-align: middle; }
  </style>
</head>
<body>
  <div class="app">
    <nav class="nav">
      <div class="brand">${logoSvg(28)}<span class="brand-name">proofcheck</span></div>
      <div class="stats">${statusItems}</div>
    </nav>

    <header class="intro">
      <h1>Does this proof <em>really</em> prove what it claims?</h1>
      <p>Lean proofs are checked by machine. Whether the statement matches your claim, and written proofs, are judged by your own AI. Every line of the report says which.</p>
    </header>

    <form id="verify-form" class="panel" novalidate>
      <div class="field">
        <div class="label"><span><span class="step">01</span>What should it prove?</span><small>plain English or LaTeX</small></div>
        <textarea id="claim" rows="2" placeholder="For every natural number n, n &lt; n + 1."></textarea>
      </div>

      <div class="field">
        <div class="label"><span><span class="step">02</span>The proof</span><small>.lean · .md · .tex · .txt · .pdf</small></div>
        <div id="dropzone" class="dropzone" tabindex="0" role="button" aria-label="Choose a proof file">
          <div class="dz-title" id="dz-title">Drag &amp; drop a proof file, or click to choose</div>
          <div class="dz-sub" id="dz-sub">Lean 4 file, or a written proof</div>
          <input id="file-input" type="file" accept=".lean,.tex,.md,.txt,.pdf" hidden>
        </div>
        <div style="margin-top:10px;display:flex;gap:14px;align-items:center;flex-wrap:wrap">
          <button type="button" class="linkish" id="toggle-paste">or paste the proof as text</button>
          <button type="button" class="linkish" id="clear-file" hidden>remove file</button>
        </div>
        <div class="paste-area" id="paste-area" hidden>
          <textarea id="proof-text" class="mono" rows="8" placeholder="theorem lt_succ (n : Nat) : n &lt; n + 1 := Nat.lt_succ_self n"></textarea>
        </div>
      </div>

      <div class="field">
        <details class="options">
          <summary>Options</summary>
          <div class="options-grid">
            <div>
              <label for="agent">AI to use</label>
              <select id="agent">${agentOptions}</select>
            </div>
            <div>
              <label for="file-kind">Pasted text is</label>
              <select id="file-kind">
                <option value="auto">Detect automatically</option>
                <option value="lean">Lean 4 code</option>
                <option value="md">A written proof</option>
              </select>
            </div>
            <div class="full">
              <label for="ref-path">Official statement to compare against (optional, fully machine-checked)</label>
              <input id="ref-path" type="text" placeholder="path to a .lean file, or a Mathlib theorem name">
            </div>
          </div>
        </details>
      </div>

      <div class="actions">
        <span class="kbd"><b>Ctrl</b> + <b>Enter</b></span>
        <button id="submit-btn" class="btn" type="submit">Check proof</button>
      </div>
    </form>
    <div id="error" class="error" role="alert" hidden></div>

    <div id="running" class="running" hidden aria-live="polite">
      <div class="spinner" aria-hidden="true"></div>
      <div class="running-text">Checking<span id="running-what"></span>…<small>Usually 1 to 5 minutes. Lean builds the proof, then your AI reviews it.</small></div>
      <span class="elapsed" id="elapsed">0:00</span>
    </div>
  </div>

  <div class="result-wrap" id="result-wrap" hidden>
    <div class="result-bar">
      <span class="left" id="result-meta"></span>
      <div class="right">
        <button type="button" class="btn-ghost" id="dl-html">Save HTML</button>
        <button type="button" class="btn-ghost" id="dl-md">Save Markdown</button>
        <button type="button" class="btn-ghost" id="dl-json">Save JSON</button>
      </div>
    </div>
    <div id="result-root"></div>
    <details class="log"><summary>What ran</summary><pre id="log"></pre></details>
  </div>

  <div class="app">
    <p class="foot"><i class="dot on"></i>Running on 127.0.0.1. Your proof goes only to your own AI CLI.</p>
  </div>

  <script>
    const $ = (id) => document.getElementById(id);
    const form = $('verify-form'), dropzone = $('dropzone'), fileInput = $('file-input');
    const claimEl = $('claim'), proofTextEl = $('proof-text'), pasteArea = $('paste-area');
    const submitBtn = $('submit-btn'), errorEl = $('error'), running = $('running');
    const resultWrap = $('result-wrap'), resultRoot = $('result-root'), logEl = $('log');
    let selectedFile = null, lastExports = null, timer = null;

    function showError(msg) { errorEl.textContent = msg; errorEl.hidden = !msg; }

    function setFile(f) {
      selectedFile = f;
      dropzone.classList.toggle('has-file', !!f);
      $('clear-file').hidden = !f;
      if (f) {
        $('dz-title').innerHTML = '<span class="file-name"></span>';
        $('dz-title').firstChild.textContent = f.name;
        $('dz-sub').textContent = Math.max(1, Math.ceil(f.size / 1024)) + ' KB · click to choose another';
        pasteArea.hidden = true;
      } else {
        $('dz-title').textContent = 'Drag & drop a proof file, or click to choose';
        $('dz-sub').textContent = 'Lean 4 file, or a written proof';
        fileInput.value = '';
      }
      showError('');
    }

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault(); dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', () => { if (fileInput.files && fileInput.files[0]) setFile(fileInput.files[0]); });
    $('clear-file').addEventListener('click', () => setFile(null));
    $('toggle-paste').addEventListener('click', () => {
      if (selectedFile) setFile(null);
      pasteArea.hidden = !pasteArea.hidden;
      if (!pasteArea.hidden) proofTextEl.focus();
    });

    function download(filename, text, mime) {
      const url = URL.createObjectURL(new Blob([text], { type: mime }));
      const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    $('dl-html').addEventListener('click', () => lastExports && download('proofcheck-report.html', lastExports.html, 'text/html'));
    $('dl-md').addEventListener('click', () => lastExports && download('proofcheck-report.md', lastExports.markdown, 'text/markdown'));
    $('dl-json').addEventListener('click', () => lastExports && download('proofcheck-report.json', lastExports.json, 'application/json'));

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !submitBtn.disabled) form.requestSubmit();
    });

    function startTimer() {
      const t0 = Date.now();
      const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); $('elapsed').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      tick(); timer = setInterval(tick, 1000);
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError('');
      const claim = claimEl.value.trim();
      if (!claim) { showError('Write what the proof should prove (step 01).'); claimEl.focus(); return; }

      let filename = '', contentBase64 = '';
      if (selectedFile) {
        filename = selectedFile.name;
        const bytes = new Uint8Array(await selectedFile.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        contentBase64 = btoa(bin);
      } else {
        const pasted = proofTextEl.value.trim();
        if (!pasted) { showError('Add the proof (step 02): drop a file or paste it as text.'); return; }
        const kind = $('file-kind').value;
        const looksLean = kind === 'lean' || (kind === 'auto' && /\\b(theorem|lemma|def|import)\\b/.test(pasted) && /:=/.test(pasted));
        filename = looksLean ? 'PastedProof.lean' : 'PastedProof.md';
        contentBase64 = btoa(unescape(encodeURIComponent(pasted)));
      }

      submitBtn.disabled = true; submitBtn.textContent = 'Checking…';
      resultWrap.hidden = true; resultRoot.innerHTML = '';
      $('running-what').textContent = ' ' + filename;
      running.hidden = false; startTimer();

      try {
        const resp = await fetch('/api/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename, contentBase64, claim, referencePath: $('ref-path').value.trim() || undefined, agent: $('agent').value }),
        });
        const data = await resp.json();
        if (!resp.ok || data.error) {
          showError(data.error || ('Request failed (HTTP ' + resp.status + ').'));
        } else {
          lastExports = { html: data.html, markdown: data.markdown, json: data.json };
          resultRoot.innerHTML = data.htmlBody;
          logEl.textContent = (data.progress || []).join('\\n') || '(no steps recorded)';
          $('result-meta').textContent = filename + ' · ' + $('elapsed').textContent;
          resultWrap.hidden = false;
          resultWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } catch (err) {
        showError('Could not reach the local proofcheck server: ' + err.message);
      } finally {
        clearInterval(timer); running.hidden = true;
        submitBtn.disabled = false; submitBtn.textContent = 'Check proof';
      }
    });
  </script>
</body>
</html>
`;
}
