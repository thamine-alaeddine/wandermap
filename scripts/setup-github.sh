#!/usr/bin/env bash
# Creates the agent-flow labels in the current GitHub repository.
# Usage: ./scripts/setup-github.sh   (requires an authenticated gh)
set -euo pipefail

label() { gh label create "$1" --color "$2" --description "$3" --force; }

label "epic"            "3e4b9e" "Epic grouping user stories, written by the planner"
label "story"           "1d76db" "User story written by the planner"
label "ready"           "0e8a16" "HUMAN GATE 1: story approved, starts the developer"
label "phase:review"    "c5def5" "Implementation ready, agent review done, awaiting the human"
label "awaiting-human"  "d93f0b" "Agents are done: the maintainer must act on this PR or issue"
label "agent:fixing"    "fbca04" "The developer is applying the agent review"
label "agent:blocked"   "b60205" "The developer failed on this story: see the linked run"

echo "Labels created. Remaining steps: see README.md, \"Setup\" section."
