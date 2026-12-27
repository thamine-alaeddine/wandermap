#!/usr/bin/env bash
# Prints the issues a story still waits for: those of its "Depends on #n, #m."
# line that are not closed as completed.
# Usage: scripts/lib/open-dependencies.sh <issue>   (requires an authenticated gh)
set -euo pipefail

issue="${1:?usage: $0 <issue>}"
body=$(gh issue view "$issue" --json body -q .body)
dependencies=$(printf '%s\n' "$body" | { grep -E '^Depends on #' || true; } | { grep -oE '#[0-9]+' || true; } | tr -d '#')

for dependency in $dependencies; do
  state=$(gh issue view "$dependency" --json state,stateReason -q '"\(.state) \(.stateReason)"')
  [ "$state" = "CLOSED COMPLETED" ] || echo "$dependency"
done
