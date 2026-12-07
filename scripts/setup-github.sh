#!/usr/bin/env bash
# Creates the agent-flow labels in the current GitHub repository.
# Usage: ./scripts/setup-github.sh   (requires an authenticated gh)
set -euo pipefail

label() { gh label create "$1" --color "$2" --description "$3" --force; }

label "epic"            "3e4b9e" "Epic grouping user stories, written by the planner"
label "story"           "1d76db" "User story written by the planner"
label "ready"           "0e8a16" "HUMAN GATE 1: story approved, starts the tester"
label "phase:tests"     "fbca04" "Red tests awaiting human review"
label "tests-approved"  "0e8a16" "HUMAN GATE 2: tests approved and locked, starts the developer"
label "phase:review"    "c5def5" "Implementation ready, agent review done, awaiting the human"

echo "Labels created. Remaining steps: see README.md, \"Setup\" section."
