# Operations

## Health

| Endpoint | Purpose | Status |
|---|---|---|
| `/api/health/live` | process liveness | 200 while the server responds |
| `/api/health/ready` | readiness | 503 when the LLM is unusable |
| `/api/health` | detailed compatibility report | 200 with per-dependency status |

`ready` treats Redis, Qdrant, and the scraper as degraded dependencies with
in-process/lexical fallbacks. The LLM is the only hard readiness gate.

## Dashboard

`/ops` (owner session) shows:

- LLM calls, prompt/completion tokens, average and p95 latency;
- estimated cost, by-model and by-operation tables;
- recent calls with model and operation labels;
- login success/failure audit events.

Usage is stored in Redis for 30 days (500-event cap) with an in-memory
fallback. Cost is $0 for local Ollama; set `LLM_INPUT_PRICE_PER_M` and
`LLM_OUTPUT_PRICE_PER_M` to estimate a hosted provider.

## Auto-start

```bash
./deploy/podman/enable-autostart.sh
```

This enables user linger, installs `telaah-pod.service`, and enables the backup
timer. The pod unit runs `podman pod start telaah-pod` after boot.

## Backup

```bash
./deploy/backup.sh
```

Default output: `~/telaah-backups/telaah-YYYYmmdd-HHMMSS.tar.gz`, mode 600,
14-day retention. It includes `.env` and `data/` but excludes
`data/qdrant_storage` by default. Use `INCLUDE_QDRANT=1` to include it and
`BACKUP_KEEP` to change retention.

Verified on 2026-12-07: a default archive was 2.7 MB, contained `.env` and
`data/chat`, had zero `qdrant_storage` entries, and extracted successfully into
a temporary directory.

Restore outline:

1. Stop the pod: `podman pod stop telaah-pod`.
2. Extract the archive into the repo root.
3. Start the pod: `podman pod start telaah-pod` or `./deploy/podman/up.sh`.
4. Verify `/api/health/ready` and `/ops`.

## Session revocation

Increment `AUTH_SESSION_VERSION` in `.env` and restart the app container. Every
cookie with the old version is rejected. Login events are in
`data/auth/events.jsonl` and `/ops`.

## Known manual work

- Stockbit refresh-token relogin.
- Qdrant backup is opt-in.
- Restore drill has not been automated.
