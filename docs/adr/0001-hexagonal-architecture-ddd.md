# ADR 0001 — Hexagonal architecture and DDD

- Status: accepted
- Date: 2026-12-05

## Context

The business core must stay independent of AWS and frameworks, so the domain
can be tested without infrastructure and adapters (PostGIS, S3, Cognito…) can
be swapped without touching business rules.

## Decision

- Split into bounded contexts: `travel-journal`, `media`, `social`,
  `identity`, `discovery` (CQRS read model).
- In each context: `domain/`, `application/`, `infrastructure/`, `interface/`.
- Modular monolith deployed as a single service until load justifies more;
  contexts communicate through domain events.
- Dependency rules checked automatically by dependency-cruiser.

## Consequences

- The domain is tested in milliseconds, without a database or network.
- Somewhat more code (ports, mappers) than a classic layered architecture.
- Extracting a context into a separate service remains possible later.
