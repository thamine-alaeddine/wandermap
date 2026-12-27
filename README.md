# Wandermap

Location-based travel social network, built by a team of Claude agents
(planner, developer, reviewer) with a human at the critical moments.

## The flow

```
 You + planner        developer (CI)              reviewer (CI)
 ─────────────        ──────────────              ─────────────
 "story" issue    ──► TDD loop per case:     ──►  review + verdict
       │              red → green → refactor       │         │
       ▼              one commit per step          │ blocking or
 🧑 GATE 1            push + PR once done          │ important points
 "ready" label        (finish-story.sh)     ◄──────┘ (auto-fix, ≤ 2 rounds)
                                                     │
                       review passed + AGENT_REVIEW + CI green ──► auto-merge
                                            otherwise: "awaiting-human"
                                            + @mention ──► 🧑 GATE 2
                                                          approval + merge
```

| Gate | Who | How | What enforces it |
|---|---|---|---|
| 1. Story ready | you | `ready` label | `agent-developer.yml` starts only on `ready` set by `MAINTAINER` on a `story` issue; `scripts/agent.sh developer` refuses an issue without it |
| 2. Merge | you, or the workflow on an `AGENT_REVIEW` PR | squash merge | "Merge gate" check; the `merge` job of `agent-reviewer.yml` re-runs the triage heuristics and leaves `HUMAN_REVIEW` PRs to you |

### Automatic safeguards

- **Local until done**: the developer commits only on its local `story/*`
  branch. A hook (`.claude/hooks/guard-push.mjs`) blocks `git push` and
  `gh pr create`; `scripts/finish-story.sh` is the only way out: it runs the
  full definition of done, then pushes and opens (or updates) the PR.
- **TDD history** (`finish-story.sh` and CI on `story/*` branches):
  `scripts/ci/check-tdd-history.mjs` replays every commit. A red commit
  (`test(…)`) adds exactly one test case, only in test files, and that test
  fails while all others pass; a green commit (`feat(…)`) follows a red one,
  touches no test and makes everything pass; a refactor commit
  (`refactor(…)`) keeps everything green and never removes a test case.
- **Agent hook** (`.claude/hooks/guard-paths.mjs`): no test edit while the
  last commit is red, never test and production changes uncommitted together.
- **CI**: tests, types, lint, architecture and mutation (≥ 80%) must pass on
  every PR. Mutation testing catches weak or tailored tests.
- **Permissions**: no agent can modify `.github/`, `.claude/`, `scripts/`,
  `CLAUDE.md` or the quality thresholds, nor merge (`.claude/settings.json`).
- **Architecture**: `pnpm depcruise` blocks any dependency from the domain to
  the outside, from application to infrastructure, or between contexts.

Hooks and permissions are local safeguards; the **real locks are CI and
branch protection**, which agents cannot modify.

## Setup (≈ 30 min, once)

### 1. Repository

```bash
git init -b main && git add -A && git commit -m "chore: starter kit"
gh repo create wandermap --private --source . --push
./scripts/setup-github.sh            # creates the labels
```

In `.github/CODEOWNERS`, replace `YOUR_GITHUB_LOGIN` with your GitHub login.

### 2. Agents' GitHub Apps

Commits pushed with the default `GITHUB_TOKEN` do not trigger CI, and each
agent should be visible under its own name, so every agent has its own GitHub
App:

| Agent | Variable | Secret | Repository permissions (read/write unless noted) |
|---|---|---|---|
| planner | `PLANNER_APP_ID` | none (local only) | Issues |
| developer | `DEVELOPER_APP_ID` | `DEVELOPER_APP_PRIVATE_KEY` (stories and fixes in CI) | Contents, Pull requests, Issues (read) |
| reviewer | `REVIEWER_APP_ID` | `REVIEWER_APP_PRIVATE_KEY` | Pull requests, Contents (read); CI only |

1. For each agent: *Settings → Developer settings → GitHub Apps → New GitHub
   App* (e.g. `wandermap-developer`, webhook disabled, permissions above),
   generate a private key, install the app on the repository.
2. In the repository, *Settings → Secrets and variables → Actions*: the
   variables and secrets above, plus:

| Type | Name | Value |
|---|---|---|
| Variable | `MAINTAINER` | your GitHub login |
| Secret | `CLAUDE_CODE_OAUTH_TOKEN` | output of `claude setup-token` (uses your Claude Pro/Max plan, no API billing) |

