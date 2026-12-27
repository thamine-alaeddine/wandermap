# Wandermap — project rules (read by every agent)

Location-based travel social network: each user has a map profile with spots
(photos, rating, recommendation). End-to-end personal project: engineering
quality comes before speed.

## Stack

- Backend: Node.js 22 + strict TypeScript, pnpm monorepo (`apps/api`).
- Web: React + Vite (`apps/web`), split by feature (ADR 0005).
- Cloud: AWS (RDS PostgreSQL + PostGIS, S3, Cognito, EventBridge/SQS), IaC with CDK.
- Tests: Vitest, fast-check (properties), Stryker (mutation), Testcontainers (integration).

## Architecture: DDD + hexagonal

Each bounded context lives in `apps/api/src/<context>/`:

```
domain/          entities, value objects, events, ports (interfaces)
application/     use cases (commands / queries)
infrastructure/  adapters: PostGIS, S3, Cognito, EventBridge…
interface/       HTTP controllers, DTOs
```

Contexts: `travel-journal` (Spot, Trip), `media`, `social`, `identity`,
`discovery` (read model). Minimal shared code: `shared-kernel/`.

Non-negotiable rules (checked by `pnpm depcruise` in CI):

1. `domain/` imports **nothing** but its own `domain/` and `shared-kernel/`:
   no npm package, no Node module, no AWS, no framework.
2. `application/` never imports `infrastructure/` or `interface/`.
3. A context does not import the inside of another context: it goes through
   events or through `shared-kernel/`.
4. `shared-kernel/` depends on nothing.
5. No circular dependency.

Domain conventions:

- Ubiquitous language in English in the code (Spot, Trip, Rating, Location…).
- Immutable value objects, built by a `create()` factory that validates the
  invariants and throws a `DomainError` subclass with a stable `code`.
- Small aggregates, referencing each other by identifier.
- ORM entities stay in `infrastructure/`; mappers convert them.
- Relative imports with the `.js` extension (TypeScript in `NodeNext`).

Reference examples: `apps/api/src/travel-journal/domain/location.ts` and `rating.ts`.

## Tests

- Test files: `*.spec.ts` and `*.spec.tsx` (unit), `*.prop.spec.ts` (property),
  `*.int.spec.ts` (integration), `test/` and `__fixtures__/` folders.
- Each acceptance test name starts with the issue's criterion identifier:
  `it('AC2 — rejects a rating above 5', …)`.
- Test behavior through the domain's public API, never internal details.
- No mocking the domain. Ports are replaced by in-memory adapters.
- Minimum mutation score: 80% (blocking in CI).

## Commands

```
pnpm test              # all tests
pnpm test:mutation     # Stryker
pnpm typecheck
pnpm depcruise         # architecture rules
pnpm lint              # Biome (pnpm lint:fix to fix)
```

## Workflow and human gates

1. **planner** creates `story` issues → the human sets `ready`.
2. **developer** starts in CI when the human sets `ready` (`agent-developer.yml`;
   locally: `./scripts/agent.sh developer <issue>`). A story with open
   dependencies waits with `agent:blocked` and `agent-retry.yml` starts it once
   they are closed. A failed run is retried once. It runs the
   TDD loop, one test case at a time and one commit per red (`test(…)`),
   green (`feat(…)`) and refactor (`refactor(…)`) step; when the story is
   done, `scripts/finish-story.sh` checks it, pushes and opens the PR →
   **reviewer** runs pr-triage first (see below), comments, and returns a
   verdict (CI). Blocking or important points send it back to the developer
   without human approval, whatever the triage (`agent-fix.yml`, at most 2
   rounds). A passed review on an `AGENT_REVIEW` PR is merged by the workflow
   once CI is green; any other PR is labelled `awaiting-human` and mentions
   the human, who can still request fixes by
   submitting a "Request changes" review (developer in CI, same loop, same
   single push).
3. The human merges every other PR. Agents never merge: only the `merge` job of
   `agent-reviewer.yml` does, after re-running the triage heuristics.

## Code review: triage first

Before reviewing any pull request, branch or diff, run the `pr-triage` skill
(`.claude/skills/pr-triage/SKILL.md`). It scores the change on blast radius, behavioral complexity
and potential damage (0-5 each), and `pr_triage.py decide` returns the verdict.

- `AGENT_REVIEW`: continue with the normal agent code review; the workflow
  merges the PR if it passes.
- `HUMAN_REVIEW`: do not approve or merge. Post the triage report, with its
  "where the human reviewer should look" list. Review fixes still run
  automatically; a human reviews the result before merging.

Never state a verdict that `decide` did not produce. Never lower a score
without file:line evidence.

## Forbidden for all agents

- Modifying `.github/`, `.claude/`, `scripts/`, `CLAUDE.md` or the quality
  thresholds (Stryker, dependency-cruiser).
- Adding an npm dependency without explicitly justifying it in the PR.
- Setting or removing the `ready` label.
- Disabling, skipping (`.skip`, `.todo`) or weakening a test.
- Writing a secret, a key or a real user's coordinates in the code.
