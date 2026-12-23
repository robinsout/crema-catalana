#!/usr/bin/env bash
# Deletes old patches of one Node major from /opt/node and root's nvm. The folders are shared with other
# services of this machine, so a version stays while a link in /opt/node points to it, a process runs on
# it, or it is nvm's default. Other majors are never touched. Run as root by deploy/install.sh.
#   deploy/prune-node.sh MAJOR [--dry-run]
set -euo pipefail

MAJOR="${1:-}"
DRY_RUN="${2:-}"
NODE_ROOT="${NODE_ROOT:-/opt/node}"
NVM_DIR="${NVM_DIR:-/root/.nvm}"
PROC_ROOT="${PROC_ROOT:-/proc}"

if ! [[ "$MAJOR" =~ ^[0-9]+$ ]] || { [ -n "$DRY_RUN" ] && [ "$DRY_RUN" != --dry-run ]; }; then
  echo "usage: prune-node.sh MAJOR [--dry-run]"; exit 2
fi
if [ ! -x "$NODE_ROOT/sync-current/bin/node" ]; then
  echo "!!! $NODE_ROOT/sync-current has no node: nothing is deleted"; exit 1
fi

# One version per line: v24.24.0
keep="$(
  {
    for link in "$NODE_ROOT"/*; do
      if [ -L "$link" ]; then readlink "$link"; fi
    done
    for exe in "$PROC_ROOT"/[0-9]*/exe; do
      readlink "$exe" 2>/dev/null || true   # kernel threads and finished processes have no target
    done
    cat "$NVM_DIR/alias/default" 2>/dev/null || true
  } | { grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' || true; } | sort -u
)"

for dir in "$NODE_ROOT/v$MAJOR".* "$NVM_DIR/versions/node/v$MAJOR".*; do
  [ -d "$dir" ] && [ ! -L "$dir" ] || continue
  if grep -qxF "$(basename "$dir")" <<<"$keep"; then continue; fi
  if [ -n "$DRY_RUN" ]; then echo "    would delete $dir"; continue; fi
  rm -rf "$dir"
  echo "    deleted $dir"
done
