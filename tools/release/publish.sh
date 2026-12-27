#!/usr/bin/env bash
# Merges a checked commit into main, pushes it and waits for GitHub to check and publish it.
# Usage: tools/release/publish.sh <commit> "<merge message>" [main checkout]   the one this is run from, without one
set -euo pipefail
commit=$1 message=$2
cd "$(git -C "${3:-.}" rev-parse --show-toplevel)"

AUTHOR=158461+devboy@users.noreply.github.com
MARKS='^(<<<<<<<|>>>>>>>)( |$)'
refuse() {
  echo "REFUSED: $*" >&2
  exit 1
}

# One release at a time.
LOCK=/tmp/stellwerk-publish.lock
mkdir "$LOCK" 2>/dev/null || refuse "another release is under way ($LOCK)"
trap 'rmdir "$LOCK"' EXIT

git fetch -q
[ "$(git branch --show-current)" = main ] || refuse "this checkout is not on main"
[ -z "$(git status --porcelain)" ] || refuse "this checkout is not clean"
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || refuse "main is not where origin/main is"

# Other people's pictures live on the branch `wall` and never in the history of main.
flyers=$(git log --name-only --format= "origin/main..$commit" -- '*poster-tresor*' '*berghain*' 'web/public/studio/wall')
[ -z "$flyers" ] || refuse "other people's pictures in the history"
if git grep -nE "$MARKS" "$commit" -- web internal cmd data; then refuse "conflict marks"; fi
authors=$(git log --format=%ae "origin/main..$commit" | sort -u | grep -vxF "$AUTHOR" || true)
[ -z "$authors" ] || refuse "commits by $authors"

git merge --no-ff -q -m "$message" "$commit"
if git grep -nE "$MARKS" -- web internal cmd data; then refuse "conflict marks after the merge"; fi
git push -q origin main

head=$(git rev-parse origin/main)
echo "pushed $head"
run=
for _ in $(seq 12); do
  run=$(gh run list --branch main --limit 8 --json databaseId,headSha -q ".[] | select(.headSha == \"$head\").databaseId" | head -1)
  [ -n "$run" ] && break
  sleep 10
done
[ -n "$run" ] || refuse "pushed, but no run of $head was found"
echo "run $run"
gh run watch "$run" --exit-status --interval 15 >/dev/null 2>&1 && status=0 || status=1
gh run view "$run" --json conclusion,jobs -q '.conclusion, (.jobs[] | select(.conclusion != "success") | [.name, .conclusion] | @tsv)'
exit "$status"
