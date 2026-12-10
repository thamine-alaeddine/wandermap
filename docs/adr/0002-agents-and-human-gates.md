# ADR 0002 — Agent-driven development with human gates

- Status: superseded by [ADR 0003](0003-developer-writes-its-own-tests.md)
- Date: 2026-12-05

## Context

Development is delegated to specialized Claude agents. The main risk is an
agent "grading its own homework": a developer who also writes its tests, or
weakens them to make them pass.

## Decision

- Four separate roles: planner, tester, developer, reviewer, each with
  limited tools (`.claude/agents/`).
- Enforced TDD: the tester writes red tests **before** the implementation.
- Three human gates: story ready (`ready`), tests approved
  (`tests-approved`), merge.
- After approval, tests are locked by a git tag and a CI job; the developer
  has no legitimate way to change them.
- Test quality is measured by mutation testing (Stryker, 80% threshold), not
  by coverage.
- The locks that matter live in CI and branch protection; agent hooks and
  permissions are only a first barrier.

## Consequences

- Each story needs two short human interventions, at the moments where they
  add the most value (the test contract and the merge).
- Property and mutation tests make cheating (hard-coded values, weak tests)
  automatically detectable.
- Token cost: one tester + developer + reviewer run per story.
