# pr-triage

Decides whether a pull request needs a **human** reviewer or whether an
**agent** review is enough. It scores the change from 0 to 5 on three metrics:

| Metric | Question |
|---|---|
| **Blast radius** | If this is wrong, how far can the fault reach? |
| **Behavioral complexity** | How hard is it to predict everything this change does? |
| **Potential damage** | If the worst plausible fault ships, what does it cost, and can it be undone? |

The 0–5 anchors are in [`references/rubric.md`](references/rubric.md).

## How it works

```
diff ──► analyze (deterministic) ──► heuristic scores = floor
                                          │
                     agent reads diff + callers, refines scores
                                          │
                                          ▼
                     decide (deterministic policy) ──► HUMAN_REVIEW | AGENT_REVIEW
```

- **`analyze`** parses the diff and computes signals: files by kind
  (runtime/test/docs/generated), lines changed, decision points added, modules
  touched, approximate fan-in through `git grep`, and rule hits such as
  migrations, auth, money, PII, concurrency, retries/caching, infra, CI,
  dependencies, destructive SQL, and committed secrets.
- **The agent** reads the diff and the code around it, then scores each metric
  against the rubric. It may raise any score, but may lower a heuristic score
  by at most 1.
- **`decide`** applies the policy. You can audit and version it, and an agent
  can't argue it down.

Default policy: a human reviews when **any metric is ≥ 4**, the **total is ≥ 9**,
**damage ≥ 3 together with blast ≥ 3 or complexity ≥ 3**, **untested runtime code
with any metric ≥ 3**, or a file matches `always_human_paths`.

Requires Python 3.11+. No dependencies.

## Usage

```bash
# Heuristics only (CI, pre-commit, quick check)
python3 scripts/pr_triage.py analyze --base origin/main

# Agent workflow
python3 scripts/pr_triage.py analyze --base origin/main --output /tmp/triage.json
#   ...the agent scores the change and writes scores.json (format in SKILL.md)...
python3 scripts/pr_triage.py decide --analysis /tmp/triage.json --scores-file scores.json
# or inline:
python3 scripts/pr_triage.py decide --analysis /tmp/triage.json --scores blast=3,complexity=2,damage=4

# From a PR diff without a checkout
gh pr diff 42 | python3 scripts/pr_triage.py analyze --diff-file -
```

Options: `--format md|json|both`, `--exit-code` (exits 2 when a human is
needed), `--no-fan-in`, `--config path.toml`.

## Plugging it in

**Claude Code:** this folder is a skill (`SKILL.md`). Put it in
`.claude/skills/pr-triage/` for one repo, or in `~/.claude/skills/pr-triage/`
for all of them. In your review step, tell the agent to "triage this PR".

**Other agents:** run `analyze`, give the agent the diff, the analysis JSON and
the prompt at the end of `references/rubric.md`, then pipe its JSON into
`decide --scores-file`.

**GitHub Actions (heuristic gate, no agent):**

```yaml
name: pr-triage
on: pull_request
jobs:
  triage:
    runs-on: ubuntu-latest
    permissions: { pull-requests: write }
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - name: Triage
        id: triage
        run: |
          python3 .claude/skills/pr-triage/scripts/pr_triage.py analyze \
            --base origin/${{ github.base_ref }} --output triage.json > triage.md
          echo "verdict=$(jq -r .decision.verdict triage.json)" >> "$GITHUB_OUTPUT"
      - name: Comment and label
        env: { GH_TOKEN: "${{ github.token }}" }
        run: |
          gh pr comment ${{ github.event.number }} --body-file triage.md
          if [ "${{ steps.triage.outputs.verdict }}" = "HUMAN_REVIEW" ]; then
            gh pr edit ${{ github.event.number }} --add-label needs-human-review
          fi
```

## Tuning

Copy `pr-triage.example.toml` to `.pr-triage.toml` at the repo root. There you
can disable noisy rules, add your own critical paths, change thresholds, or
list paths that always need a human. Tune it against your PR history: run
`analyze` on 30–50 merged PRs whose risk you already know, and adjust until
the verdicts match.
