#!/usr/bin/env bash
# Runs a Claude agent locally under its own GitHub App, never your gh account.
# Usage: ./scripts/agent.sh planner [claude args…]
#        ./scripts/agent.sh developer <issue> [claude args…]
# The developer works on a local story/<issue>-<title> branch and pushes only
# through scripts/finish-story.sh. The reviewer only runs in CI.
# Needs the <AGENT>_APP_ID repo variable and ~/.config/wandermap/<agent>.pem.
set -euo pipefail

agent="${1:?usage: $0 planner|developer <issue> [claude args…]}"
shift
case "$agent" in
  planner)   perms='{"issues":"write","metadata":"read"}' ;;
  developer) perms='{"contents":"write","pull_requests":"write","issues":"read","metadata":"read"}' ;;
  *) echo "Unknown agent: $agent" >&2; exit 1 ;;
esac

key="${AGENT_APP_KEY:-$HOME/.config/wandermap/$agent.pem}"
[ -r "$key" ] || { echo "App private key not found: $key" >&2; exit 1; }
var="$(printf '%s' "$agent" | tr '[:lower:]' '[:upper:]')_APP_ID"
app_id=$(gh variable get "$var")
repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)

b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
now=$(date +%s)
head=$(printf '{"alg":"RS256","typ":"JWT"}' | b64)
body=$(printf '{"iat":%d,"exp":%d,"iss":"%s"}' $((now - 60)) $((now + 540)) "$app_id" | b64)
sig=$(printf '%s.%s' "$head" "$body" | openssl dgst -sha256 -sign "$key" | b64)
jwt="$head.$body.$sig"
api() { curl -fsS -H "Authorization: Bearer $jwt" -H "Accept: application/vnd.github+json" "$@"; }

slug=$(api https://api.github.com/app | jq -r .slug)
inst=$(api "https://api.github.com/repos/$repo/installation" | jq -r .id)
token=$(api -X POST "https://api.github.com/app/installations/$inst/access_tokens" \
  -d "{\"permissions\":$perms}" | jq -r .token)
bot_id=$(curl -fsS "https://api.github.com/users/${slug}%5Bbot%5D" | jq -r .id)

# gh calls, commits and pushes all act as the app (token valid 1 h).
export GH_TOKEN="$token"
export GIT_AUTHOR_NAME="${slug}[bot]" GIT_COMMITTER_NAME="${slug}[bot]"
export GIT_AUTHOR_EMAIL="${bot_id}+${slug}[bot]@users.noreply.github.com"
export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
export GIT_CONFIG_COUNT=3
export GIT_CONFIG_KEY_0='url.https://github.com/.insteadOf' GIT_CONFIG_VALUE_0='git@github.com:'
export GIT_CONFIG_KEY_1='credential.https://github.com.helper' GIT_CONFIG_VALUE_1=''
export GIT_CONFIG_KEY_2='credential.https://github.com.helper' GIT_CONFIG_VALUE_2='!gh auth git-credential'

[ "$agent" = developer ] || exec claude --agent "$agent" "$@"

issue="${1:?usage: $0 developer <issue> [claude args…]}"
shift
gh issue view "$issue" --json labels -q '.labels[].name' | grep -qx ready \
  || { echo "Issue #$issue is not labelled ready: the story needs your approval first." >&2; exit 1; }

title=$(gh issue view "$issue" --json title -q .title)
slug=$(printf '%s' "$title" | iconv -f utf-8 -t ascii//TRANSLIT \
  | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+|-+$//g' | cut -c1-40)
branch="story/${issue}-${slug}"

if [ "$(git symbolic-ref --quiet --short HEAD || true)" != "$branch" ]; then
  [ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Uncommitted changes: commit or stash them first." >&2; exit 1; }
  if git show-ref --verify --quiet "refs/heads/$branch"; then
    git switch "$branch"
  else
    git fetch --quiet origin main
    git switch -c "$branch" origin/main
  fi
fi

exec claude --agent developer "$@" \
  "Implement issue #$issue with the TDD loop on branch $branch, then run ./scripts/finish-story.sh. If its PR already exists, apply the review fixes first."
