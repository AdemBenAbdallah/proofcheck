<img src="assets/logo.png" width="80" height="80" alt="proofcheck logo">

# proofcheck

**Does this math proof really prove what it claims, or did it cheat?**

proofcheck runs on your own computer. Give it a proof and one sentence saying what the proof should prove, and it gives you back one clear answer. It works with Lean 4 proofs and with written proofs (Markdown, LaTeX, PDF).

It uses the AI you already pay for (Claude Code, Codex, Gemini CLI or OpenCode). No API keys, no account, no server of ours.

---

## Quick start

You need **Node.js 20+**, **Lean** (for Lean proofs), and at least one AI CLI that is installed and logged in (`claude`, `codex`, `gemini` or `opencode`).

**1. Install**

```bash
curl https://elan.lean-lang.org/elan-init.sh -sSf | sh   # Lean, if you don't have it

git clone https://github.com/AdemBenAbdallah/proofcheck.git
cd proofcheck
npm install
npm run build
npm link            # makes the `proofcheck` command work from any folder
```

**2. Check your setup**

```bash
proofcheck setup-lean   # is Lean ready?
proofcheck agents       # which AI CLIs were found?
```

**3. Check a proof**

```bash
proofcheck my_proof.lean --claim "For every natural number n, n < n + 1."
```

You get the answer in the terminal, plus a full report in three files: `proofcheck-report.html` (easiest to read), `.md` and `.json`.

Try it on one of the included examples. This proof secretly proves something weaker than it claims:

```bash
proofcheck bench/lean/traps/12_weakened_le_vs_lt.lean --claim "For every natural number n, n < n + 1."
# → PROVES SOMETHING ELSE
```

---

## Use it from your AI agent (MCP)

proofcheck can be a tool inside Claude Code, Codex, T3 Code, Cursor or any MCP app. Then you can just ask your agent: *"use proofcheck to check this proof"*.

**Claude Code**

```bash
claude mcp add --scope user proofcheck -- proofcheck mcp
```

**Codex**: add this to `~/.codex/config.toml`

```toml
[mcp_servers.proofcheck]
command = "proofcheck"
args = ["mcp"]
```

**Any other app**: the command is `proofcheck` and the argument is `mcp`. If the app can't find `proofcheck`, use full paths: `node /path/to/proofcheck/dist/src/cli.js mcp`.

The agent gets a `check_proof` tool (give it a claim and a proof file or text) and a `proofcheck_status` tool.

---

## Useful options

| Option | What it does |
|---|---|
| `--agent claude` | Choose the AI: `claude`, `codex`, `gemini`, `opencode` (default: whichever is installed) |
| `--judges claude,codex` | Use two different AIs as judges. Most reliable. |
| `--ref official.lean` | Compare against an official statement, for example from Mathlib. The match is then checked fully by computer. |
| `--out myreport` | Name of the report files |

Run `proofcheck --help` for everything.

---

## What the answers mean

| Answer | Meaning |
|---|---|
| **VERIFIED** | Lean checked the proof, nothing was faked, and it proves exactly your claim. |
| **PROVES SOMETHING ELSE** | The proof is real, but for a different statement (for example `≤` instead of `<`, or an extra assumption). The report shows the difference. |
| **NOT A PROOF** | It doesn't build, or it cheats: `sorry`, an extra axiom, `native_decide` or similar tricks. |
| **INFORMAL: GAP AT STEP n** | A written proof with a real mistake at step n. |
| **INFORMAL: NO GAP FOUND** | A written proof that the reviewers couldn't break. This is **not** a guarantee that it is correct. |
| **NEEDS EXPERT** | The AI judges disagreed. A human should look. |

---

## How it works

**Lean proofs.** The computer does the hard checking, with no AI involved:
- it builds the proof with Lean
- it scans every file, imported ones included, for cheats (`sorry`, extra axioms, `native_decide`, trusted-code tricks, redefined words, notation tricks)
- it lists the axioms the theorem uses (only the 3 standard ones are allowed)
- it re-checks the result with Lean's independent checker

Then it checks that the theorem says what you claimed. An AI translates the theorem back into plain English **without seeing your claim**, and two separate AI judges compare that with your sentence. If they disagree, the answer is NEEDS EXPERT.

**Written proofs.** The proof is split into numbered steps. Two AI reviewers try to break each step, cited theorems are checked, and small cases are tested by running Python. A written proof never gets VERIFIED.

**When in doubt, it says no.** An AI can stop a proof from being VERIFIED, but it can never overrule a failed computer check.

---

## What it can't promise

- **Matching your sentence is AI opinion.** Lean proves the proof is valid, but whether the theorem matches your English sentence is judged by AI. Use `--ref` with an official statement if you need certainty.
- **Written proofs are never proven correct.** "No gap found" means "we tried and couldn't break it".
- **Citation checks rely on the AI's knowledge.** They catch made-up famous theorems, not every obscure paper.
- **It trusts Lean itself**, like every Lean tool does.

**Privacy:** your proof only goes to your own AI CLI. proofcheck has no telemetry and no server. The one exception is when you give it a web link as the proof: then it downloads that page.

---

## Tests and benchmark

```bash
npm test                          # offline, no AI subscription needed
npm run bench -- --agent claude   # 45 example proofs with known answers
```

The benchmark has 11 honest Lean proofs, 18 Lean proofs that cheat on purpose, 6 honest written proofs, and 10 written proofs with real mistakes (some from public AI-math failures). Results: Claude 43/45 correct, Codex 44/45, and **no cheating proof was ever marked VERIFIED**.

---

## License

MIT
