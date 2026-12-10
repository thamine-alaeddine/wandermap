# ADR 0003 — The developer writes its own tests

- Status: accepted
- Date: 2026-12-10
- Supersedes: [ADR 0002](0002-agents-and-human-gates.md)

## Context

ADR 0002 split test writing (tester) from implementation (developer), with a
human gate in between to approve and lock the tests. That gate made every
story wait for a human twice, and the hand-off between two agents cost an
extra run and often a `/tester` round trip.

## Decision

- Three roles: planner, developer, reviewer. The tester role is removed.
- The developer runs the real TDD loop, one test case at a time, and commits
  every step: red (`test(…)`), green (`feat(…)`), refactor (`refactor(…)`).
- The developer runs locally only (`scripts/agent.sh developer <issue>`) and
  commits on a local `story/*` branch. It pushes once, when the story is
  done, through `scripts/finish-story.sh`, which runs the definition of done
  first; a hook blocks any other push or PR creation. The reviewer runs in CI
  on that push.
- `scripts/ci/check-tdd-history.mjs` replays the commits, in
  `finish-story.sh` and in CI on `story/*` branches: each red commit adds exactly one
  failing test case, each green commit follows a red one without touching
  tests, refactors keep everything green. A hook keeps one step per commit
  while the agent works.
- Two human gates: story ready (`ready`) and merge. The `tests-approved` gate,
  the test lock and the tests-phase CI checks are removed.
- Test quality is still measured by mutation testing (Stryker, 80% threshold)
  and checked by the reviewer and the human at merge.

## Consequences

- One human intervention less per story, and one agent run less.
- The developer writes stories on the maintainer's machine. Review fixes can
  run in CI, on a `/fix` comment from the maintainer: same agent, same hooks,
  same single push through `finish-story.sh`. Fixes are never automatic, so
  reviewer and developer cannot loop on each other.
- Nothing half-done reaches GitHub: every push is a finished story, so the
  reviewer runs on every push to a `story/*` branch.
- The developer grades its own homework: the history proves each test came
  before its code and failed first; mutation testing, the reviewer and the
  human at merge judge the quality of the tests.
- The history check cannot tell a refactor from new untested behavior when
  the tests stay green; mutation testing and review catch that.
- One full test run per commit in CI: slower checks on long stories.
- Branches must stay linear (no merge commits, no squash before merge
  review); squash merging into `main` is still fine.
