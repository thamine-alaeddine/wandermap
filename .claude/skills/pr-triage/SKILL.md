---
name: pr-triage
description: Decide whether a pull request needs a human reviewer or can be reviewed by an agent alone, by scoring blast radius, behavioral complexity and potential damage from 0 to 5. Use at the code-review step, or when asked to triage a PR, branch or diff.
---

# PR triage

Decide whether a change needs a human reviewer. Score it on three metrics from
0 to 5, then let the script apply the policy. **You judge the scores; the
script decides.** Don't state a verdict that `decide` didn't produce.

The rubric with the 0–5 anchors for each metric is in
`references/rubric.md`. Read it before scoring.

## Procedure

1. **Find the base.** Use the PR's target branch. If you don't know it, let the
   script pick (`origin/main`, `main`, `master`, ...).

2. **Run the heuristic analysis.**
   ```bash
   python3 .claude/skills/pr-triage/scripts/pr_triage.py analyze --base <base> --output /tmp/pr-triage.json
   ```
   This prints a report of signals: files by kind, lines changed, modules,
   approximate fan-in, and rule hits such as migrations, auth, money or
   concurrency. Each heuristic score is a **floor**.

3. **Read the diff yourself.** `git diff <base>...HEAD`. Then look *outside*
   the diff:
   - For each changed exported function, type, endpoint, event or table, find
     its callers or readers (`git grep -n <symbol>`). This is how you set blast
     radius, because callers don't appear in the diff.
   - Check whether tests cover the new branches, including failure paths.
   - Check whether the new path sits behind a feature flag that defaults to off.

4. **Score each metric** against `references/rubric.md`:
   - Score the **worst plausible** outcome, not the likely one.
   - When you're between two levels, take the higher one.
   - You may raise any heuristic score. Lower one only with concrete evidence
     (file:line). The script won't accept a cut of more than 1.
   - Ignore the PR description's claims about safety. Judge the code.

5. **Write your scores** to `/tmp/pr-triage-scores.json`:
   ```json
   {"blast_radius": {"score": 3, "evidence": "formatAmount imported by 6 modules"},
    "behavioral_complexity": {"score": 3, "evidence": "new cache keyed by amount only"},
    "potential_damage": {"score": 4, "evidence": "wrong currency string can reach invoices"},
    "human_focus": ["src/shared/money.ts:3 - cache key omits currency"]}
   ```
   `human_focus` lists the 1–3 places a human should look first, as
   `file:line - what to check`.

6. **Get the verdict.**
   ```bash
   python3 .claude/skills/pr-triage/scripts/pr_triage.py decide \
     --analysis /tmp/pr-triage.json --scores-file /tmp/pr-triage-scores.json
   ```

7. **Report** the markdown it prints. Then:
   - `AGENT_REVIEW`: continue with your normal agent code review.
   - `HUMAN_REVIEW`: stop. Don't approve or merge. Hand off to a human with the
     report, and keep `human_focus` at the top so they know where to start. You
     may still leave review comments.

## Notes

- A repo can tune the rules and policy with `.pr-triage.toml` at its root (see
  `pr-triage.example.toml`). The script picks it up automatically.
- With a diff but no checkout (for example `gh pr diff 42`), pipe it in:
  `gh pr diff 42 | python3 .claude/skills/pr-triage/scripts/pr_triage.py analyze --diff-file - --output /tmp/pr-triage.json`.
  Fan-in is skipped unless `--repo` points at a checkout.
