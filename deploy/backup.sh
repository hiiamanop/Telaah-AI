#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$HOME/telaah-backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="$BACKUP_DIR/telaah-$STAMP.tar.gz"
KEEP="${BACKUP_KEEP:-14}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

cd "$ROOT"

EXCLUDES=(
  --exclude="./node_modules"
  --exclude="./.next"
  --exclude="./.git"
  --exclude="./.env.bak.*"
  --exclude="./data/qdrant_storage"
)

if [ "${INCLUDE_QDRANT:-0}" = "1" ]; then
  EXCLUDES=(
    --exclude="./node_modules"
    --exclude="./.next"
    --exclude="./.git"
    --exclude="./.env.bak.*"
  )
fi

if [ -f .env ]; then
  tar -czf "$ARCHIVE" "${EXCLUDES[@]}" .env data
else
  tar -czf "$ARCHIVE" "${EXCLUDES[@]}" data
fi

chmod 600 "$ARCHIVE"

# Keep the newest N archives.
ls -1t "$BACKUP_DIR"/telaah-*.tar.gz 2>/dev/null | tail -n "+$((KEEP + 1))" | xargs -r rm -f

echo "Backup written: $ARCHIVE"
echo "Retention: $KEEP archives"
