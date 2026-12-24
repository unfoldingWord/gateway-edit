#!/bin/bash

# Script to run the application with local copies of the RCL dependencies
# (their src folders in sibling directories, e.g. ../translation-helps-rcl/src).
#
# Usage: ./scripts/use-local-deps.sh                 # every local repo that is installed
#        ./scripts/use-local-deps.sh uw-scripture-tsv   # only the repos named
#
# A repo is used only if its folder has node_modules (its own dependencies are
# resolved from there), so run yarn/pnpm install in a sibling repo first.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RCL_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

# repo name and the env var that makes vite.config.js alias it
REPOS=(
  "translation-helps-rcl:VITE_USE_LOCAL_RCL"
  "single-scripture-rcl:VITE_USE_LOCAL_SCRIPTURE_RCL"
  "gitea-react-toolkit:VITE_USE_LOCAL_GITEA_TOOLKIT"
  "scripture-resources-rcl:VITE_USE_LOCAL_SCRIPTURE_RESOURCES_RCL"
  "uw-scripture-tsv:VITE_USE_LOCAL_SCRIPTURE_TSV"
)

is_requested() {
  [ $# -eq 0 ] && return 0
  local repo="$1"; shift
  for name in "$@"; do
    [ "$name" = "$repo" ] && return 0
  done
  return 1
}

echo "Using local dependencies:"
for entry in "${REPOS[@]}"; do
  repo="${entry%%:*}"
  flag="${entry##*:}"
  if [ $# -gt 0 ] && ! is_requested "$repo" "$@"; then
    continue
  fi
  if [ ! -d "$RCL_DIR/$repo/src" ]; then
    echo "- $repo: skipped, $RCL_DIR/$repo/src not found"
  elif [ ! -d "$RCL_DIR/$repo/node_modules" ]; then
    echo "- $repo: skipped, its dependencies are not installed (run yarn or pnpm install in $RCL_DIR/$repo)"
  else
    echo "- $repo"
    export "$flag=true"
  fi
done

yarn dev:vite