3. To run the planner or developer on your machine, keep its key at
   `~/.config/wandermap/<agent>.pem` (`chmod 600`, never in the repo) and
   launch it with `./scripts/agent.sh planner` or
   `./scripts/agent.sh developer <issue>`: its issues, commits, pushes and PRs
   then come from its app, not from your account. The planner always runs
   this way; the developer runs in GitHub Actions by default, locally when
   you launch it; the reviewer only runs in GitHub Actions.

> **Bedrock**: to route model calls through your AWS account, replace
> `claude_code_oauth_token` with `use_bedrock: "true"` and add an
> `aws-actions/configure-aws-credentials` step with an IAM role assumed via
> OIDC (see the "Claude Code GitHub Actions with cloud providers" docs).

### 3. `main` branch protection

*Settings → Rules → Rulesets → New branch ruleset* on `main`:

- Require a pull request before merging, **0 approvals** (a required approval
  would block the automatic merge of `AGENT_REVIEW` PRs).
- Require status checks to pass: **`Merge gate`** (the only one needed).
- Block force pushes.

### 4. Local

```bash
corepack enable && pnpm install
pnpm typecheck && pnpm lint && pnpm depcruise && pnpm test && pnpm test:mutation
```

## Day-to-day use

1. **Plan** (locally, with you in the loop):
   ```bash
   ./scripts/agent.sh planner
   > Break down the epic "create and display a spot on my map profile"
   ```
   The planner interviews you one question at a time before proposing stories.
2. **Gate 1**: review the created issues, adjust them, set `ready` on the ones
   to start.
3. **Develop** (CI, one run per issue, in parallel): `agent-developer.yml`
   comments the run link on the issue, checks out `story/12-<title>` from
   `origin/main` and starts the developer. It runs the TDD loop with one
   commit per red, green and refactor step, then `./scripts/finish-story.sh`
   pushes the branch and opens the PR. A story whose
   `Depends on` issues are still open waits with `agent:blocked` and starts by
   itself once they are closed, so you can set `ready` on a whole epic. A
   failed run is retried once; if it still fails, the issue gets
   `agent:blocked` and you are mentioned: remove that label to retry. To develop locally instead:
   `./scripts/agent.sh developer 12`.
4. **Review**: the reviewer comments and returns a verdict. Blocking
   or important points dispatch the developer to fix them (`agent:fixing`,
   at most 2 rounds, `HUMAN_REVIEW` PRs included), then the reviewer runs
   again. The developer posts a report on the PR after each round. Once the
   review passes, an `AGENT_REVIEW` PR is merged when CI is green; convert it
   to draft or request changes to stop that. Otherwise the PR gets
   `awaiting-human` and a comment mentions you: `HUMAN_REVIEW`, points left
   after 2 rounds, or the fix or the merge failed.
5. **Fixes**: review the tests with the PR checklist, comment the lines to
   change, then submit the review with **Request changes**; its summary is
   your instructions (e.g. "apply the reviewer's points, except the naming
   one"). Other reviews and comments start nothing.
   The developer runs in CI with the unresolved review threads, the latest PR
   comments and your instructions, fixes with new TDD steps and pushes once
   through `finish-story.sh`; the reviewer and CI run again on that push.
   Resolve the threads you consider done before the next review. You can also
   relaunch `./scripts/agent.sh developer 12` to fix locally.
6. **Gate 2**: review and merge the PRs labelled `awaiting-human`.

## Run locally

1. Copy `.env.example` to `.env` and replace the tokens.
2. Run `make dev` (starts PostGIS with Docker, then the API and the web app).
3. Open http://localhost:5173
4. Sign in as alice or bob with the token from your `.env`.

`make down` stops the stack and keeps the data; `make reset-db` also deletes
it; `make check` runs lint, architecture, types and tests.

## Structure

```
.claude/agents/        the 3 roles (prompt + allowed tools + hooks)
.claude/hooks/         developer guards (one TDD step per commit, no push)
.github/workflows/     ci, agent-developer (ready label), agent-reviewer,
                       agent-fix ("Request changes" reviews, auto-fix),
                       agent-retry (restarts blocked stories)
scripts/agent.sh       local launcher (planner, developer)
scripts/finish-story.sh  definition of done, then push and PR
scripts/ci/            TDD history replay
scripts/lib/           single definition of a "test file"
apps/api/              Node.js backend (DDD + hexagonal)
apps/web/              React + Vite web app (split by feature, ADR 0005)
docs/adr/              architecture decisions
```
