import type { ProofCheckReport, Verdict } from '../types.js';
import { oneLine, plain } from './clean.js';

/** Text from outside on one line, so that it cannot start a heading, HTML or a picture. */
function text(s: string | undefined): string {
  return oneLine(s ?? '').replace(/</g, '&lt;').replace(/!\[/g, '!\\[');
}

/** The same as `code`. */
function code(s: string | undefined): string {
  return `\`${oneLine(s ?? '').replace(/`/g, "'")}\``;
}

/** A block of code, with a fence that its content cannot close. */
function block(s: string, language: string): string[] {
  const inner = plain(s);
  const fence = '`'.repeat(Math.max(3, ...Array.from(inner.matchAll(/`+/g), (m) => m[0].length + 1)));
  return [`${fence}${language}`, inner, fence];
}

export function verdictMeaningPlainEnglish(verdict: Verdict): string {
  if (verdict === 'VERIFIED') {
    return 'Lean 4\'s mathematical kernel checked every step using only standard foundational axioms (no sorry, no custom axioms, no trusted-code escapes), leanchecker replayed the compiled proof, AND independent statement-fidelity checks confirmed the proved theorem matches your claim.';
  }
  if (verdict === 'PROVES SOMETHING ELSE') {
    return 'The Lean code compiles with valid axioms, so it is a real proof of *something* — but NOT of the statement you claimed. Check the exact differences listed below.';
  }
  if (verdict === 'NOT A PROOF') {
    return 'This does not qualify as a valid proof: either Lean could not build it, or it relies on `sorry`/`admit`, custom axioms, `native_decide`, or other trusted-code bypasses.';
  }
  if (verdict === 'INFORMAL: NO GAP FOUND') {
    return 'Adversarial AI reviewers inspected every step and ran small-case checks without finding a logical gap. However, an informal proof is NEVER machine-verified — this is AI opinion, not mathematical certainty.';
  }
  if (verdict.startsWith('INFORMAL: GAP AT STEP')) {
    return 'Adversarial review and/or small-case computation identified a concrete logical error, counterexample, or broken citation in this informal proof.';
  }
  return 'There is no clear answer: the AI judges or reviewers did not agree, a check could not be finished, or the proof gives its own meaning to a standard word or symbol, which proofcheck always leaves to a person. A human mathematician should inspect the highlighted items.';
}

export function formatMarkdownReport(report: ProofCheckReport): string {
  const lines: string[] = [];

  lines.push(`# proofcheck Report — ${report.verdict}`);
  lines.push('');
  lines.push(`> **Verdict:** \`${report.verdict}\``);
  lines.push(`> **Summary:** ${text(report.verdictExplanation)}`);
  lines.push('');
  lines.push(`- **Claim:** ${text(report.claim) || '(none provided)'}`);
  lines.push(`- **Proof source:** ${code(report.proofSource)} (${report.proofKind})`);
  if (report.referenceSource) {
    lines.push(`- **Reference statement:** ${code(report.referenceSource)}`);
  }
  lines.push(`- **Agents used:** ${report.agentsUsed.length > 0 ? report.agentsUsed.join(', ') : 'none (machine checks only)'}`);
  lines.push(`- **Checked at:** ${report.timestamp} (${(report.durationMs / 1000).toFixed(2)}s)`);
  lines.push('');

  lines.push('## What This Verdict Means');
  lines.push('');
  lines.push(verdictMeaningPlainEnglish(report.verdict));
  lines.push('');

  lines.push('## Trust Boundary: Machine-Checked vs. AI Opinion');
  lines.push('');
  lines.push('### Checked by Machine (Deterministic)');
  if (report.trustBoundary.checkedByMachine.length === 0) {
    lines.push('- *(None for this proof)*');
  } else {
    for (const item of report.trustBoundary.checkedByMachine) {
      lines.push(`- [MACHINE] ${text(item)}`);
    }
  }
  lines.push('');
  lines.push('### AI Opinion Only (Non-Deterministic)');
  if (report.trustBoundary.aiOpinionOnly.length === 0) {
    lines.push('- *(None — verdict was decided entirely by machine checks)*');
  } else {
    for (const item of report.trustBoundary.aiOpinionOnly) {
      lines.push(`- [AI OPINION] ${text(item)}`);
    }
  }
  if (report.trustBoundary.notChecked.length > 0) {
    lines.push('');
    lines.push('### Not Checked / Limitations');
    for (const item of report.trustBoundary.notChecked) {
      lines.push(`- ${text(item)}`);
    }
  }
  lines.push('');

  lines.push('## Key Evidence');
  lines.push('');
  if (report.evidence.length === 0) {
    lines.push('- No additional evidence items recorded.');
  } else {
    for (const ev of report.evidence) {
      const loc = ev.file ? ` (${code(`${ev.file}${ev.line ? `:${ev.line}` : ''}`)})` : '';
      const tag = `[${ev.source.toUpperCase()} / ${ev.severity.toUpperCase()}]`;
      lines.push(`- ${tag} **${ev.category}**${loc}: ${text(ev.message)}`);
      if (ev.snippet) {
        lines.push(`  - Code: ${code(ev.snippet)}`);
      }
      if (ev.details) {
        lines.push(`  - Details: ${text(ev.details.replace(/\n/g, ' | '))}`);
      }
    }
  }
  lines.push('');

  if (report.lean) {
    const lean = report.lean;
    lines.push('## Lean 4 Machine Verification');
    lines.push('');
    lines.push(`- **Toolchain:** \`${lean.toolchain}\``);
    lines.push(`- **Build status:** ${lean.built ? 'Succeeded' : 'FAILED'}`);
    lines.push(
      `- **Kernel replay (\`${lean.kernelReplay.tool}\`):** ${
        lean.kernelReplay.ran
          ? lean.kernelReplay.passed
            ? 'PASSED'
            : 'FAILED'
          : 'Not run'
      }`,
    );
    if (lean.secondCheck) {
      const { ran, accepted } = lean.secondCheck;
      lines.push(`- **Second checker (\`nanoda\`):** ${ran ? (accepted ? 'PASSED' : 'FAILED') : 'Not run'}`);
    }
    if (lean.mainTheorem) {
      const thm = lean.mainTheorem;
      lines.push(
        `- **Main theorem:** ${code(thm.name)}${thm.file ? ` (${text(thm.file)}${thm.line ? `:${thm.line}` : ''})` : ''}`,
      );
      lines.push(
        `- **Axioms used:** ${thm.axioms.length > 0 ? thm.axioms.map((a) => code(a)).join(', ') : '*(none)*'}`,
      );
      if (thm.disallowedAxioms.length > 0) {
        lines.push(
          `- **Disallowed axioms:** ${thm.disallowedAxioms.map((a) => code(a)).join(', ')}`,
        );
      }
      lines.push('');
      lines.push('**Formal statement (pretty):**');
      lines.push(...block(`theorem ${oneLine(thm.name)} : ${thm.readableType ?? thm.prettyType}`, 'lean'));
      lines.push('**Desugared explicit kernel type (`pp.notation false`, `pp.explicit true`):**');
      lines.push(...block(thm.explicitType, 'lean'));
      if (thm.localDefinitions.length > 0) {
        lines.push('');
        lines.push('**Local definitions referenced in the statement:**');
        for (const d of thm.localDefinitions) {
          lines.push(
            `- ${code(`${d.kind} ${d.name} : ${d.type}`)}${d.value ? ` := ${code(d.value)}` : ''}`,
          );
        }
      }
    }
    if (lean.referenceComparison) {
      lines.push('');
      lines.push(
        `**Reference statement comparison (\`${lean.referenceComparison.tool}\`):** ${
          lean.referenceComparison.matched ? 'MATCHED' : 'MISMATCH'
        }`,
      );
      lines.push(...block(lean.referenceComparison.diffSummary, 'text'));
    }
    lines.push('');
  }

  if (report.fidelity && report.fidelity.ran) {
    const f = report.fidelity;
    lines.push('## Statement Fidelity Audit (AI Opinion)');
    lines.push('');
    lines.push(`### Blind Plain-English Back-Translation (via \`${f.translatorAgent}\`, claim hidden)`);
    lines.push('');
    lines.push(text(f.backTranslation));
    lines.push('');
    lines.push('### Independent Judges');
    lines.push('');
    for (const j of f.judges) {
      lines.push(`- **${j.modelLabel}:** \`${j.verdict}\` — ${text(j.summary)}`);
    }
    if (f.differences.length > 0) {
      lines.push('');
      lines.push('### Differences Found Between Claim and Proved Statement');
      lines.push('');
      lines.push('| Category | Claimed | Actually Proved | Explanation |');
      lines.push('|---|---|---|---|');
      for (const d of f.differences) {
        const esc = (s: string) => text(s).replace(/\|/g, '\\|');
        lines.push(
          `| ${esc(d.category)} | ${esc(d.claimed)} | ${esc(d.proved)} | ${esc(d.explanation)} |`,
        );
      }
    }
    lines.push('');
  }

  if (report.informal) {
    const inf = report.informal;
    lines.push('## Informal Proof Audit');
    lines.push('');
    lines.push(`- **Reviewers:** ${inf.reviewers.join(', ')}`);
    lines.push(`- **Agreement:** ${inf.agreed ? 'Agreed' : 'Disagreed (escalated)'}`);
    lines.push('');
    lines.push('### Numbered Proof Steps & Adversarial Findings');
    lines.push('');
    for (const step of inf.steps) {
      const stepAttacks = inf.attacks.filter(
        (a) => a.stepNumber === step.number && a.status !== 'ok',
      );
      const badge = stepAttacks.some((a) => a.status === 'gap') ? '⚠️ GAP FLAGGED' : '✓ No gap flagged';
      lines.push(`#### Step ${step.number}: ${text(step.title)} (${badge})`);
      lines.push('');
      lines.push(`> ${plain(step.text).replace(/</g, '&lt;').replace(/!\[/g, '!\\[').replace(/\n/g, '\n> ')}`);
      lines.push('');
      for (const atk of stepAttacks) {
        lines.push(`- **${atk.agent} (${atk.severity ?? 'issue'}):** ${text(atk.issue)}`);
      }
      if (stepAttacks.length > 0) lines.push('');
    }

    if (inf.citations.length > 0) {
      lines.push('### Citation Audit (AI Opinion)');
      lines.push('');
      lines.push('| Citation | Exists? | Matches Usage? | Notes |');
      lines.push('|---|---|---|---|');
      for (const c of inf.citations) {
        const esc = (s: string) => text(s).replace(/\|/g, '\\|');
        lines.push(`| ${esc(c.citation)} | ${c.exists} | ${c.matchesClaim} | ${esc(c.notes)} |`);
      }
      lines.push('');
    }

    if (inf.computationalChecks.length > 0) {
      lines.push('### Small-Case Computational Tests (Machine)');
      lines.push('');
      for (const cc of inf.computationalChecks) {
        lines.push(
          `- **${text(cc.description)}:** ${
            cc.counterexampleFound
              ? 'COUNTEREXAMPLE FOUND'
              : !cc.ran
                ? `Not run. ${text(cc.stderr)}`
                : cc.passed
                  ? 'Small cases passed'
                  : 'Did not pass'
          }`,
        );
        if (cc.stdout) {
          lines.push(...block(cc.stdout, 'text').flatMap((l) => l.split('\n')).map((l) => `  ${l}`));
        }
      }
      lines.push('');
    }

    if (inf.formalizationAttempt) {
      lines.push('### Weakest-Step Lean 4 Formalization Probe');
      lines.push('');
      lines.push(`- ${text(inf.formalizationAttempt.notes)}`);
      if (inf.formalizationAttempt.leanCode) {
        lines.push(...block(inf.formalizationAttempt.leanCode, 'lean'));
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}
