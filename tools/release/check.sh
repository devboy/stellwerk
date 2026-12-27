#!/usr/bin/env bash
# Checks a head before it is published: what was joined into it, not only what is not committed yet.
# Usage: tools/release/check.sh [worktree]   the worktree this is run from, without one
set -euo pipefail
cd "$(git -C "${1:-.}" rev-parse --show-toplevel)"

if git grep -nE '^(<<<<<<<|>>>>>>>)( |$)' -- web internal cmd data; then
  echo "REFUSED: conflict marks" >&2
  exit 1
fi
git fetch -q origin
make check-content check-types check-format check-node
# Go only where something differs from what is published.
if ! git diff --quiet origin/main -- go.mod go.sum cmd internal data ||
  [ -n "$(git ls-files --others --exclude-standard cmd internal data)" ]; then
  make check-go
fi
