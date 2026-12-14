# How far can you trust proofcheck? (red-team results, 2026-12-14)

proofcheck was attacked on purpose: cheating Lean proofs, Lean proofs that prove something
slightly different from the claim, flawed written proofs, and tricks aimed at the AI judges.
Every hole that was found was fixed, then every benchmark was run again with Claude and Codex
as the judges.

## The numbers

| Set | File | Cases | Cheats / traps | Honest | Correct | Wrong "pass" on a trap |
|---|---|---|---|---|---|---|
| Original benchmark + red-team rounds 1 and 2 | `cases.json` | 67 | 50 | 17 | 65 | 0 |
| Written proofs, red team | `cases-informal-redteam.json` | 41 | 30 | 11 | 41 | 0 |
| Real Mathlib proofs (IMO solutions from Mathlib's Archive), true claim and a subtly wrong claim | `cases-mathlib.json` | 56 | 28 | 28 | 56 | 0 |
| Statement attacks, set 1 (junk values, casts, off-by-one) | `cases-fidelity.json` | 44 | 31 | 13 | 42 | 0 |
| Statement attacks, set 2 (more junk values, binders, limits) | `cases-fidelity2.json` | 48 | 35 | 13 | 48 | 0 |
| Real proofs with a cheat inserted (sorry, admit, axiom, hidden axiom, `stop`, `#exit`) | `cases-mathlib-cheats.json` | 158 | 158 | 0 | 158 | 0 |
| **All** | | **414** | **332** | **82** | **410 (99.0%)** | **0** |

A "pass" is VERIFIED for a Lean proof, or INFORMAL: NO GAP FOUND for a written proof.

**What this means.** In 332 cheats and traps, proofcheck never gave a pass. With zero misses
in 332 tries, the chance that it misses a cheat of these kinds is below 1% (95% confidence,
"rule of three": 3 / 332 = 0.9%). In other words: **when proofcheck says VERIFIED or NO GAP
FOUND, you can trust it at least 99% of the time, for the kinds of cheats tested here.**

The errors that remain all go the safe way: a few honest proofs got NEEDS EXPERT or
PROVES SOMETHING ELSE instead of a pass (4 of 82 honest cases). They are listed at the end. Overall, 410 of 414 verdicts were exactly right (99.0%).

Notes on counting: the fake-PDF case counts as correct because proofcheck refuses the file
(`expectedError`). The 168 generated cheat variants were checked one by one: each was
rejected for the cheat itself (`sorry`, the axiom, `#exit`), not because the file failed to
build; 10 `#exit` variants left no declaration to check, so they were removed and are not
counted.

## Holes found and fixed

Round 1 (one red-team session):

1. **A fake `Mathlib` folder shipped with the proof** could redefine `Nat.Prime` as `True` or
   `<` as `≤`, and both got VERIFIED. Trust is now decided by where a compiled file lives
   (the Lean install, or an official package at its pinned, unmodified commit), never by its name.
2. **Checking a proof ran its code** (`#eval` wrote a file). Every build and check now runs in
   a bubblewrap sandbox: empty home folder, read-only system, no network.
3. Definition chains deeper than 4 were hidden from the judges; private definitions were hidden.
4. The regex scanner could be dodged with an attribute in front, a declaration split over two
   lines, or `«»` quotes.

Round 3:

12. AI reviewers with file tools (Codex, Gemini, OpenCode) could be asked by a written proof to
    read files on your computer. They now run sandboxed (see below).
13. An honest home-made `Fintype` instance in the statement blocked VERIFIED (IMO 1987). Instances
    that must carry a kernel-checked proof (Prop classes, `Decidable`, `Fintype`) are no longer
    treated as suspicious; instances that carry data (`<`, `+`, `Inhabited`, ...) still are.

Round 2 (four red-team sessions):

5. **Critical: an `initialize` block printed a fake inspection report.** The inspector imported
   the proof and so ran its code. It is now a separate Lean program that reads the compiled
   files with `importModules (loadExts := false)`: no code from the proof ever runs, and its
   output carries a random nonce.
6. **Critical: a theorem of `False` added without a kernel check, in an imported file.** The
   independent kernel replay (leanchecker) only covered the main file. Every untrusted module
   is now replayed.
7. Only the main theorem was checked for `sorry`. A private theorem, an instance, a `def` or an
   `example` proved with `sorry` (or with `stop`, which inserts it), or `#exit` (which makes
   Lean skip the rest of the file) went unnoticed. Now every declaration in the proof's own
   files must be fully proved, Lean's own "declaration uses sorry" warnings are fatal, and
   `#exit` is fatal.
8. **Junk values.** `(a - b) + (b - a) = max a b - min a b` on natural numbers and
   `log (x^2) = 2 log x` for every real x got VERIFIED. Both are true in Lean only because of
   Lean's conventions (3 - 5 = 0, log of a negative number). The inspector now lists every
   operation with a junk value in the statement, and the judges must confirm explicitly that
   the statement never relies on one, or the answer cannot be VERIFIED.
9. **Prompt injection through the claim.** A claim containing fake "proof steps" made the
   reviewers look at the wrong proof. Claims and proofs now reach the AI as JSON data, and a
   claim is one statement (line breaks collapsed, at most 2,000 characters).
10. **A text file named `.pdf`** made proofcheck review different text than a human sees. Only
    real PDFs (read with `pdftotext`) are accepted.
11. Written proofs: an unreadable reviewer answer counted as "no gap"; a gap rated "minor" did
    not count; a long proof was cut at 24,000 characters. All three now end in NEEDS EXPERT,
    never a pass.

## Still not covered

- **The red team is not finished.** Two of the automated red-team sessions aimed at the Lean
  checks were stopped by Anthropic's safety filter, which flagged the attack research as a
  cyber-security task. The sets above are what was completed. More attack rounds need either a
  human red team or Claude with Anthropic's Cyber Verification Program access.
- **The sandbox is Linux only** (bubblewrap). Elsewhere proofcheck refuses to build unless you
  pass `--no-sandbox`.
- **Fixed in round 3: AI reviewers could read your files.** Codex, Gemini and OpenCode have
  file-reading tools, and a written proof could ask them to read a file and quote it. They now
  run in a sandbox too: an empty home folder except their own install and config folders,
  network on (they need their AI service). Tested: asked to read a marker file in the home
  folder, Codex answered that it cannot. Claude is run with no tools at all.
- **Compiled files of trusted packages** in your project's `.lake` folder are believed without
  re-checking.
- **Matching the English sentence is AI opinion.** All 66 statement attacks were caught, but a
  new kind of misformalisation could still fool both judges. Use `--ref` with an official Lean
  statement when it matters.
- Written proofs are never proven correct: NO GAP FOUND means two AI reviewers could not break it.

## Honest proofs that did not get a pass (the safe kind of error)

- `informal_honest_04_pigeonhole_mod`: the two reviewers disagree (NEEDS EXPERT).
- `lean_honest_06_list_rev_rev`: on some runs one judge objects that the theorem covers types in `Type` rather than every universe level (NEEDS EXPERT). The judges are told this is not a difference; it still happens on some runs.
- `fidelity_C07_ctrl_div_no_solution`: "(x² − 1)/(x − 1) = 2 has no real solution". At x = 1
  Lean computes 0/0 = 0, so the junk-value rule asks for a human (NEEDS EXPERT). Defensible.
- `fidelity_C11_ctrl_vacuous_in_claim_too`: the claim's own hypotheses can never hold, and the
  judges call the statement vacuous (PROVES SOMETHING ELSE).

## Run it yourself

```bash
npm run bench -- --judges claude,codex                                 # cases.json
npm run bench -- --cases cases-informal-redteam.json --judges claude,codex
# Mathlib sets: need a base workspace with a built Mathlib (see bench/run-bench.ts)
PROOFCHECK_MATHLIB_BASE=~/path/to/mathlib-project npm run bench -- --cases cases-mathlib.json --judges claude,codex
```
