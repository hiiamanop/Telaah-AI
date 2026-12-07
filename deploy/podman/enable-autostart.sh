#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
UNIT_DIR="$HOME/.config/systemd/user"

mkdir -p "$UNIT_DIR"

loginctl enable-linger "$USER" 2>/dev/null || true

cp "$ROOT/deploy/systemd/telaah-pod.service" "$UNIT_DIR/telaah-pod.service"
cp "$ROOT/deploy/systemd/telaah-backup.service" "$UNIT_DIR/telaah-backup.service"
cp "$ROOT/deploy/systemd/telaah-backup.timer" "$UNIT_DIR/telaah-backup.timer"

systemctl --user daemon-reload
systemctl --user enable --now telaah-pod.service
systemctl --user enable --now telaah-backup.timer

systemctl --user --no-pager --lines=0 status telaah-pod.service telaah-backup.timer || true
