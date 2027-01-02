# What is certain, what is a judgment, and the numbers behind it

One sentence first: **for a Lean proof, a computer checks that the theorem is true. Whether that theorem
says what your English sentence says is the judgment of an AI.** No test can turn the second part into
a proof. It can only be measured, and this page has the measurements.

## Certain, because a computer checks it

For a Lean proof, with no AI involved:

- the file compiles, and the theorem has no `sorry` and only Lean's three standard axioms;
- Lean's own kernel accepts the proof, and accepts it again when the compiled proof is replayed;
- [nanoda](https://github.com/ammkrn/nanoda_lib), a second checker that shares no code with Lean, accepts it too.

If one of these fails, the answer is never VERIFIED, whatever an AI says.

The computer also looks for theorems that use their own version of a standard word or symbol, like `Prime`
or `+`. Then the answer is at most NEEDS EXPERT. But this is a list of known tricks, and it is not
complete. For a trick that is not on it, the AI judges are the only protection.

What this rests on:

- **Lean's kernel and nanoda are programs too.** A false proof would have to get past a bug in both.
- **nanoda comes with Lean 4.36 and newer.** With an older Lean it doesn't run, and only Lean's own
  kernel has checked the proof. It also can't handle some very large numbers. The report says so under "Not checked".
- **The definitions of Mathlib and Lean** are taken to mean what their names say, and the downloaded
  Mathlib is believed to be the official one.
- **The statement that is shown** comes from a program that runs inside Lean.

## A judgment, because an AI gives it

- **That the theorem says what the claim says.** One AI puts the theorem into English without seeing the
  claim, and two more compare. VERIFIED needs a yes from both. With `--ref` and an official Lean
  statement, the computer does this part instead.
- **Everything about a written proof.** NO GAP FOUND means that two AI reviewers found no mistake. It is never a proof.

## How often the judgment was right

All numbers are from 2 January 2027. Every case that needs an AI was judged three times. The checks done by
computer ran once for each case, because they come out the same each time.

| Set | Cases | Right in run 1, 2, 3 | Cheats and traps | Of those, got a pass |
|---|---|---|---|---|
| The benchmark | 512 | 512, 512, 512 | 390 | 0, 0, 0 |
| New cases, not used to fix anything | 118 | 114, 114, 114 | 65 | 0, 0, 0 |
| Cases for the new rule about undefined points | 7 | 7, 7, 7 | 5 | 0, 0, 0 |

**In the benchmark, 319 of the 512 answers rest on an AI.** In the other 193, the computer decides alone or
would not have given a pass whatever the AI said.

**The benchmark is the easy test.** We fixed proofcheck until it got these cases right. So 512 of 512 says
that the known tricks stay caught, and nothing about new ones. Before the last fixes, on the same day, it
was 510. One miss was an honest proof, and proofcheck was fixed. The other was a trap whose file no longer
compiled with the newer Mathlib. There we repaired the file, and its theorem and right answer stayed the same.

**The new cases are the better test.** Four helpers who were given none of proofcheck's code or cases
wrote 65 traps and 53 honest proofs. Two others then solved all 118 without seeing the right answers, and
agreed with every one. Only after that did proofcheck see them. They ran once before the last fixes and
three times after, and nothing was changed to make them pass.

- No trap got a pass. For 53 of the 65, only an AI stood in the way. Even if those 53 were a random
  sample of all traps, zero misses would still fit a real miss rate of up to about 6%. And they are not a
  random sample, so the real rate for other traps is unknown. It is not "never".
- 49 of the 53 honest proofs got a pass. The other four define their own `+`, `<` or "prime". Both judges
  said yes to all four, and proofcheck still sends such proofs to a person. That is a rule, and we kept it.

Before the last fixes, the new cases gave the same 114 of 118.

## Who the judges were, and what that weakens

**The judges were not the `claude` program that you would use.** They were helper agents of the Claude
session that maintains proofcheck. Each got exactly the text that proofcheck sends, and wrote an answer.

- One helper answered up to 40 prompts in a row, and read several at a time. It never had two roles for
  the same proof, and prompts about similar claims were kept apart where possible.
- They had no case names and no right answers. But they could see notes about this project, so they could
  know that a benchmark with traps existed. A judge who expects traps may be stricter than yours.
- Claude was every judge, and Claude wrote the new cases too. People, or another AI, may find traps that
  Claude doesn't think of. Those tests have [their own page](../outside/RESULTS.md).
- Run 1 uses the reviews of written proofs and the translations of theorems from the run before the fixes,
  because those prompts did not change. All answers of the two judges are new in every run.

The last full run with the `claude` program itself was on 1 January 2027, on an older version, with 510 of 512.

## Check it yourself

- [`2027-01-02/results.csv`](2027-01-02/results.csv): every case with the right answer, who decided it, and the answer of each run.
- `2027-01-02/answers-run1.json`, `-run2`, `-run3`: everything the AI answered.
- The cases are in `bench/cases*.json`. The new ones are in `bench/cases-unseen.json` and `bench/unseen/`.

**Repeat a run with the recorded answers.** This needs no AI. Lean checks everything again, and a stand-in
for `claude` gives the recorded answers:

```bash
export PROOFCHECK_ANSWERS=$PWD/bench/evidence/2027-01-02/answers-run1.json
PATH=$PWD/bench/evidence/replay:$PATH npm run bench -- --cases cases.json --agent claude --judges claude,claude
```

An answer only fits the exact prompt it was given for. After a change to proofcheck's prompts, use the
commit that added this page. The Mathlib sets need the setup in [RESULTS.md](../RESULTS.md#run-it-yourself).

**Or ask your own AI.** Leave out both settings, and your own `claude` or `codex` judges:

```bash
npm run bench -- --cases cases-unseen.json --judges claude,codex
```
