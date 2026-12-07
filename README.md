# Wandermap

Location-based travel social network, built by a team of Claude agents
(planner, tester, developer, reviewer) with a human at the critical moments.

## The flow

```
 You + planner        tester (CI)            developer (CI)        reviewer (CI)
 ─────────────        ───────────            ──────────────        ─────────────
 "story" issue    ──► draft PR          ──►  implementation   ──►  review
       │              RED tests               locked tests          comments
       ▼                    │                                             │
 🧑 GATE 1                  ▼                                             ▼
 "ready" label        🧑 GATE 2                                     🧑 GATE 3
                      test review                                 approval
                      "tests-approved" label                      + merge
```

| Gate | Who | How | What enforces it |
|---|---|---|---|
| 1. Story ready | you | `ready` label | the workflow checks the label was set by `MAINTAINER` |
| 2. Tests approved | you | `tests-approved` label | `tests-approved/pr-<n>` tag + CI job "Approved tests unchanged" |
| 3. Merge | you | PR approval | branch protection + `CODEOWNERS` + "Merge gate" check |

### Automatic safeguards

- **Test phase** (`story/*` branch): CI requires the PR to contain only test
  files, existing tests to stay green, and every new spec file to **fail**
  (a test that is already green proves nothing).
- **Implementation phase**: no test file may change after your approval;
  tests, types, architecture and mutation (≥ 80%) must pass.
- **Agent hooks**: the tester can only write tests, the developer cannot
  write any test (`.claude/hooks/guard-paths.mjs`).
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
| tester | `TESTER_APP_ID` | `TESTER_APP_PRIVATE_KEY` | Contents, Issues, Pull requests |
| developer | `DEVELOPER_APP_ID` | `DEVELOPER_APP_PRIVATE_KEY` | Contents, Pull requests, Issues (read) |
| reviewer | `REVIEWER_APP_ID` | `REVIEWER_APP_PRIVATE_KEY` | Pull requests, Contents (read); CI only |

1. For each agent: *Settings → Developer settings → GitHub Apps → New GitHub
   App* (e.g. `wandermap-tester`, webhook disabled, permissions above),
   generate a private key, install the app on the repository.
2. In the repository, *Settings → Secrets and variables → Actions*: the
   variables and secrets above, plus:

| Type | Name | Value |
|---|---|---|
| Variable | `MAINTAINER` | your GitHub login |
| Secret | `CLAUDE_CODE_OAUTH_TOKEN` | output of `claude setup-token` (uses your Claude Pro/Max plan, no API billing) |

3. To run the planner, tester or developer on your machine, keep its key at
   `~/.config/wandermap/<agent>.pem` (`chmod 600`, never in the repo) and
   launch it with `./scripts/agent.sh <planner|tester|developer>`: its issues, comments, commits
   and pushes then come from its app, not from your account. The planner
   always runs this way; the reviewer only runs in GitHub Actions.

> **Bedrock**: to route model calls through your AWS account, replace
> `claude_code_oauth_token` with `use_bedrock: "true"` and add an
> `aws-actions/configure-aws-credentials` step with an IAM role assumed via
> OIDC (see the "Claude Code GitHub Actions with cloud providers" docs).

### 3. `main` branch protection

*Settings → Rules → Rulesets → New branch ruleset* on `main`:

- Require a pull request before merging, **1 approval**,
  **Require review from Code Owners**, dismiss stale approvals.
- Require status checks to pass: **`Merge gate`** (the only one needed).
- Block force pushes.
- Optional: a *tag ruleset* on `tests-approved/*` so only the developer's
  app can create or move these tags.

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
2. **Gate 1**: review the created issues, adjust them, set `ready` on the one
   to start.
3. **Gate 2**: the test PR arrives as a draft. Review it with the checklist,
   request changes with a `/tester …` comment, then set `tests-approved`.
4. The developer implements, the reviewer comments. Request fixes with
   `/dev …`.
5. **Gate 3**: approve and merge.

**Changing a test after approval**: remove `tests-approved`, push your change
(or request it with `/tester`), then set the label again: the lock moves to
the new commit and the developer is relaunched.

## Structure

```
.claude/agents/        the 4 roles (prompt + allowed tools + hooks)
.claude/hooks/         tester / developer write guard
.github/workflows/     ci, agent-tester, agent-developer (+ reviewer), agent-mention
scripts/ci/            CI gates (tests only, red tests, lock)
scripts/lib/           single definition of a "test file"
apps/api/              Node.js backend (DDD + hexagonal)
apps/mobile/           React Native app (to be initialized)
docs/adr/              architecture decisions
```
