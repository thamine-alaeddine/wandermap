# ADR 0005 — Web app split by feature, layered inside each feature

- Status: accepted
- Date: 2026-12-14

## Context

The web app (ADR 0004) must keep display apart from logic and rules, and must
not be tied to its map library, so MapLibre can be swapped later. The
dependency-cruiser rules already treat each top-level folder of
`apps/*/src` as an isolated unit with `domain/`, `application/`,
`infrastructure/` and `interface/` layers.

## Decision

- Top-level folders of `apps/web/src` are features (`sign-in`, `spot-map`,
  `spot-creation`), not bounded contexts. Features never import each other;
  only `main.tsx` / `App.tsx` at the `src/` root wire them and choose adapters.
- Inside a feature, the API layer names are kept: `domain/` (pure rules),
  `application/` (screen logic in plain TypeScript, ports), `infrastructure/`
  (HTTP client, map adapter), `interface/` (React components that only
  render state and forward events).
- `shared-kernel/` holds the session, geo types and the `MapView` port.
- Two extra dependency-cruiser rules: `react` is imported only from
  `*/interface/` and the `src/` root files; `maplibre-gl` only from
  `*/infrastructure/`.

## Considered options

- Usual React layout (`components/`, `pages/`, `hooks/`) with `apps/web`
  excluded from the rules: rejected, nothing would stop React or MapLibre
  from leaking into logic.

## Consequences

- Screen logic is tested and mutation-tested without a DOM; React
  components only need a few rendering tests.
- Cross-feature flows (map click opens the creation form, refresh after
  creation) go through `App.tsx`, never through a direct import.
