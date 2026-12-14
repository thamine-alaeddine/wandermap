#!/usr/bin/env bash
# Prints the story branch of an issue: story/<issue>-<title slug>.
# Usage: scripts/lib/story-branch.sh <issue>   (requires an authenticated gh)
set -euo pipefail

issue="${1:?usage: $0 <issue>}"
title=$(gh issue view "$issue" --json title -q .title)
slug=$(printf '%s' "$title" | iconv -f utf-8 -t ascii//TRANSLIT \
  | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+|-+$//g' | cut -c1-40)
printf 'story/%s-%s\n' "$issue" "$slug"
