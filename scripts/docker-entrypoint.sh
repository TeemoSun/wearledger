#!/bin/sh
set -eu

uploads_dir="${UPLOADS_DIR:-${DATA_DIR:-/data}/uploads}"

uploads_writable() {
  su-exec appuser:appuser sh -c '
    probe=$(mktemp "$1/.wearledger-write-check.XXXXXX") && rm -- "$probe"
  ' sh "$uploads_dir" 2>/dev/null
}

if [ "$(id -u)" -eq 0 ]; then
  mkdir -p "$uploads_dir"
  if ! uploads_writable; then
    if ! chown -R appuser:appuser "$uploads_dir" || ! uploads_writable; then
      echo "Error: $uploads_dir is not writable or traversable by appuser (UID 1000). Check the volume permissions and mount mode." >&2
      exit 1
    fi
  fi
  exec su-exec appuser:appuser "$@"
fi

mkdir -p "$uploads_dir"
exec "$@"
