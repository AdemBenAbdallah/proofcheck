import { logoFaviconDataUri, logoSvg } from '../brand.js';
import type { ProofCheckReport, Verdict } from '../types.js';
import { verdictMeaningPlainEnglish } from './markdown.js';

function esc(s: string | undefined | null): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMd(s: string | undefined | null): string {
  const safe = esc(s);
  return safe
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>');
}

function verdictTheme(verdict: Verdict): {
  bg: string;
  border: string;
  accent: string;
  pillBg: string;
  label: string;
  icon: string;
} {
  if (verdict === 'VERIFIED') {
    return {
      bg: 'rgba(57,255,136,0.05)',
      border: 'rgba(57,255,136,0.45)',
      accent: '#39ff88',
      pillBg: '#39ff88',
      label: 'VERIFIED',
      icon: '✓',
    };
  }
  if (verdict === 'PROVES SOMETHING ELSE') {
    return {
      bg: 'rgba(255,200,87,0.05)',
      border: 'rgba(255,200,87,0.45)',
      accent: '#ffc857',
      pillBg: '#ffc857',
      label: 'PROVES SOMETHING ELSE',
      icon: '≠',
    };
  }
  if (verdict === 'NOT A PROOF') {
    return {
      bg: 'rgba(255,92,122,0.05)',
      border: 'rgba(255,92,122,0.45)',
      accent: '#ff5c7a',
      pillBg: '#ff5c7a',
      label: 'NOT A PROOF',
      icon: '✕',
    };
  }
  if (verdict === 'INFORMAL: NO GAP FOUND') {
    return {
      bg: 'rgba(34,211,238,0.05)',
      border: 'rgba(34,211,238,0.45)',
      accent: '#22d3ee',
      pillBg: '#22d3ee',
      label: 'INFORMAL: NO GAP FOUND',
      icon: '○',
    };
  }
  if (verdict.startsWith('INFORMAL: GAP AT STEP')) {
    return {
      bg: 'rgba(255,159,67,0.05)',
      border: 'rgba(255,159,67,0.45)',
      accent: '#ff9f43',
      pillBg: '#ff9f43',
      label: verdict,
      icon: '!',
    };
  }
  return {
    bg: 'rgba(183,148,255,0.05)',
    border: 'rgba(183,148,255,0.45)',
    accent: '#b794ff',
    pillBg: '#b794ff',
    label: 'NEEDS EXPERT',
    icon: '?',
  };
}

