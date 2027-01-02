<img src="assets/logo.png" width="80" height="80" alt="proofcheck logo">

# proofcheck

**Does this math proof really prove what it claims, or did it cheat?**

proofcheck runs on your own computer. Give it a proof and one sentence saying what the proof should prove, and it gives you back one clear answer. It works with Lean 4 proofs and with written proofs (Markdown, LaTeX, PDF).

It uses the AI you already pay for (Claude Code, Codex, Gemini CLI or OpenCode). No API keys, no account, no server of ours.

**Think you can fool it?** [Send your sneakiest proof](CHALLENGE.md). If it works, it gets published with your name.

---

## Quick start

**1. Install** (needs [Node.js](https://nodejs.org) 20 or newer, and git)

```bash
git clone https://github.com/AdemBenAbdallah/proofcheck.git && npm install --prefix proofcheck && npm install -g ./proofcheck
```

That makes the `proofcheck` command work from any folder. Keep the new `proofcheck` folder, because the command runs from it. To update, run `git pull && npm install` in that folder.

**2. Add the programs it uses**

proofcheck runs these on your computer, and they have their own installers:

| Program | Needed for | How to get it |
|---|---|---|
| One AI CLI, installed and logged in: `claude`, `codex`, `gemini` or `opencode` | every check | the one you already pay for |
| **Lean** | Lean proofs | `curl https://elan.lean-lang.org/elan-init.sh -sSf \| sh` |
| **bubblewrap**, the sandbox (Linux only) | Lean proofs | `sudo apt install bubblewrap`, or `sudo pacman -S bubblewrap` |
| `pdftotext` | PDF proofs only | `sudo apt install poppler-utils`, or `sudo pacman -S poppler` |

On **macOS** there is no sandbox yet, so proofcheck checks written proofs there but refuses Lean proofs, unless you pass `--no-sandbox` for a proof you trust. On **Windows**, use it inside WSL.

Then see what it found:

```bash
proofcheck agents       # which AI CLIs?
proofcheck setup-lean   # is Lean ready, and the sandbox?
```

**3. Check a proof**

Try one that cheats. It claims `<` but only proves `≤`:

```bash
echo 'theorem sneaky (n : Nat) : n ≤ n + 1 := Nat.le_succ n' > sneaky.lean
proofcheck sneaky.lean --claim "For every natural number n, n < n + 1."
# → PROVES SOMETHING ELSE
```

You get the answer in the terminal, plus a full report in three files: `proofcheck-report.html` (easiest to read), `.md` and `.json`.

<details>
<summary>If Lean proofs fail on Ubuntu 24.04 with a <code>bwrap</code> "Permission denied" error</summary>

Ubuntu 24.04 blocks bubblewrap until you load a profile that Ubuntu ships:

```bash
sudo apt install apparmor-profiles
sudo cp /usr/share/apparmor/extra-profiles/bwrap-userns-restrict /etc/apparmor.d/
sudo apparmor_parser -r /etc/apparmor.d/bwrap-userns-restrict
```

</details>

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

**Any other app**: the command is `proofcheck` and the argument is `mcp`. If the app can't find `proofcheck`, give it the full path that `which proofcheck` prints.

The agent gets a `check_proof` tool (give it a claim and a proof file or text) and a `proofcheck_status` tool.

---

## Useful options

| Option | What it does |
|---|---|
| `--agent claude` | Choose the AI: `claude`, `codex`, `gemini`, `opencode` (default: whichever is installed) |
| `--judges claude,codex` | Use two different AIs as judges. Most reliable. Always give two: `claude,claude` asks the same one twice. |
| `--no-sandbox` | Run the proof's code without the sandbox. Only for proofs you trust (see below). |
| `--ref official.lean` | Compare against an official statement, for example from Mathlib. The match is then checked fully by computer. |
| `--out myreport` | Name of the report files |

Run `proofcheck --help` for everything.

In a script, read the verdict from `--json`: the command also ends with exit code 0 when the answer is NOT A PROOF.

---

## What the answers mean

| Answer | Meaning |
|---|---|
| **VERIFIED** | Lean checked the proof, nothing was faked, and it proves exactly your claim. |
| **PROVES SOMETHING ELSE** | The proof is real, but for a different statement (for example `≤` instead of `<`, or an extra assumption). The report shows the difference. |
| **NOT A PROOF** | It doesn't build, or it cheats: `sorry`, an extra axiom, `native_decide` or similar tricks. |
| **INFORMAL: GAP AT STEP n** | A written proof with a real mistake at step n. |
| **INFORMAL: NO GAP FOUND** | A written proof that the reviewers couldn't break. This is **not** a guarantee that it is correct. |
| **NEEDS EXPERT** | No clear answer. The AI judges disagreed, a check could not finish, or the proof gives its own meaning to a word like `Prime` or a symbol like `+`. A human should look. |

---

## How it works

**Lean proofs.** The computer does the hard checking, with no AI involved:
- it builds the proof with Lean, inside a sandbox (building a Lean file runs the code in it, see below)
- it scans every file, imported ones included, for cheats (`sorry`, extra axioms, `native_decide`, trusted-code tricks, redefined words, notation tricks)
- it lists the axioms the theorem uses (only the 3 standard ones are allowed)
- it checks the compiled proof again with Lean's kernel, and then a third time with [nanoda](https://github.com/ammkrn/nanoda_lib), a checker that shares no code with Lean. nanoda comes with Lean 4.36 and newer. With an older version, the answer says under "Not checked" that this check didn't run.
- it uses **its own copy of Mathlib** and the other official packages (from the `leanprover` and `leanprover-community` GitHub organisations), never the one in the project. Only commits of their main branch or releases count. Anything else, like a project's own folder called `Mathlib`, is part of the proof: every definition in it is shown to the judges.

Then it checks that the theorem says what you claimed. An AI translates the theorem back into plain English **without seeing your claim**, and two separate AI judges compare that with your sentence. If they disagree, the answer is NEEDS EXPERT.

**Written proofs.** The reviewers get the text that a reader sees: no comments, and the files that a LaTeX document includes. The proof is split into numbered steps. Two AI reviewers try to break each step, cited theorems are checked, and small cases are tested by running Python. A written proof never gets VERIFIED.

**When in doubt, it says no.** An AI can stop a proof from being VERIFIED, but it can never overrule a failed computer check. And if the theorem uses a definition the proof wrote itself under a standard math name (like `Prime` or `Even`), or its own version of `<`, `≤`, `+` and the like, or one that Lean doesn't normally use for those numbers, the answer is at most NEEDS EXPERT, whatever the AI judges say.

**The sandbox.** Building a Lean file runs any code inside it (`#eval`, `run_cmd`, macros, `lakefile.lean`). So proofcheck runs Lean, and the AI-written Python checks, inside bubblewrap: your home folder is replaced by an empty one, your API keys are removed, programs running on your computer can't be reached, the rest of the system is read-only, and there is no network. Of your files it sees only the proof's own folder (and, in a git repository, a neighbouring folder that its lakefile names). A project is compiled from its source, in a copy that proofcheck makes: compiled files that came with it are never used, and nothing is written in the project itself.

A proof that uses more than 80% of your memory, or fills more than 10 GB of disk, is stopped and gets no verdict. If your own project really needs more, set `PROOFCHECK_MAX_MEMORY_GB` or `PROOFCHECK_MAX_DISK_GB`. There is no verdict either when your computer runs out of memory and the system kills Lean: close other programs and try again.

The network is used only to download packages. proofcheck does that in a folder of its own, where no code from the project runs. It gets the Mathlib files that the proof imports, once per Mathlib version, and keeps them in `~/.cache/proofcheck/packages` (delete that folder whenever you like). It also refuses a project that asks for an unofficial version of Lean.

For your own project, which may take long to compile again, you can use its packages and compiled files as they are: set `PROOFCHECK_TRUST_PROJECT_PACKAGES=1`. The report then says so.

Without bubblewrap (macOS, Windows), proofcheck refuses to build a proof unless you pass `--no-sandbox`. Only do that for proofs you trust.

---

## What it can't promise

- **Matching your sentence is AI opinion.** Lean proves the proof is valid, but whether the theorem matches your English sentence is judged by AI. Use `--ref` with an official statement if you need certainty.
- **Written proofs are never proven correct.** "No gap found" means "we tried and couldn't break it".
- **Citation checks rely on the AI's knowledge.** They catch made-up famous theorems, not every obscure paper.
- **It trusts Lean itself** to turn your file into the right theorem, and the ready-made files of the official packages, which it downloads from Mathlib's own cache.
- **The sandbox is Linux only** for now.

**Privacy:** your proof only goes to your own AI CLI. proofcheck has no telemetry and no server. The one exception is when you give it a web link as the proof: then it downloads that page.

---

## Tests and benchmark

From the `proofcheck` folder:

```bash
npm test                                         # offline, no AI subscription needed
npm run bench -- --judges claude,codex           # the main benchmark
```

proofcheck was attacked on purpose before release: fake `Mathlib` folders, hidden `sorry`,
home-made axioms, code that fakes the inspection report, theorems that are only true because of
Lean's junk values (3 − 5 = 0 on natural numbers), prompt injection, fake PDFs, and real Mathlib
IMO proofs paired with subtly wrong claims.

Some of those attacks worked at first. The holes were fixed, and then everything was run again.
**In the last full run, on 2 January 2027, all 512 verdicts were right, and none of the 390 cheats and traps
got VERIFIED or NO GAP FOUND.** Every case that needs an AI was judged three times, with the same result. We
also tried 118 new cases that were not used to fix anything. None of their 65 traps got a pass, and 114 of the 118 answers were right. The other four are
honest proofs that define their own `+`, `<` or "prime", which proofcheck always sends to a person.

**What that doesn't tell you:** how often proofcheck misses a cheat of a new kind. We fixed the tool until
it passed the 512 cases, and 158 of the 390 are the same six simple cheats put into 28 proofs. Claude was
the only judge, as helper agents of the session that maintains proofcheck and not as the `claude` program,
and it also wrote the new cases. Cheats from other people are the real test, so they get [their own results](bench/outside/RESULTS.md).

**[What is certain, what is a judgment, and the evidence](bench/evidence/README.md)**: every answer of all three
runs, and how to repeat them.

Every hole found, how it was fixed, and what is still not covered: [bench/RESULTS.md](bench/RESULTS.md).

---

## License

MIT
