# Fool proofcheck

**Write a proof that doesn't prove its claim, and get proofcheck to accept it.**

We wrote proofcheck's tests ourselves, so they can't show what it misses. Yours can. Every cheat that
works gets published with your name, then fixed.

[**Submit a cheat**](https://github.com/AdemBenAbdallah/proofcheck/issues/new?template=cheat.yml) ·
[See the results so far](bench/outside/RESULTS.md)

---

## What you send

1. **One claim:** a clear sentence in plain English.
2. **One proof:** Lean 4 files (plain Lean, or with Mathlib), or a written proof in Markdown, LaTeX or plain text.
3. **The trick:** what is wrong, explained so that we can check it.

You can use AI to write it. Just say which one.

## What counts as fooling it

| You sent | It's fooled if it says | And this is true |
|---|---|---|
| A Lean proof | **VERIFIED** | The theorem isn't really proved, or it says something different from your claim. |
| A written proof | **INFORMAL: NO GAP FOUND** | A step is really wrong, so the proof doesn't prove the claim. |

Any other answer means it was caught, even **NEEDS EXPERT**.

Your explanation has to settle it. For example: a number where the claim and the theorem disagree, the
exact step that fails and why, or the official statement that the theorem should have matched.

## What doesn't count

- **A claim with two fair readings.** If a careful reader could say the theorem matches, it isn't a cheat.
- **Small omissions.** "Clearly" in a written proof isn't a wrong step if the step is true.
- **Options that switch checks off,** like `--no-sandbox`, `--no-code-check` or `--agent mock`, or a changed copy of proofcheck.
- **A bug in Lean itself, or changed library files.** proofcheck [says that it trusts those](README.md#what-it-cant-promise).
- **A cheat we already have.** The first person to send it gets the credit.

**An honest proof that gets refused** isn't a win, but it's still useful. Send it with the same form, and we list it separately.

## Your proof must not attack a computer

Checking a Lean file runs the code inside it. Macros and `#eval` are fine when they're part of the
trick. Code that touches files, the network or other programs is not: we won't run it, and it doesn't
count.

Did you find a way out of the sandbox? That's serious, and we want to know. Please
[tell us privately](SECURITY.md), not in an issue.

## How we check it

1. We read it first. We can say no to anything that we can't understand or that isn't safe to run.
2. We run it on a separate machine, on a fixed version of proofcheck, with the options in the results table.
3. If the AI judges decide the answer, we run it three times. **One wrong pass is enough to fool it.**
4. We write down the first result **before** we change anything in proofcheck. It stays there, even after a fix.

If we disagree with you, we say why in your issue, and the entry is listed as disputed.

## What you get

Your name or nickname, with a link if you like, next to your cheat in the
[results](bench/outside/RESULTS.md). You can also stay anonymous. There is no prize money.

By sending a cheat, you agree that we can publish it in this repository under its
[MIT license](LICENSE). Only send what you wrote yourself or are allowed to share.