export function formatHtmlReportBody(report: ProofCheckReport): string {
  const theme = verdictTheme(report.verdict);
  const plainMeaning = verdictMeaningPlainEnglish(report.verdict);

  const machineItems =
    report.trustBoundary.checkedByMachine.length > 0
      ? report.trustBoundary.checkedByMachine
          .map((item) => `<li><span class="badge badge-machine">MACHINE</span> ${renderInlineMd(item)}</li>`)
          .join('')
      : '<li class="muted">No formal machine proof checks applied to this input.</li>';

  const aiItems =
    report.trustBoundary.aiOpinionOnly.length > 0
      ? report.trustBoundary.aiOpinionOnly
          .map((item) => `<li><span class="badge badge-ai">AI OPINION</span> ${renderInlineMd(item)}</li>`)
          .join('')
      : '<li class="muted">None — verdict was decided purely by deterministic machine checks.</li>';

  const notCheckedHtml =
    report.trustBoundary.notChecked.length > 0
      ? `<div class="notice-bar"><strong>What was NOT checked:</strong> ${report.trustBoundary.notChecked.map(esc).join(' · ')}</div>`
      : '';

  const evidenceRows = report.evidence
    .map((ev) => {
      const loc = ev.file ? `${ev.file}${ev.line ? `:${ev.line}` : ''}` : '';
      return `
        <div class="ev-item ev-${ev.severity}">
          <div class="ev-header">
            <span class="badge ${ev.source === 'machine' ? 'badge-machine' : 'badge-ai'}">${ev.source === 'machine' ? 'MACHINE' : 'AI OPINION'}</span>
            <span class="ev-cat">${esc(ev.category)}</span>
            ${loc ? `<code class="ev-loc">${esc(loc)}</code>` : ''}
          </div>
          <div class="ev-msg">${renderInlineMd(ev.message)}</div>
          ${ev.snippet ? `<pre class="code-inline">${esc(ev.snippet)}</pre>` : ''}
          ${ev.details ? `<pre class="code-detail">${esc(ev.details)}</pre>` : ''}
        </div>
      `;
    })
    .join('');

  // Lean section
  let leanSection = '';
  if (report.lean) {
    const lean = report.lean;
    const thm = lean.mainTheorem;
    const axiomPills =
      thm && thm.axioms.length > 0
        ? thm.axioms
            .map((a) => {
              const bad = thm.disallowedAxioms.includes(a);
              return `<span class="pill ${bad ? 'pill-danger' : 'pill-ok'}">${esc(a)}</span>`;
            })
            .join('')
        : '<span class="pill pill-ok">no axioms needed</span>';

    const localDefsHtml =
      thm && thm.localDefinitions.length > 0
        ? `
        <div class="subblock">
          <h4>Local Definitions Referenced in the Statement</h4>
          <p class="hint">Any custom definition or local typeclass instance appearing inside the theorem statement is expanded below directly from the Lean kernel.</p>
          ${thm.localDefinitions
            .map(
              (d) =>
                `<pre class="code-block">${esc(d.kind)} ${esc(d.name)} : ${esc(d.type)}${d.value ? `\n  := ${esc(d.value)}` : ''}</pre>`,
            )
            .join('')}
        </div>`
        : '';

    const refHtml = lean.referenceComparison
      ? `
        <div class="subblock">
          <h4>Reference Statement Comparison (${esc(lean.referenceComparison.tool)})</h4>
          <p><span class="pill ${lean.referenceComparison.matched ? 'pill-ok' : 'pill-danger'}">${lean.referenceComparison.matched ? 'TERM-BY-TERM MATCH' : 'STATEMENT MISMATCH'}</span></p>
          <pre class="code-block">${esc(lean.referenceComparison.diffSummary)}</pre>
        </div>`
      : '';

    leanSection = `
      <section class="card">
        <div class="card-title">
          <h2>Lean 4 Machine Verification</h2>
          <span class="badge badge-machine">CHECKED BY MACHINE</span>
        </div>
        <div class="meta-grid">
          <div><span class="meta-label">Toolchain</span><code>${esc(lean.toolchain)}</code></div>
          <div><span class="meta-label">Build</span><span class="pill ${lean.built ? 'pill-ok' : 'pill-danger'}">${lean.built ? 'Compiled' : 'Failed'}</span></div>
          <div><span class="meta-label">Kernel Replay</span><span class="pill ${lean.kernelReplay.passed ? 'pill-ok' : lean.kernelReplay.ran ? 'pill-danger' : 'pill-muted'}">${esc(lean.kernelReplay.tool)}: ${lean.kernelReplay.ran ? (lean.kernelReplay.passed ? 'Accepted' : 'Rejected') : 'Skipped'}</span></div>
          ${lean.secondCheck ? `<div><span class="meta-label">Second Checker</span><span class="pill ${lean.secondCheck.accepted ? 'pill-ok' : lean.secondCheck.ran ? 'pill-danger' : 'pill-muted'}">nanoda: ${lean.secondCheck.ran ? (lean.secondCheck.accepted ? 'Accepted' : 'Rejected') : 'Skipped'}</span></div>` : ''}
          ${thm ? `<div><span class="meta-label">Main Theorem</span><code>${esc(thm.name)}</code></div>` : ''}
        </div>
        ${
          thm
            ? `
          <div class="subblock">
            <h4>Axioms Used by <code>${esc(thm.name)}</code></h4>
            <div class="pill-row">${axiomPills}</div>
          </div>
          <div class="subblock">
            <h4>Formal Statement Proved by Lean</h4>
            <pre class="code-block">theorem ${esc(thm.name)} : ${esc(thm.readableType ?? thm.prettyType)}</pre>
            <details>
              <summary>Show desugared notation-free kernel type (<code>pp.notation false</code>, <code>pp.explicit true</code>)</summary>
              <pre class="code-block">${esc(thm.explicitType)}</pre>
            </details>
          </div>
          ${localDefsHtml}
        `
            : ''
        }
        ${refHtml}
        ${
          !lean.built
            ? `<div class="subblock"><h4>Compiler Output</h4><pre class="code-block">${esc(lean.buildOutput)}</pre></div>`
            : ''
        }
      </section>
    `;
  }

  // Statement Fidelity section
  let fidelitySection = '';
  if (report.fidelity && report.fidelity.ran) {
    const f = report.fidelity;
    const diffTable =
      f.differences.length > 0
        ? `
          <div class="subblock">
            <h4>Statement Differences Found</h4>
            <div class="table-wrap"><table class="data-table">
              <thead>
                <tr><th>Category</th><th>What Was Claimed</th><th>What Lean Proved</th><th>Why It Matters</th></tr>
              </thead>
              <tbody>
                ${f.differences
                  .map(
                    (d) => `
                  <tr>
                    <td><span class="pill pill-warn">${esc(d.category)}</span></td>
                    <td>${esc(d.claimed)}</td>
                    <td>${esc(d.proved)}</td>
                    <td>${esc(d.explanation)}</td>
                  </tr>`,
                  )
                  .join('')}
              </tbody>
            </table></div>
          </div>`
        : '';

    fidelitySection = `
      <section class="card">
        <div class="card-title">
          <h2>Statement Fidelity: Did It Prove What Was Claimed?</h2>
          <span class="badge badge-ai">AI OPINION ONLY</span>
        </div>
        <div class="compare-grid">
          <div class="compare-box">
            <div class="meta-label">Your Claim</div>
            <p>${esc(report.claim)}</p>
          </div>
          <div class="compare-box">
            <div class="meta-label">Blind Plain-English Back-Translation (${esc(f.translatorAgent)}, claim hidden)</div>
            <p>${renderInlineMd(f.backTranslation)}</p>
          </div>
        </div>
        <div class="subblock">
          <h4>Independent Judges (${f.agreed ? 'Agreed' : f.leftToAPerson ? 'Agreed, but left to a person → NEEDS EXPERT' : f.problem ? 'Not finished → NEEDS EXPERT' : 'No clear agreement → NEEDS EXPERT'})</h4>
          <div class="judge-grid">
            ${f.judges
              .map(
                (j) => `
              <div class="judge-card">
                <div class="judge-head">
                  <strong>${esc(j.modelLabel)}</strong>
                  <span class="pill ${j.verdict === 'MATCH' ? 'pill-ok' : j.verdict === 'DIFFERENT' ? 'pill-danger' : 'pill-muted'}">${esc(j.verdict)}</span>
                </div>
                <p>${esc(j.summary)}</p>
              </div>`,
              )
              .join('')}
          </div>
        </div>
        ${diffTable}
      </section>
    `;
  }

  // Informal section
  let informalSection = '';
  if (report.informal) {
    const inf = report.informal;
    const stepsHtml = inf.steps
      .map((s) => {
        const flagged = inf.attacks.filter(
          (a) => a.stepNumber === s.number && a.status !== 'ok',
        );
        const hasGap = flagged.some((a) => a.status === 'gap');
        return `
          <div class="step-card ${hasGap ? 'step-gap' : 'step-ok'}">
            <div class="step-head">
              <span class="step-num">Step ${s.number}</span>
              <span class="step-title">${esc(s.title)}</span>
              <span class="pill ${hasGap ? 'pill-danger' : 'pill-ok'}">${hasGap ? 'GAP FLAGGED' : 'No gap flagged'}</span>
            </div>
            <div class="step-text">${esc(s.text)}</div>
            ${
              flagged.length > 0
                ? `<ul class="step-issues">${flagged
                    .map(
                      (a) =>
                        `<li><strong>${esc(a.agent)} (${esc(a.severity ?? 'issue')}):</strong> ${esc(a.issue ?? '')}</li>`,
                    )
                    .join('')}</ul>`
                : ''
            }
          </div>`;
      })
      .join('');

    const citationsHtml =
      inf.citations.length > 0
        ? `
          <div class="subblock">
            <h4>Cited Theorems &amp; Papers Check <span class="badge badge-ai">AI OPINION</span></h4>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>Citation</th><th>Exists?</th><th>Matches Proof?</th><th>Notes</th></tr></thead>
              <tbody>
                ${inf.citations
                  .map(
                    (c) => `
                  <tr>
                    <td>${esc(c.citation)}</td>
                    <td><span class="pill ${c.exists === 'yes' ? 'pill-ok' : c.exists === 'no' ? 'pill-danger' : 'pill-muted'}">${esc(c.exists)}</span></td>
                    <td><span class="pill ${c.matchesClaim === 'yes' ? 'pill-ok' : c.matchesClaim === 'no' ? 'pill-danger' : 'pill-muted'}">${esc(c.matchesClaim)}</span></td>
                    <td>${esc(c.notes)}</td>
                  </tr>`,
                  )
                  .join('')}
              </tbody>
            </table></div>
          </div>`
        : '';

    const compHtml =
      inf.computationalChecks.length > 0
        ? `
          <div class="subblock">
            <h4>Small-Case Computational Checks <span class="badge badge-machine">MACHINE</span></h4>
            ${inf.computationalChecks
              .map(
                (cc) => `
              <div class="comp-box ${cc.counterexampleFound ? 'comp-fail' : ''}">
                <div><strong>${esc(cc.description)}</strong> — <span class="pill ${cc.counterexampleFound ? 'pill-danger' : cc.ran && cc.passed ? 'pill-ok' : 'pill-warn'}">${cc.counterexampleFound ? 'COUNTEREXAMPLE FOUND' : !cc.ran ? 'Not run' : cc.passed ? 'Small cases passed' : 'Failed'}</span></div>
                ${cc.stdout ? `<pre class="code-block">${esc(cc.stdout)}</pre>` : ''}
                ${cc.stderr ? `<pre class="code-block">${esc(cc.stderr)}</pre>` : ''}
              </div>`,
              )
              .join('')}
          </div>`
        : '';

    const formHtml = inf.formalizationAttempt
      ? `
          <div class="subblock">
            <h4>Weakest-Step Lean 4 Formalization Probe</h4>
            <p>${esc(inf.formalizationAttempt.notes)}</p>
            ${
              inf.formalizationAttempt.leanCode
                ? `<details><summary>Inspect Lean 4 attempt</summary><pre class="code-block">${esc(inf.formalizationAttempt.leanCode)}</pre></details>`
                : ''
            }
          </div>`
      : '';

    informalSection = `
      <section class="card">
        <div class="card-title">
          <h2>Informal Proof Audit</h2>
          <span class="badge badge-ai">NEVER FORMALLY VERIFIED</span>
        </div>
        <div class="steps-list">${stepsHtml}</div>
        ${citationsHtml}
        ${compHtml}
        ${formHtml}
      </section>
    `;
  }

  return `
    <div class="report-shell">
      <header class="hero" style="background:${theme.bg};border-color:${theme.border};">
        <div class="hero-top">
          <div class="brand">
            ${logoSvg(32)}
            <div>
              <div class="brand-name">proofcheck</div>
              <div class="brand-sub">Local Proof Verification Report</div>
            </div>
          </div>
          <div class="verdict-pill" style="background:${theme.pillBg};">
            <span class="verdict-icon">${theme.icon}</span>
            <span>${esc(theme.label)}</span>
          </div>
        </div>
        <p class="hero-summary" style="color:${theme.accent};">${renderInlineMd(report.verdictExplanation)}</p>
        <div class="hero-meaning">${renderInlineMd(plainMeaning)}</div>
        <div class="hero-meta">
          <span><strong>Claim:</strong> ${esc(report.claim || '(none provided)')}</span>
          <span><strong>Proof:</strong> <code>${esc(report.proofSource)}</code> (${esc(report.proofKind)})</span>
          <span><strong>Agents:</strong> ${esc(report.agentsUsed.length > 0 ? report.agentsUsed.join(', ') : 'machine only')}</span>
          <span><strong>Duration:</strong> ${(report.durationMs / 1000).toFixed(2)}s</span>
        </div>
      </header>

      <section class="card trust-card">
        <div class="card-title">
          <h2>Trust Boundary: Machine Fact vs. AI Opinion</h2>
        </div>
        <p class="hint">This report strictly separates what was proved deterministically by software on your computer from what is only an AI language model's assessment.</p>
        <div class="trust-grid">
          <div class="trust-col trust-machine">
            <h3>Checked by Machine</h3>
            <ul>${machineItems}</ul>
          </div>
          <div class="trust-col trust-ai">
            <h3>AI Opinion Only</h3>
            <ul>${aiItems}</ul>
          </div>
        </div>
        ${notCheckedHtml}
      </section>

      ${leanSection}
      ${fidelitySection}
      ${informalSection}

      <section class="card">
        <div class="card-title">
          <h2>Detailed Evidence Log</h2>
        </div>
        <div class="ev-list">${evidenceRows || '<p class="muted">No evidence entries recorded.</p>'}</div>
      </section>

      <footer class="report-footer">
        Generated locally by <strong>proofcheck v${esc(report.version)}</strong> on ${esc(report.timestamp)}.
        Your proof stayed on your machine (only sent to your chosen local AI CLI if statement fidelity or informal review ran).
      </footer>
    </div>
  `;
}

