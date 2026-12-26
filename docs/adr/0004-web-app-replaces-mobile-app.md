# ADR 0004 — Web app replaces the mobile app

- Status: accepted
- Date: 2026-12-14

## Context

The stack planned a React Native / Expo mobile client (`apps/mobile`), never
initialized. We want fast visual feedback on each API slice we ship, and a
single client to keep at the project's quality bar (TDD, mutation score).

## Decision

- The Wandermap client is a web app. It is the product client, not a
  throwaway viewer, and follows the same test and quality rules as the API.
- The Expo mobile app is dropped. A native app comes back only through a new
  ADR.
- The web app must stay usable on a phone browser (responsive layout, browser
  geolocation when needed).

## Consequences

- One client to build and maintain; native-only features (background
  location, push notifications) are unavailable until a new decision.
- `CLAUDE.md` (stack section) and `apps/mobile/` must be updated by the human.
