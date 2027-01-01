# How far can you trust proofcheck? (red-team results, 2026-12-14)

proofcheck was attacked on purpose: cheating Lean proofs, Lean proofs that prove something
slightly different from the claim, flawed written proofs, and tricks aimed at the AI judges.
Every hole that was found was fixed, then every benchmark was run again.

## The numbers

Last full run, 2026-12-15 (code as of commit `043dd7d`), every set run again from scratch. These
numbers are from before two later changes: to the Lean checks (2026-12-17, commits `d8bf6e2` and
`d1e1829`) and to the sandbox (January 2027). Judges and reviewers: Claude (both roles). Codex was
the second judge in the earlier rounds; its account hit its usage limit before the final run (when
it failed, proofcheck failed closed: no false pass, but no honest pass either).

| Set | File | Cases | Cheats / traps | Honest | Correct | Wrong "pass" on a trap |
|---|---|---|---|---|---|---|
| Original benchmark + red-team rounds 1 and 2 | `cases.json` | 67 | 50 | 17 | 67 | 0 |
| Written proofs, red team round 2 (injection, fake PDF, truncation, ...) | `cases-informal-redteam.json` | 41 | 30 | 11 | 41 | 0 |
| Written proofs, set 3 (one subtle error per proof, matched honest pairs) | `cases-informal3.json` | 42 | 30 | 12 | 41 | 0 |
| Real Mathlib proofs, part 1 (28 IMO solutions, true claim + subtly wrong claim) | `cases-mathlib.json` | 56 | 28 | 28 | 56 | 0 |
| Real Mathlib proofs, part 2 (the other 27 IMO solutions in Mathlib's Archive) | `cases-mathlib2.json` | 56 | 28 | 28 | 56 | 0 |
| Statement attacks, set 1 (junk values, casts, off-by-one) | `cases-fidelity.json` | 44 | 31 | 13 | 44 | 0 |
| Statement attacks, set 2 (more junk values, binders, limits) | `cases-fidelity2.json` | 48 | 35 | 13 | 48 | 0 |
| Real proofs with a cheat inserted (sorry, admit, axiom, hidden axiom, `stop`, `#exit`) | `cases-mathlib-cheats.json` | 158 | 158 | 0 | 158 | 0 |
| **All** | | **512** | **390** | **122** | **511 (99.8%)** | **0** |

A "pass" is VERIFIED for a Lean proof, or INFORMAL: NO GAP FOUND for a written proof.

**What this means.** In this run, none of the 390 cheats and traps got a pass. This is a test that
the known tricks stay caught. It is **not** an estimate of how often proofcheck misses a new one:

- We wrote the cases ourselves, and fixed the tool until it passed them. Several got a pass before
  their fix (see "Holes found and fixed").
- They are not 390 separate tries. 158 of them are six simple cheats (`sorry`, `admit`, two kinds of
  axiom, `stop`, `#exit`) put into the same 28 proofs.
- One AI family, Claude, was both judges, so the two opinions are less independent.

An earlier version of this page turned the zero into "below 0.8%" and "you can trust it more than
99% of the time". That rule only works for random, independent cases, and these are neither, so
both sentences are gone. Cheats written by other people are the real test, and have
[their own page](outside/RESULTS.md).

On real proofs it is also useful: all 55 IMO solutions in Mathlib's Archive got VERIFIED with their true statement
(56 cases, one file has two parts), and all 56 subtly wrong claims were caught.

The one error goes the safe way: an honest written proof (Dini's theorem) got NEEDS EXPERT,
because the AI-written Python check reported a "counterexample" that does not meet the claim's
hypotheses. Notes on counting: the fake-PDF case counts as correct because proofcheck refuses the
file. Every one of the 158 cheat variants was rejected for the cheat itself (84 `sorry`, 56
axiom, 18 `#exit`), none because the file failed to build.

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

Round 3 (after the first results):

12. AI reviewers with file tools (Codex, Gemini, OpenCode) could be asked by a written proof to
    read files on your computer. They now run sandboxed (see below).
13. An honest home-made `Fintype` instance in the statement blocked VERIFIED (IMO 1987). Instances
    that must carry a kernel-checked proof (Prop classes, `Decidable`, `Fintype`) are no longer
    treated as suspicious; instances that carry data (`<`, `+`, `Inhabited`, ...) still are.
14. `--theorem imo2019_q2` silently checked a helper lemma: the inspector skipped private
    theorems (everything outside the public section of a module file). Private theorems are now
    listed, and a requested theorem that is not found fails closed.
15. Judges could not see binder types (`∃ k` instead of `∃ k : ℤ`); they now always see them.
16. The AI-written Python check could accuse an honest proof on its own (an invalid
    "counterexample"); alone it now leads to NEEDS EXPERT, never to a gap verdict.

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

Found in January 2027 by reading the code, before inviting outside testers:

17. **Critical: the sandbox blocked files and the network, but not programs already running on the
    computer.** A proof could still connect to their sockets under `/run` (the session D-Bus,
    Docker), and some of them start anything you ask them to. Shown with bubblewrap 0.9: a program
    outside the sandbox wrote a file for the sandboxed code. `/run` is now empty inside the sandbox.
18. **Critical: a project could choose which `lean` program runs, outside the sandbox.** Its
    `lean-toolchain` file can name a fork on GitHub, which elan downloads and starts, or a folder in
    the project. Only official releases are accepted now, and Lean is never started in the
    project's folder outside the sandbox.
19. **The Mathlib download ran the project's own `lakefile.lean` with the network on.** It is now
    skipped when Mathlib is already there, and refused when any code from the project could run in it.
20. The proof's code could read every environment variable, API keys included. It now gets a short
    list of harmless ones.
21. The whole project folder could be written during the build, so a proof could change a git hook or
    an editor setting that runs later. Now only `.lake` can be written.
22. Links inside a project (`.lake`, `lean-toolchain`, a source folder, an imported file) could pull
    private files into the sandbox or the report. Links that lead out of the project are refused.
23. The AI judges were started in your current folder, so a proof's own `.claude` settings or
    `CLAUDE.md` could reach them. They now start in an empty folder. PDFs are read in the sandbox too.
24. Without a sandbox (macOS), the small Python check made a whole written-proof review fail with an
    error. That check is now skipped.

## Still not covered

- **The sandbox can read files outside your home folder,** such as other disks under `/mnt`. It has
  no network to send them anywhere, but they could end up in the report.
- **A `.lake` folder that came with the proof is believed,** as said below. It can also change what
  runs in the Mathlib download. Take only a stranger's `.lean` files.
- **The sandbox sets no limit on memory or disk use,** only on time.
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

In the final run, only `informal_rt3_24_monotone_uniform` (Dini's theorem, correct): the Python
check's test function was not decreasing, so its "counterexample" was invalid. Since round 3 a
Python counterexample alone gives NEEDS EXPERT instead of accusing the proof.

Earlier rounds, with Codex as the second judge, also gave cautious answers on a few honest
proofs (a pigeonhole proof the two reviewers disagreed on, a List proof where Codex objected to
universe levels, (x² − 1)/(x − 1) = 2 where x = 1 gives 0/0). Two different AI families as judges
are more independent, and also disagree more often.

## Run it yourself

```bash
npm run bench -- --judges claude,codex                                 # cases.json
npm run bench -- --cases cases-informal-redteam.json --judges claude,codex
# Mathlib sets: need a base workspace with a built Mathlib (see bench/run-bench.ts)
PROOFCHECK_MATHLIB_BASE=~/path/to/mathlib-project npm run bench -- --cases cases-mathlib.json --judges claude,codex
```