export const REPORT_CSS = `
  :root {
    color-scheme: dark;
    --bg: #0a0a0f;
    --surface: #111118;
    --surface-2: #16161f;
    --ink: #e8e8f0;
    --ink-2: #c4c4d2;
    --muted: #8b8b9e;
    --border: #23232f;
    --border-2: #2e2e3d;
    --green: #39ff88;
    --violet: #b794ff;
    --red: #ff5c7a;
    --amber: #ffc857;
    --orange: #ff9f43;
    --cyan: #22d3ee;
    --code-bg: #07070b;
    --code-ink: #d6ffe6;
    --mono: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 18px 64px;
    background: var(--bg);
    color: var(--ink);
    font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    line-height: 1.6;
    -webkit-font-smoothing: antialiased;
  }
  ::selection { background: rgba(57, 255, 136, 0.25); }
  a { color: var(--green); }
  strong { color: var(--ink); font-weight: 600; }
  .report-shell { max-width: 920px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  .hero { border: 1px solid; border-radius: 16px; padding: 24px 26px; }
  .hero-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-name { font-size: 17px; font-weight: 600; letter-spacing: -0.01em; }
  .brand-sub { font-size: 12.5px; color: var(--muted); }
  .verdict-pill {
    display: inline-flex; align-items: center; gap: 9px; color: #0a0a0f; font-family: var(--mono);
    font-weight: 700; font-size: 13px; letter-spacing: 0.06em; padding: 8px 16px; border-radius: 999px;
  }
  .verdict-icon { font-size: 15px; line-height: 1; }
  .hero-summary { font-size: 18px; font-weight: 600; line-height: 1.45; margin: 0 0 12px; letter-spacing: -0.01em; }
  .hero-meaning { font-size: 14.5px; color: var(--ink-2); padding: 0; }
  .hero-meta {
    margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--border);
    display: flex; flex-wrap: wrap; gap: 8px 24px; font-size: 13px; color: var(--muted);
  }
  .hero-meta strong { color: var(--muted); font-weight: 500; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 22px 24px; }
  .card-title { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
  .card-title h2 { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: -0.005em; }
  .hint { margin: 0 0 16px; color: var(--muted); font-size: 13.5px; }
  .trust-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .trust-col { border-radius: 12px; padding: 16px 18px; background: var(--surface-2); border: 1px solid var(--border); }
  .trust-machine { border-color: rgba(57, 255, 136, 0.28); }
  .trust-ai { border-color: rgba(183, 148, 255, 0.28); border-style: dashed; }
  .trust-col h3 { margin: 0 0 12px; font-size: 13px; font-weight: 600; }
  .trust-machine h3 { color: var(--green); }
  .trust-ai h3 { color: var(--violet); }
  .trust-col ul { margin: 0; padding-left: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; font-size: 13.5px; color: var(--ink-2); }
  .notice-bar { margin-top: 12px; padding: 10px 14px; border-radius: 10px; background: var(--surface-2); font-size: 13px; color: var(--muted); }
  .badge {
    display: inline-block; font-family: var(--mono); font-size: 10.5px; font-weight: 600; letter-spacing: 0.06em;
    padding: 2px 7px; border-radius: 5px; vertical-align: middle; border: 1px solid;
  }
  .badge-machine { color: var(--green); background: rgba(57, 255, 136, 0.08); border-color: rgba(57, 255, 136, 0.3); }
  .badge-ai { color: var(--violet); background: rgba(183, 148, 255, 0.08); border-color: rgba(183, 148, 255, 0.3); }
  .pill { display: inline-block; font-size: 12px; font-weight: 500; padding: 2px 10px; border-radius: 999px; border: 1px solid; }
  .pill-ok { color: var(--green); background: rgba(57, 255, 136, 0.08); border-color: rgba(57, 255, 136, 0.3); }
  .pill-danger { color: var(--red); background: rgba(255, 92, 122, 0.08); border-color: rgba(255, 92, 122, 0.3); }
  .pill-warn { color: var(--amber); background: rgba(255, 200, 87, 0.08); border-color: rgba(255, 200, 87, 0.3); }
  .pill-muted { color: var(--muted); background: var(--surface-2); border-color: var(--border-2); }
  .pill-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .meta-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; padding: 14px 16px;
    background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; margin-bottom: 16px;
  }
  .meta-label { display: block; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-weight: 600; margin-bottom: 4px; }
  .subblock { margin-top: 18px; }
  .subblock h4 { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
  code { font-family: var(--mono); font-size: 0.88em; background: var(--surface-2); border: 1px solid var(--border); color: var(--ink); padding: 1px 5px; border-radius: 5px; }
  .code-block {
    font-family: var(--mono); background: var(--code-bg); color: var(--code-ink); border: 1px solid var(--border);
    padding: 12px 14px; border-radius: 10px; overflow-x: auto; font-size: 13px; line-height: 1.5; margin: 6px 0;
  }
  .code-block code, .code-inline code, .code-detail code { background: none; border: 0; padding: 0; }
  .code-inline, .code-detail {
    font-family: var(--mono); background: var(--code-bg); color: var(--ink-2); border: 1px solid var(--border);
    padding: 8px 10px; border-radius: 8px; overflow-x: auto; font-size: 12.5px; margin: 6px 0 0;
  }
  .compare-grid, .judge-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .compare-box, .judge-card { background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
  .compare-box p, .judge-card p { margin: 6px 0 0; font-size: 14px; color: var(--ink-2); }
  .judge-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .table-wrap { overflow-x: auto; }
  .data-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  .data-table th, .data-table td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
  .data-table td { color: var(--ink-2); }
  .data-table th { font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
  .steps-list { display: flex; flex-direction: column; gap: 10px; }
  .step-card { border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; background: var(--surface-2); }
  .step-gap { border-color: rgba(255, 159, 67, 0.5); background: rgba(255, 159, 67, 0.05); }
  .step-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 8px; }
  .step-num { font-family: var(--mono); font-weight: 600; font-size: 11.5px; background: var(--bg); border: 1px solid var(--border-2); color: var(--ink-2); padding: 1px 8px; border-radius: 6px; }
  .step-title { font-weight: 600; flex: 1; }
  .step-text { font-size: 14px; white-space: pre-wrap; color: var(--ink-2); }
  .step-issues { margin: 10px 0 0; padding-left: 18px; color: var(--orange); font-size: 13.5px; }
  .ev-list { display: flex; flex-direction: column; gap: 8px; }
  .ev-item { border-left: 2px solid var(--border-2); background: var(--surface-2); border-radius: 0 10px 10px 0; padding: 10px 14px; }
  .ev-error { border-left-color: var(--red); }
  .ev-warning { border-left-color: var(--amber); }
  .ev-info { border-left-color: rgba(57, 255, 136, 0.6); }
  .ev-header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 4px; }
  .ev-cat { font-family: var(--mono); font-weight: 600; font-size: 11.5px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
  .ev-loc { font-size: 12px; }
  .ev-msg { font-size: 14px; color: var(--ink-2); }
  .comp-box { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin-top: 8px; background: var(--surface-2); }
  .comp-fail { border-color: rgba(255, 92, 122, 0.5); background: rgba(255, 92, 122, 0.05); }
  .muted { color: var(--muted); }
  details { margin-top: 8px; }
  summary { cursor: pointer; font-size: 13px; color: var(--muted); font-weight: 500; }
  summary:hover { color: var(--ink); }
  .report-footer { text-align: center; font-size: 12px; color: var(--muted); padding-top: 8px; }
`;

export function formatHtmlReport(report: ProofCheckReport): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>proofcheck — ${esc(report.verdict)}</title>
  <link rel="icon" href="${logoFaviconDataUri()}">
  <style>${REPORT_CSS}</style>
</head>
<body>
${formatHtmlReportBody(report)}
</body>
</html>
`;
}
