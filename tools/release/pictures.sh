#!/usr/bin/env bash
# Builds two commits and takes the same pictures of both on this machine. See README.md beside it.
# Usage: tools/release/pictures.sh <base-ref> <head-ref> [--quick] [scene…]
set -euo pipefail
[ $# -ge 2 ] || { echo "usage: $0 <base-ref> <head-ref> [--quick] [scene…]" >&2; exit 2; }
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
base=$(git -C "$repo" rev-parse --verify "$1^{commit}")
head=$(git -C "$repo" rev-parse --verify "$2^{commit}")
shift 2
work=${PICTURES_DIR:-${TMPDIR:-/tmp}/stellwerk-pictures}

# The faces drawn for a side are kept for its next build, which then takes a fraction of the time.
build() {
  local side=$1 commit=$2 source=$work/$1/source
  mkdir -p "$work/$side"
  [ ! -e "$source" ] || git -C "$repo" worktree remove --force "$source"
  git -C "$repo" worktree add -q --detach "$source" "$commit"
  echo "building $side ${commit:0:8}"
  VITE_TEST_HOOKS=1 FACES_CACHE=$work/$side/faces make -C "$source" site BASE=/ >"$work/$side/build.log" 2>&1 ||
    { tail -30 "$work/$side/build.log" >&2; exit 1; }
  rm -rf "${work:?}/$side/site"
  mv "$source/build/site" "$work/$side/site"
  git -C "$repo" worktree remove --force "$source"
}
build base "$base"
build head "$head"

make -C "$repo" web/node_modules >/dev/null
pictures=$repo/web/tools/pictures
for side in base head; do
  echo "pictures of $side"
  node --experimental-strip-types "$pictures/take.ts" "$work/$side/site" "$work/$side/pictures" "$@"
done
# What stays is the report, the pictures that differ, and the drawn faces for the next time.
trap 'rm -rf "${work:?}"/{base,head}/{site,pictures}' EXIT
node --experimental-strip-types "$pictures/report.ts" "$work/base/pictures" "$work/head/pictures" "$work/out" |
  tee "$work/report.txt"
