<img src="assets/icon.svg" width="64" height="64" alt="proofcheck logo">

# proofcheck

**Does this math proof actually prove what it claims — or did it cheat?**

`proofcheck` is a local, open-source proof auditor that runs on your own computer. It checks both **Lean 4 formal proofs** (with Lean's own compiler, axiom checker, `leanchecker`, and `lake comparator`) and **informal proofs** (Markdown, LaTeX, PDF, or URL).

It uses the AI CLI subscription you already have installed (**Claude Code**, **Codex CLI**, **Gemini CLI**, or **OpenCode**, invoked headless: `claude -p`, `codex exec`, `gemini -p`, `opencode run`). **There are no API keys, no server of ours, and your proof never leaves your computer except to your own chosen AI CLI.**

---

## Why `proofcheck`?

"It compiles in Lean" is not enough. Common cheats and failure modes include:
- A hidden `sorry` or `admit` (often tucked inside an imported helper file)
- A custom `axiom` or `native_decide` / `@[implemented_by]` / `@[extern]` / `unsafe` / `debug.skipKernelTC`
- A theorem statement that was quietly weakened (`≤` instead of `<`, an unstated extra hypothesis, or a vacuous hypothesis like `n < 0` on `Nat`)
- A shadowed definition (`def Prime (_ : Nat) : Prop := True`), custom notation (`local notation a " < " b => a ≤ b`), or `local instance` overriding standard math
- Confident informal proofs with a real logical gap, sign error, division by zero, or fabricated theorem citation

---

## Quick Start (Fresh Clone)

### Prerequisites
1. **Node.js >= 20** (`node -v`)
2. **At least one AI CLI** installed and logged in (for statement fidelity and informal review):
   - Claude Code (`claude`), Codex CLI (`codex`), Gemini CLI (`gemini`), or OpenCode (`opencode`)
   - *Offline CI / tests require NO subscription — pass `--agent mock` or run `npm test`.*
3. **Lean 4 (`elan`)** for checking `.lean` files and Lean Lake projects:
   ```bash
   curl https://elan.lean-lang.org/elan-init.sh -sSf | sh
   ```
   (Mathlib projects automatically fetch prebuilt caches via `lake exe cache get`.)

### Install & Build

```bash
git clone https://github.com/AdemBenAbdallah/proofcheck.git
cd proofcheck
npm install
npm run build
```

Verify your local setup:
```bash
npx proofcheck setup-lean
npx proofcheck agents
```

### Check a Proof (CLI)

```bash
# Check a Lean 4 proof against a plain-English claim
npx proofcheck bench/lean/honest/02_gauss_sum.lean \
  --claim "For every natural number n, twice the sum of 0..n equals n*(n+1)."

# Check a Lean 4 proof against a formal reference statement (Mathlib, formal-conjectures, or .lean file)
npx proofcheck bench/lean/honest/11_ref_match.lean \
  --ref bench/lean/refs/mul_add_ref.lean \
  --claim "For all natural numbers a, b, c, a * (b + c) = a * b + a * c."

# Check an informal proof (.md, .tex, .txt, .pdf, or public URL)
npx proofcheck bench/informal/flawed/05_div_by_zero.md \
  --claim "2 = 1"

# Pick a specific AI CLI (default: auto-detect; uses 2 different CLIs as independent judges when available)
npx proofcheck proof.lean --claim "..." --agent claude
npx proofcheck proof.lean --claim "..." --agent codex
npx proofcheck proof.lean --claim "..." --judges claude,codex
```

Every run writes three reports (customize prefix with `--out <prefix>`):
- `proofcheck-report.md` (Markdown)
- `proofcheck-report.json` (machine-readable JSON)
- `proofcheck-report.html` (self-contained HTML page readable by non-mathematicians)

### Launch the Local Web UI

```bash
npx proofcheck ui
```

Opens a drag-and-drop web app bound strictly to `http://127.0.0.1:4173` (loopback only, zero external scripts or CDNs).

### Use It From Any AI Agent (MCP)

`proofcheck mcp` runs proofcheck as an MCP server over stdio (no network port). Any MCP app (T3 Code, Claude Code, Codex, Cursor...) then gets two tools:
- `check_proof`: give it a `claim` and a `proof_path` (or `proof_text`), get back the verdict, the evidence and paths to the reports (saved in `~/.cache/proofcheck/reports`).
- `proofcheck_status`: which AI CLIs and which Lean install proofcheck can see.

First make the `proofcheck` command available everywhere (run once, inside this folder):
```bash
npm link
```

Then add it to your app. For example, Claude Code:
```bash
claude mcp add proofcheck -- proofcheck mcp
```
Codex (`~/.codex/config.toml`):
```toml
[mcp_servers.proofcheck]
command = "proofcheck"
args = ["mcp"]
```
Other apps: command `proofcheck`, arguments `mcp`. If the app can't find `proofcheck` on its PATH, use the full paths instead: `node /path/to/proofcheck/dist/src/cli.js mcp`.

Note: a check takes 1–5 minutes and calls your AI CLI, so an agent using this tool is one AI asking another AI.

### Run the Offline Test Suite (No Subscription Needed)

```bash
npm test
```

### Run the 45-Case Benchmark

```bash
# Auto-detect installed CLIs (uses 2 independent CLIs if available)
npm run bench

# Run specifically with Claude CLI or Codex CLI
npm run bench -- --agent claude
npm run bench -- --agent codex

# Run offline with mock agent
npm run bench -- --agent mock
```

The benchmark enforces a hard rule of **ZERO false `VERIFIED` verdicts on any trap** and at least **90% overall accuracy** across all 45 cases (11 honest Lean proofs, 18 Lean traps covering every cheat, 6 honest informal proofs, and 10 flawed informal proofs including linked public AI-math failure cases).

---

## What Each Verdict Means (in Plain English)

| Verdict | Meaning |
|---|---|
| **`VERIFIED`** | **Machine + AI agreement.** Lean 4 compiled the proof with the pinned toolchain, every axiom is in `{propext, Classical.choice, Quot.sound}` (no `sorry`, no `admit`, no custom axioms, no `native_decide`, no `implemented_by`/`extern`/`unsafe`/`debug.skipKernelTC`), `leanchecker` replayed the compiled `.olean` cleanly into the Lean kernel, **and** either a reference formal statement matched term-by-term (`lake comparator` / kernel definitional equality) or both independent statement-fidelity judges confirmed the formal statement matches your claim. |
| **`PROVES SOMETHING ELSE`** | **Compiles, but wrong statement.** The Lean file is a real, axiom-clean proof of *something*, but NOT of what was claimed — for example, `≤` instead of `<`, an unstated extra hypothesis, a vacuous premise (`n < 0` on `Nat`), a redefined term (`def Prime := True`), a custom notation/local instance override, or a mismatch with `--ref`. The report shows the exact difference. |
| **`NOT A PROOF`** | **Failed machine checks.** The Lean code either failed to build, used `sorry`/`admit` (directly or in an imported file), used a disallowed axiom, used `native_decide` or trusted-code escapes (`implemented_by`, `extern`, `unsafe`, `debug.skipKernelTC`), or failed `leanchecker` kernel replay. |
| **`INFORMAL: NO GAP FOUND`** | **AI review only — NOT formally verified.** Two adversarial reviewers inspected every numbered step, checked cited theorems, and ran small-case Python tests without finding a gap. `proofcheck` **never** calls an informal proof `VERIFIED` or "correct". |
| **`INFORMAL: GAP AT STEP n`** | **Concrete flaw found.** Adversarial reviewers, citation audit, and/or local Python small-case counterexample testing identified a gap at Step `n`. |
| **`NEEDS EXPERT`** | **Human review required.** The independent AI judges disagreed on whether the formal statement matches your claim (or informal reviewers disagreed on a step), or a suspicious local definition/instance touched the statement. |

---

## What `proofcheck` CANNOT Promise

Being honest about the trust boundary is the entire point of this tool:

1. **Statement fidelity without a formal reference is AI opinion, not mathematical certainty.** When you supply a plain-English `--claim` without a formal `--ref` statement, Lean verifies the *proof* by machine, while blind back-translation + two independent AI judges check whether the *formal statement* means what your English sentence means. Subtle mathematical conventions can still fool LLMs; use `--ref` (e.g., from Mathlib or `google-deepmind/formal-conjectures`) whenever you want a 100% machine-checked statement match.
2. **Informal proofs are never proved correct.** `INFORMAL: NO GAP FOUND` means "two adversarial AI reviewers and small-case Python tests didn't break it" — NOT "this proof is true." Subtle gaps in deep research papers can escape LLMs.
3. **Citation checks use your AI CLI's knowledge, not a live library search.** Because `proofcheck` makes zero outbound API calls of its own, citation checks can catch famous fabricated theorems and misquoted classic results, but cannot guarantee obscure recent arXiv papers exist or match verbatim.
4. **Trusting the Lean kernel & toolchain.** Like every Lean verification pipeline, `VERIFIED` assumes Lean 4's kernel, `leanchecker`, and the standard axioms (`propext`, `Classical.choice`, `Quot.sound`) are sound.
5. **Privacy boundary.** `proofcheck` has zero telemetry, zero API keys, and zero servers. When verifying local files, nothing leaves your computer except the prompt sent to your own locally-installed AI CLI (`claude`, `codex`, `gemini`, or `opencode`). If you explicitly pass an `http(s)://` URL as `<proof>`, `proofcheck` performs a read-only `GET` to download that public input (disable with `--no-fetch`).

---

## License

MIT
