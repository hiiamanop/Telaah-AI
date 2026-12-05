#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

APP_IMAGE="${APP_IMAGE:?APP_IMAGE must be set}"
SCRAPER_IMAGE="${SCRAPER_IMAGE:?SCRAPER_IMAGE must be set}"

STATE_DIR="$ROOT/data/deploy"
STATE_FILE="$STATE_DIR/current.env"
PREVIOUS_STATE_FILE="$STATE_DIR/previous.env"

mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR"

if [ -f "$STATE_FILE" ]; then
  cp "$STATE_FILE" "$PREVIOUS_STATE_FILE"
  chmod 600 "$PREVIOUS_STATE_FILE"
fi

read_state() {
  local key="$1"
  [ -f "$STATE_FILE" ] || return 0
  grep -E "^${key}=" "$STATE_FILE" | tail -1 | cut -d= -f2- || true
}

PREVIOUS_APP_IMAGE="$(read_state APP_IMAGE)"
PREVIOUS_SCRAPER_IMAGE="$(read_state SCRAPER_IMAGE)"

rollback() {
  if [ -z "${PREVIOUS_APP_IMAGE:-}" ] || [ -z "${PREVIOUS_SCRAPER_IMAGE:-}" ]; then
    echo "No previous image state; manual rollback required."
    return 0
  fi
  if ! podman image exists "$PREVIOUS_APP_IMAGE" || ! podman image exists "$PREVIOUS_SCRAPER_IMAGE"; then
    echo "Previous images are missing; manual rollback required."
    return 0
  fi

  echo "Rolling back to:"
  echo "  app:     $PREVIOUS_APP_IMAGE"
  echo "  scraper: $PREVIOUS_SCRAPER_IMAGE"
  APP_IMAGE="$PREVIOUS_APP_IMAGE" SCRAPER_IMAGE="$PREVIOUS_SCRAPER_IMAGE" \
    ./deploy/podman/up.sh || true
}

if [ ! -f .env ]; then
  echo "ERROR: .env not found on the deploy host."
  exit 1
fi

if [ ! -f data/brokers_registry.json ]; then
  echo "ERROR: data/brokers_registry.json not found on the deploy host."
  exit 1
fi

echo "Building app image: $APP_IMAGE"
podman build --platform linux/amd64 \
  --label "org.opencontainers.image.revision=${GITHUB_SHA:-unknown}" \
  -t "$APP_IMAGE" .

echo "Building scraper image: $SCRAPER_IMAGE"
podman build --platform linux/amd64 \
  --label "org.opencontainers.image.revision=${GITHUB_SHA:-unknown}" \
  -t "$SCRAPER_IMAGE" -f scraper/Dockerfile .

echo "Backing up durable data ..."
./deploy/podman/backup.sh

echo "Deploying with Podman ..."
APP_IMAGE="$APP_IMAGE" SCRAPER_IMAGE="$SCRAPER_IMAGE" \
  ./deploy/podman/up.sh

echo "Waiting for /api/health ..."
ready=0
for _ in $(seq 1 60); do
  if curl -fsS -m 3 -o /dev/null http://127.0.0.1:3000/api/health; then
    ready=1
    break
  fi
  sleep 2
done

if [ "$ready" -eq 1 ] && ! curl -fsS -m 10 -o /dev/null http://127.0.0.1:3000/; then
  ready=0
fi

if [ "$ready" -ne 1 ]; then
  echo "ERROR: health check failed after deploy."
  ./deploy/podman/status.sh || true
  rollback
  exit 1
fi

{
  echo "APP_IMAGE=$APP_IMAGE"
  echo "SCRAPER_IMAGE=$SCRAPER_IMAGE"
  echo "DEPLOYED_AT=$(date -Iseconds)"
  echo "COMMIT_SHA=${GITHUB_SHA:-unknown}"
} > "$STATE_FILE.tmp"
mv "$STATE_FILE.tmp" "$STATE_FILE"
chmod 600 "$STATE_FILE"

echo "Deploy complete."
echo "  app:     $APP_IMAGE"
echo "  scraper: $SCRAPER_IMAGE"
echo "  state:   $STATE_FILE"
