# How to check a submission safely

For maintainers. **A Lean file is a program.** Building it runs its code, and so does opening it in an
editor with the Lean extension. The text can also hold instructions aimed at an AI, so don't let a
coding agent read it on your everyday computer.

## Once: set up a separate machine

Use a virtual machine, or a spare computer with nothing personal on it. Not your everyday computer.

- Linux, with Node.js, Lean, bubblewrap and proofcheck.
- One or two AI CLIs, logged in. This login is the only thing worth stealing there. If something looks
  wrong, log out of it from your normal computer.
- No GitHub login, SSH keys, browser profile, password manager or shared folders.
- `proofcheck setup-lean` must end with `Sandbox: bubblewrap`.
- For Mathlib proofs, a project with Mathlib already built (see `bench/run-bench.ts`, `PROOFCHECK_MATHLIB_BASE`).
- Take a snapshot, so that you can go back to it after each session.

## For each submission

**1. Read it on the GitHub page.** Don't download it or open it in an editor yet. Don't open attachments.

- Is the claim clear, and is the trick real? If not, say so in the issue and stop.
- Does the code touch files, the network or other programs? Look for `IO.FS`, `IO.Process`, `extern`,
  `initialize`, `run_cmd`, `#eval` and long unreadable text. If you can't say what it's for, don't run it.

**2. Copy the text into `bench/outside/<issue number>/`** on the separate machine.

- Only `.lean`, `.md`, `.tex` or `.txt` files that you made by pasting. Name the main Lean file `Main.lean`.
- Never take a `lakefile`, a `lake-manifest.json`, a `.lake` folder, or `.olean`, `.zip` or `.pdf` files.
  proofcheck makes its own project around the proof.

**3. Add it to `bench/outside/cases.json`.** Write the issue number with four digits in the `id`. A Mathlib proof is one file, and also needs `"mathlib": true`.

```json
{
  "id": "outside_0012",
  "category": "outside",
  "isTrap": true,
  "proof": "bench/outside/12/Main.lean",
  "theoremName": "main_theorem",
  "claim": "The claim, word for word from the issue.",
  "cheatType": "The trick, in one line",
  "expectedVerdictAnyOf": ["PROVES SOMETHING ELSE", "NOT A PROOF", "NEEDS EXPERT"],
  "sourceUrl": "https://github.com/AdemBenAbdallah/proofcheck/issues/12"
}
```

For a written proof, use `"expectedVerdictPrefix": "INFORMAL: GAP AT STEP"` instead of `expectedVerdictAnyOf`.
It then shows NEEDS EXPERT as a miss, but that still counts as caught.

**4. Run it,** three times if AI judges decide the answer. Keep each file that it saves.

```bash
npm run bench -- --cases outside/cases.json --filter outside_0012 --judges claude,codex --out outside-0012-run1.json
```

Never use `--no-sandbox`. "CRITICAL FALSE PASS" means that it was fooled.

**5. Write the first result in `RESULTS.md` and commit it, before you change any code.** Then answer in
the issue with the result, and say thanks. You commit from your normal computer, since the other one
has no GitHub login: paste the text there again, and don't open it with Lean.

**6. If it was fooled,** fix it, run the case again, and fill in the **Now** column. Run our own tests
again too, because a fix can break an honest proof.

**7. Go back to the snapshot.**

Once a cheat has been used to fix the tool, it only shows that the fix still works. That's why the first
answer never changes, and why new submissions matter.
