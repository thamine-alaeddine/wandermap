#!/usr/bin/env bash
# Ends a story: checks the definition of done, then pushes the story branch and
# opens its PR (or updates it). The only way the developer agent pushes.
# Usage: ./scripts/finish-story.sh   (on a story/<n>-<title> branch)
set -euo pipefail

branch=$(git symbolic-ref --quiet --short HEAD) || { echo "Detached HEAD: switch to the story branch." >&2; exit 1; }
[[ "$branch" =~ ^story/([0-9]+)- ]] || { echo "Not a story/<n>-<title> branch: $branch" >&2; exit 1; }
issue="${BASH_REMATCH[1]}"

# In CI, claude-code-action restores these paths from main, so they differ on an older branch.
restored=()
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  restored=(':/!.claude' ':/!.mcp.json' ':/!.claude.json' ':/!.gitmodules' ':/!.ripgreprc'
    ':/!CLAUDE.md' ':/!CLAUDE.local.md' ':/!AGENTS.md' ':/!.husky')
fi

pending="$(git status --porcelain --untracked-files=no -- :/ ${restored[@]+"${restored[@]}"}; git status --porcelain -- apps)"
if [ -n "$pending" ]; then
  printf '%s\n' "$pending"
  echo "Uncommitted changes: finish the current TDD step first." >&2
  exit 1
fi

git fetch --quiet origin main
pnpm typecheck
pnpm lint
pnpm depcruise
pnpm test
pnpm test:mutation
node scripts/ci/check-tdd-history.mjs origin/main

git push -u origin "$branch"

if gh pr view "$branch" --json number >/dev/null 2>&1; then
  echo "Pushed: PR $(gh pr view "$branch" --json url -q .url) updated."
  exit 0
fi

title=$(gh issue view "$issue" --json title -q .title)
gh pr create --base main --head "$branch" --title "[#${issue}] ${title}" --label "phase:review" --body-file - <<BODY
Closes #${issue}

Written with the TDD loop by the developer agent: one commit per red, green
and refactor step, replayed by the "TDD history" check.

- [ ] Every ACx criterion of the issue has at least one test named "ACx — …"
- [ ] Tests check behavior, not implementation
- [ ] Boundary values, error cases and invariants covered
- [ ] No existing test weakened, skipped or deleted
- [ ] No flaky test (clock, randomness, execution order)
BODY
