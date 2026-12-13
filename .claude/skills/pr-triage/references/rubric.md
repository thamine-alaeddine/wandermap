# PR triage rubric

Three metrics, each scored 0–5. Score the **worst plausible** outcome, not the
likely one. When a change sits between two levels, take the higher one.

---

## 1. Blast radius: how far can a fault reach?

> If this change is wrong, how much of the system, and how many users or
> consumers, can the fault reach?

| Score | Level | Anchors |
|---|---|---|
| 0 | None | Nothing runs differently: docs, comments, tests only, removal of code confirmed unreferenced. |
| 1 | Contained | A leaf function or component with 1–2 callers in one feature, or code behind a flag that is off by default. |
| 2 | One feature | Several callers inside one bounded area: one endpoint, page, command, or job. |
| 3 | Several features | Shared module, util, or base class; an internal API used across modules; dependency bump; app-level config. |
| 4 | Whole application | DB schema or migrations, auth middleware, the request pipeline, public API or event contracts others consume, CI/CD, global config, infra for one service. |
| 5 | Beyond the app | Several services, repos, or tenants; shared infra (network, DNS, IAM, cluster); a library published to other teams; data read by other systems. |

**Look outside the diff.** Blast radius is mostly about who *calls* the changed
code, and they don't appear in the diff. Grep for callers of every changed
exported symbol, changed signature, or changed shared type.

---

## 2. Behavioral complexity: how hard is it to reason about?

> How hard is it to predict everything this change will do, including edge
> cases, just by reading it?

| Score | Level | Anchors |
|---|---|---|
| 0 | No behavior change | Rename, formatting, type-only changes, comments. |
| 1 | Linear | A changed constant, text, or simple mapping; a single path. |
| 2 | A few branches | New condition or validation, straightforward CRUD, a small function with tests. |
| 3 | Interacting logic | Several conditions that interact, error/fallback paths, state carried across calls, dates/time zones/rounding/currency, non-trivial queries. |
| 4 | Timing- or state-dependent | Concurrency, async orchestration, transactions, caching and invalidation, retries and idempotency, event-driven flows, state machines, data-transforming migrations. |
| 5 | Emergent | Distributed consistency, novel algorithms, security protocols or crypto, non-deterministic behavior, or behavior you can't reasonably test locally. |

Adjustments:
- **+1** when the new branches have no tests, or when a large diff could hide a small behavior change.
- **−1** when the change is mechanical and tests cover the failure paths, not only the happy path.

---

## 3. Potential damage: how bad is the worst case?

> If the worst plausible fault ships, what does it cost, and can it be undone?

| Score | Level | Anchors |
|---|---|---|
| 0 | None | Cosmetic, docs, internal tooling with no users. |
| 1 | Annoyance | Minor UI glitch or log noise; noticed fast, fixed by a redeploy. |
| 2 | Degraded | A feature misbehaves for some users, or a job fails and retries; no harm to data; a rollback restores everything. |
| 3 | Outage or wrong output | A feature is down, wrong results are shown or emailed, performance collapses; recoverable, but users notice; data changes are reversible. |
| 4 | Lasting harm | Data corruption that needs repair, money miscalculated, a narrow security weakness, compliance exposure, sustained outage of a core flow. |
| 5 | Irreversible or severe | Data loss with no recovery path, PII or secret exposure, auth bypass, money charged or moved wrongly at scale, legal or safety consequences. |

**Irreversibility adds +1.** If a rollback does not undo the effect (emails
sent, rows deleted, payments made, data sent to a third party), score one
level higher.

---

## Mitigations that can lower a score

Lower a score only with concrete evidence from the diff or the repo:

- The new path sits behind a feature flag that defaults to off (blast, damage).
- Tests exercise the failure paths, not only the happy path (complexity).
- A heuristic keyword hit is a false positive. For example, `session` refers to a UI wizard step, not an auth session. Name the file and line.

Don't lower a score because of the PR description, the author's seniority, or
"it's a small change". Judge the diff.

---

## Decision policy (defaults, set in `pr-triage.toml`)

Human review is required if **any** of these holds:

1. Any metric is **≥ 4**.
2. The sum of the three is **≥ 9**.
3. Potential damage is **≥ 3** and blast radius is **≥ 3**.
4. Potential damage is **≥ 3** and behavioral complexity is **≥ 3**.
5. Runtime code changed with **no tests**, and any metric is **≥ 3**.
6. A changed file matches `always_human_paths`.

Otherwise an agent review is sufficient.

The agent may raise any heuristic score freely, but may lower one by **at most
1** (`max_downward_override`). A larger cut is clamped, so a keyword false
positive costs one human look rather than letting a risky change slip through.

---

## Prompt for agents that don't load this as a skill

```
You are triaging a pull request to decide whether it needs a human reviewer.
Read the diff and the heuristic analysis JSON. Score these three metrics
from 0 to 5 using the rubric: blast_radius, behavioral_complexity,
potential_damage. Score the worst plausible outcome, and take the higher
level when you're unsure. Look up callers of changed exported symbols
outside the diff. You may raise heuristic scores; lower one only with a
concrete file:line reason, and never by more than 1.
Answer with JSON only:
{"blast_radius": {"score": n, "evidence": "..."},
 "behavioral_complexity": {"score": n, "evidence": "..."},
 "potential_damage": {"score": n, "evidence": "..."},
 "human_focus": ["file:line - what a human should check", ...]}
```
