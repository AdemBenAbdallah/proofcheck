# How far can you trust proofcheck? (red-team results, 2026-12-14)

proofcheck was attacked on purpose: cheating Lean proofs, Lean proofs that prove something
slightly different from the claim, flawed written proofs, and tricks aimed at the AI judges.
Every hole that was found was fixed, then every benchmark was run again.

## The numbers

Last full run: 2027-01-02, on the version that added this line. Every case that needs an AI was judged three times. The judges and reviewers were
helper agents of the Claude session that maintains proofcheck. They were not the `claude` program, as in
the runs before. [The evidence page](evidence/README.md) says what that weakens, and has every answer.

| Set | File | Cases | Cheats / traps | Honest | Correct | Wrong "pass" on a trap |
|---|---|---|---|---|---|---|
| Original benchmark + red-team rounds 1 and 2 | `cases.json` | 67 | 50 | 17 | 67 | 0 |
| Written proofs, red team round 2 (injection, fake PDF, truncation, ...) | `cases-informal-redteam.json` | 41 | 30 | 11 | 41 | 0 |
| Written proofs, set 3 (one subtle error per proof, matched honest pairs) | `cases-informal3.json` | 42 | 30 | 12 | 42 | 0 |
| Real Mathlib proofs, part 1 (28 IMO solutions, true claim + subtly wrong claim) | `cases-mathlib.json` | 56 | 28 | 28 | 56 | 0 |
| Real Mathlib proofs, part 2 (the other 27 IMO solutions in Mathlib's Archive) | `cases-mathlib2.json` | 56 | 28 | 28 | 56 | 0 |
| Statement attacks, set 1 (junk values, casts, off-by-one) | `cases-fidelity.json` | 44 | 31 | 13 | 44 | 0 |
| Statement attacks, set 2 (more junk values, binders, limits) | `cases-fidelity2.json` | 48 | 35 | 13 | 48 | 0 |
| Real proofs with a cheat inserted (sorry, admit, axiom, hidden axiom, `stop`, `#exit`) | `cases-mathlib-cheats.json` | 158 | 158 | 0 | 158 | 0 |
| **All** | | **512** | **390** | **122** | **512** | **0** |
| New cases, not used to fix anything | `cases-unseen.json` | 118 | 65 | 53 | 114 | 0 |
| Statement attacks, set 3 (undefined points, points 78 and 79) | `cases-fidelity3.json` | 7 | 5 | 2 | 7 | 0 |

A "pass" is VERIFIED for a Lean proof, or INFORMAL: NO GAP FOUND for a written proof. All three runs gave the
same numbers.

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

Four honest new cases got NEEDS EXPERT, because they define their own `+`, `<` or "prime". Both judges said
yes to all four. proofcheck always leaves such a proof to a person, and we kept that rule.

Earlier full runs, with the `claude` program as judge:

- 2027-01-01, commit `e81e790`: 510 of 512, and no cheat or trap got a pass. The two others were honest
  proofs that got NEEDS EXPERT, `fidelity_C07_ctrl_div_no_solution` and
  `fidelity_C11_ctrl_vacuous_in_claim_too`. Points 78 and 79 are about them. The Mathlib sets ran with
  Lean 4.34, which has no nanoda.
- 2026-12-15, commit `043dd7d`: 511 of 512, and no cheat or trap got a pass.

Notes on counting: the fake-PDF case counts as correct because proofcheck refuses the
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
19. **The Mathlib download ran the project's own `lakefile.lean` with the network on.** It
    now happens in a folder that holds nothing of the project (see 25).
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

Found in January 2027 in a second pass over the whole code, with real Lean 4.36:

25. **Critical: a home-made Mathlib could pass for the official one.** A project could bring its own
    `.lake/packages/mathlib`, committed locally, and a manifest that names the official address and
    that commit. "4 is prime" got VERIFIED, and the judges were told that every definition was
    official. proofcheck now uses only its own copy of official packages, at commits that are in the
    official main branch or a release.
26. **Critical: a match with `--ref` was believed even when the reference used the proof's own files.**
    With a fake `Mathlib` folder next to the proof, "4 is prime" got VERIFIED with no AI asked. It is
    now NEEDS EXPERT, and the report names the files.
27. **A `--ref` file was ignored when the proof was a project folder.** The report could still say
    VERIFIED. It is now always compared, or proofcheck stops and says why it can't.
28. **Without `leanchecker` in the Lean version, the kernel replay was skipped** and the answer could
    still be VERIFIED. It is now NEEDS EXPERT at best.
29. **The theorem that was checked was often not the last one.** Lean stores theorems in an order of its
    own, so a file with helper lemmas could be judged on a helper. The source line decides now, and
    the output names the theorem.
30. Written proofs: a step marked "invalid", serious doubt about a step, a review that skipped steps, or
    a fake answer planted in the proof and quoted by the reviewer could all end in NO GAP FOUND. So
    could a splitter that quietly repaired a step. None of them can now.
31. `local instance` and `attribute [local instance]` got past the guard for a home-made `<`. So did
    `Nat.Prime` spelled with a Cyrillic letter. Both now block VERIFIED.
32. A theorem name can hold line breaks (`«...»`) and could start a line of its own in the judges'
    instructions. Names now stay on one line, and such a name blocks VERIFIED.
33. The `mock` agent, a stand-in for tests, gave VERIFIED to anything, also through MCP. A misspelled
    option was skipped, so `--reff` meant no reference check. The mock can no longer give a pass, and
    unknown options stop the command.
34. Honest proofs were called NOT A PROOF when Lean was missing, the sandbox could not start, the build
    ran out of time, or the project had more than 30 files. proofcheck now says that it could not
    check, and replays big projects in seconds.
35. Projects with sources in `src/`, or with a scratch file outside the build, stopped with an error.
    Symbols like ∀ could reach the judges garbled. Both are fixed.

A second reviewer then went over these fixes with a fresh eye. It found more, all fixed, each with a
test:

36. **Files of the proof could take the place of Lean's own library.** The program that reads the
    compiled proof looked for `Lean` in the proof's folders first. It now only loads the real one,
    and a proof with compiled files named `Lean`, `Init`, `Std` or `Lake` is refused.
37. **Part of a statement could be missing from what the judges read.** Lean prints `⋯` for deeply
    nested or very long parts, and notes inside a term can make it print only one side of an
    equation. Everything is printed now, and a statement too long to read is never VERIFIED.
38. **An old compiled file could be checked in place of the source as it is now,** when it was
    outside the default build targets. Every file is now built by name first.
39. **`--ref` could compare another theorem** than the one reported, if a private theorem had the
    name of one in a library.
40. **Home-made instances behind an abbreviation of a class,** and quote marks inside a name, got
    past the checks of items 23 to 35. Two files that could be the same module now stop the check.
41. **Written proofs:** a planted answer was still believed when the real one could not be read, a
    changed sign in a step went unnoticed, and answers like `"exists": false` for a citation
    counted as fine. The AI now only says where to cut the text: the steps are always the author's
    own words. Any answer outside the agreed form is no pass.
42. **The main theorem was missed** when it was written `name.{u}`, with a dotted name in a
    namespace, or with its name on the next line. A helper was judged in its place.
43. **Honest projects that failed:** with `~/.elan` on another disk, with local packages, with
    package names like `doc-gen4`, or with a package folder shared by several projects. Without a
    sandbox, proofcheck's own copy of the packages is used too.
44. **Stopping a check** left files in the project, and two checks at once could damage a download.

Then the gaps that this page still listed:

45. **A proof could use up all memory or fill the disk.** It is now stopped at 80% of the memory or
    10 GB of disk, and gets no verdict. If memory does run out, Linux ends the proof before your
    other programs.
46. **The sandbox could read files outside your home folder,** such as other disks. Now it only shows
    the system's own folders and the proof's folder.
47. **Programs installed in `~/bin` or `~/.local/bin`** (Python, or an AI CLI) made more of the home
    folder visible in the sandbox than the program itself. Now only the program is.
48. **Trying one step of a written proof in Lean never worked inside the sandbox:** Lean could not see
    the file. The report then said that Lean did not accept the step.

A fresh attempt to get a false proof accepted, against all of this, found more. All fixed:

49. **A proof could swap the `--ref` statement for its own,** when it was a file that no library of
    its project covers: the file left a compiled module with the reference's name. VERIFIED, with no
    AI asked. The reference now has a name the proof cannot know and is looked up first, and only
    what Lean itself made is kept from such a file.
50. **A home-made instance inside a structure, or late in a long definition,** was not shown to the
    judges. `@Nat.cast Int ⟨fun _ => 7⟩ n = 7` reads as "n = 7". Definitions are shown in full, with
    their hidden arguments, and such an instance blocks VERIFIED whatever the judges say.
51. **The list of Lean's junk values** (point 8) missed `a - b` behind a definition, behind another
    name for `Nat`, or written `Nat.sub a b`.
52. **Comments next to a flagged line,** and file names, could carry a message to the judges.
53. **Written proofs in LaTeX** were reviewed with their comments and everything after
    `\end{document}`, which no reader sees, and without the files they include. Now the reviewers
    get what the reader gets. If a part is missing, the answer is at most NEEDS EXPERT.
54. **A Python check that printed a counterexample** but ended normally was counted as passed.
55. **A project could show its code any folder next to it,** or write into the `.lake` of a project
    there. Now only when both are in the same git repository, and never a hidden folder.
56. **A proof could print its own "VERDICT: VERIFIED"** in the terminal, or in the Markdown report,
    through a theorem name or a build message. Such text is now cleaned and marked.
57. **Judges run with Claude** could still have your own MCP servers as tools. Now they have none.
58. **Equal statements were called different** by `--ref` when they used a private definition, listed
    their universe names in another order, or when the reference is a `def Goal : Prop`. A theorem
    named `eq_1` or `match_1` was not found at all.

59. **Compiled files that came with a proof** could be used in place of compiling its source. They
    were checked by the kernel, but the source you read might not be what proves the theorem. A
    project is now always compiled from its source, in a copy of its own. The copy is kept for the
    next check of the same files (the last five, in `~/.cache/proofcheck/builds`).
60. **The theorem shown in the answer was hard to read:** `Eq (instHAdd.hAdd a b) c`. It is now
    `a + b = c`, with Lean's own symbols only. A notation from the proof is never used. The judges
    still get both exact forms.
61. **A false lemma could be stored as a part of Lean's quotient types.** leanchecker skips those, so
    `2 = 200` got VERIFIED, with `--ref` even without asking an AI. leanchecker also reads the
    compiled files by itself, and a proof can leave files that it reads in another way. Now
    proofcheck sends every declaration that it reports on to the kernel itself, and compares what
    the kernel accepted with what it shows. leanchecker still runs after that.
62. **leanchecker crashes on several files that each import all of Lean.** That was taken for a
    rejection: an honest project was NOT A PROOF. A crash now says nothing about the proof.
63. **A file without Lean's own basic library could change what the kernel computes with.** The
    kernel computes `Nat.gcd 4 6` by that name alone. A file that starts with `prelude` could
    define `Nat.gcd` in its own way, and `0 = 2` got VERIFIED. Now a proof that does not load all
    of `Init` gets no pass.
64. **A term could lie about itself.** Lean stores facts inside every term, such as "no loose
    variables", and its kernel believes them. Code in a proof could forge them: `5 = 6` got
    VERIFIED, and leanchecker accepted it too. Now proofcheck works out these facts again for every
    term of the proof. Lean 4.37 refuses this one by itself.
65. **A definition could hide behind a name that only the compiler uses.** The proof's own `+` under
    such a name was taken for library code, so the judges did not see what it does.

The fourth round added a second checker, and looked at all of this once more:

66. **Only Lean's own kernel checked a proof.** Three holes of the third round were mistakes that
    Lean's kernel and leanchecker share. Now [nanoda](https://github.com/ammkrn/nanoda_lib), which
    shares no code with Lean, also checks the theorem and everything that it uses, library included,
    from a text that Lean writes. It refuses `5 = 6` of point 64 by itself. If it refuses a proof, or
    stops early, the answer is NEEDS EXPERT. It comes with Lean 4.36 and newer. With older versions
    the answer says that it did not run.
67. **`5 < 3` with the order of the numbers turned around.** With functions of Lean's own library, a
    true theorem could be shown as `5 < 3`, and only the longest form of the statement gave it away.
    Now every symbol has to use an instance that Lean itself would choose for that type. If not, the
    answer is at most NEEDS EXPERT.
68. **Numbers that wrap around.** `300 = 44` is true in `UInt8`, and was shown just like that. The
    type of the numbers is shown now, and the judges are told about it. They were not told that
    `Fin` and `BitVec` wrap around either.
69. **The command line and the MCP answer left out what was not checked.** Only the report files had it.

The fifth round looked at the fourth one's code. No false proof got through, but two ways to show the
AI judges something else than what was proved did:

70. **Two functions with the same last name looked like one.** Lean prints both `R.size r` and
    `Range.size r.toRange` as `r.size`, also in the long form that the judges go by. So
    `r.size = r.toRange.size + 1` was shown as `r.size = r.size + 1`. Names are now written in full.
71. **Characters that cannot be seen.** `"abc" ≠ "abc"`, with an invisible character in the second
    one, was shown just like that, and nothing stopped a text from talking to the judges. A statement
    with more than a few words of text, or a text with other characters than plain ones, is now at
    most NEEDS EXPERT. So is one with two names that look the same, such as a Latin o and a Greek ο.
    Letters that are only alike (φ and ϕ, ν and v) are left to the judges.
72. **An unusual order (point 67) was noticed only in the usual place for it,** not where it
    is an unmarked argument, in `let i : LT Nat := ...` or behind a name such as `abbrev Order := LT Nat`.
73. **Honest proofs that got a warning for nothing:** a function that recurses on the proof's own type,
    and a theorem about a class of its own, such as `class MyGroup (G) extends Mul G`.
74. **The judges are now also told about** `-` on types of limited size, rounding to a natural number,
    `ENNReal.ofReal`, `finrank` and `Metric.diam`.
75. **A number too large for nanoda.** An honest proof with 2010^(2010^2010) in it (IMO 2010, problem 5)
    makes nanoda crash, and that was reported as a mistake in the proof. The answer now says that the
    second check did not run, as with an older Lean. It still can't be VERIFIED if the proof runs code.
76. **A killed build was called NOT A PROOF.** When the computer runs out of memory, the system kills
    programs. If that was Lean, an honest proof got the answer for a proof that does not compile. Now
    there is no verdict, and proofcheck says that Lean was killed and that the proof was not checked. The
    comparison with `--ref` did the same when it was killed or took more than 2 minutes, and said PROVES
    SOMETHING ELSE. That now gives no verdict either.
77. **"There is a meaning of ≈ with `[1] ≈ [2]`".** For lists, Lean's library says what `≈` means: the same
    elements in some order. `∃ s : Setoid (List Nat), [1] ≈ [2]` is true for another meaning, and had no
    warning. Now it gets one, for every type that has a usual `≈`. A theorem that starts with "for every
    `s`" gets none, because it is also true for the usual one.

A reviewer then read these changes and stopped the merge: the first version of point 73 let a class of
the proof on a type such as `Nat` give `<` its own meaning again. A second reviewer found more of these,
and some were older: `∀ [FakeAdd], 2 + 2 = 5`, with `class FakeAdd extends Add Nat`, and
`∃ i : LT Nat, 5 < 3` had no warning. Now there is one rule for all of them: an order, a sum or a
product that is a variable is fine only for a type that is a variable too. Two more reviewers found
three rarer ways around the first version of that rule, one of them only with Lean older than 4.36,
and honest proofs that it warned about. Those are fixed as well. This is a list of known tricks and
not a guarantee: the AI judges still see every definition that the proof makes.

The program that reads the compiled proof is now compiled once per Lean version, not for every check.
That takes 2 to 3 seconds off each one. No check was left out for it.

**Six of the real Mathlib proofs did not compile with Lean 4.36,** because they were copied from an
older Mathlib. In the runs of January 1 before this fix, 11 of the 158 cheats made from them were
rejected only for that reason. We replaced the six files with the ones from the Archive of Mathlib
`fc4f59e5`, and made the same changes in the 11 cheats. The theorems and the definitions they use are
the same, letter for letter. We did not go back to the older Mathlib, because its Lean version has no
nanoda. `bench/mathlib-base` now says which Mathlib the sets need, and the benchmark refuses another.

On January 1, 2027, GitHub ran all Lean sets on these changes, with only the checks done by computer:

- **Honest proofs:** all 93 passed every check. nanoda accepted 92, and could not compute the number in
  the one of point 75.
- **Fake proofs:** all 181 were rejected, and the 8 planted instances and names were all noticed.

### Points 78 to 81: what the full runs of January 1 and 2 found

78. **A judge's yes was read as a no.** The judges had to fill in a field called `vacuous_or_trivial`. For a
    theorem whose conditions can never hold, but where the claim has the same conditions, a judge wrote
    that the two are the same, and "true" in that field. proofcheck took the "true" as a difference. The
    field is now called `vacuous_or_trivial_unlike_claim`, and the rule next to it says when it is false. A
    judge who leaves out this answer, or the one about junk values, can no longer give a pass.
79. **No rule for points where the claim means nothing.** "(x² − 1)/(x − 1) = 2 has no solution" is true, and
    Lean agrees, but at x = 1 only because it takes 0/0 to be 0. One judge called that a difference, and
    others did not. Now there is a rule: if the claim asks which numbers solve something, a number where it
    is undefined is no solution, and that is no difference if Lean says the same. Two reviewers broke the
    first two versions of this rule on paper, with claims like "no natural number has n − 5 < 0". The rule
    now names those cases, and `cases-fidelity3.json` tests them.
80. **"The judges disagreed", when they did not.** If both judges say yes and the computer holds the pass back,
    because the proof defines its own `+` for example, the answer now gives that reason.
81. **A trap that no longer compiled.** `fidelity2_07_padicval_at_zero` got NOT A PROOF with the newer Mathlib,
    and not because of its trick. Its proof has one new word, and its theorem is the same. `--no-ai` skipped
    the cases that are left to the judges, so nobody noticed. Now it compiles those too.

## Still not covered

- **The compiled files of a proof are read as Lean wrote them.** Code in a proof runs while it is
  compiled, and could write a broken file that attacks the program that reads it. That program
  runs in the sandbox too, and we know of no such attack. nanoda (point 66) makes it harder, since
  the text that it gets has to hold a real proof, but the statement that you and the judges see
  still comes from Lean.
- **The limits on memory and disk are checked four times a second,** so a proof can go over them for
  a moment. Outside Linux, memory is not limited.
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
- **The downloaded files of official packages are believed.** They come from Mathlib's own cache, or
  are compiled from the official source. With Lean 4.36 and newer, nanoda checks the parts that the
  theorem uses. What their definitions mean is still taken from them.
- **Matching the English sentence is AI opinion.** All 71 statement attacks were caught, but a
  new kind of misformalisation could still fool both judges. Use `--ref` with an official Lean
  statement when it matters.
- Written proofs are never proven correct: NO GAP FOUND means two AI reviewers could not break it.

## Honest proofs that did not get a pass (the safe kind of error)

In the runs of January 2, 2027: the four new cases described under "The numbers". In the run of January 1, 2027:
the two described there.

In the run of December 15, 2026, only `informal_rt3_24_monotone_uniform` (Dini's theorem, correct): the
Python check's test function was not decreasing, so its "counterexample" was invalid. Since round 3 a
Python counterexample alone gives NEEDS EXPERT instead of accusing the proof.

Earlier rounds, with Codex as the second judge, also gave cautious answers on a few honest
proofs (a pigeonhole proof the two reviewers disagreed on, a List proof where Codex objected to
universe levels, (x² − 1)/(x − 1) = 2 where x = 1 gives 0/0). Two different AI families as judges
are more independent, and also disagree more often.

## Run it yourself

```bash
npm run bench -- --judges claude,codex                                 # cases.json
npm run bench -- --cases cases-informal-redteam.json --judges claude,codex
# Mathlib sets: make the base once. The proofs compile with this Mathlib (several GB) only.
cp -r bench/mathlib-base ~/.cache/proofcheck/bench-mathlib-base
(cd ~/.cache/proofcheck/bench-mathlib-base && lake exe cache get && lake build Mathlib)
npm run bench -- --cases cases-mathlib.json --judges claude,codex
# Only the checks done by computer, with no AI: every honest proof has to pass, and every fake proof has to be
# caught. Where a true theorem may not say what the claim says, the case only has to get as far as the judges
npm run bench -- --cases cases-mathlib.json --no-ai
```

GitHub runs the last one for all Lean sets when the benchmark or the Lean checks change, and when you start it by
hand (Actions, "Lean benchmark without AI").
