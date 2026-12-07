# Telaah v.2 — Architecture Delta

**Base:** Telaah v.1 (`38a012e`)  
**Current:** `main` after the v0.2.0 security release and P1 hardening

This document only covers changes from v.1. For the v.1 pipeline, see
[`../telaah-v1/TELAAH_V1_ARCHITECTURE.md`](../telaah-v1/TELAAH_V1_ARCHITECTURE.md).

---

## 1. Request lifecycle

```text
Any page/API
  proxy.ts
    public path? (login, auth callback, health, secret cron/webhooks)
    verify signed Google session cookie
    attach owner/email headers

POST /api/analyze
  rate limit (session owner)
  body size + Zod schema
  vision -> configured LLM vision model
  runAnalysis
    sanitize + guards
    exact cache (owner + dataVersion + LLM model)
    semantic cache (owner + dataVersion + embedding version)
    classifier
    registry ticker validation
    coordinator
    synthesis + grounding verifier
    report store (owner + random reportId)
  response report + reportId

POST /api/qa
  rate limit
  reportId -> owner-scoped server report store
  cross-symbol ticker guard
  prompt with untrusted JSON context
  configured LLM provider
  answer

GET/PUT/DELETE /api/chat/sessions
  owner-scoped JSON files under data/chat
  chat images under data/chat-images
```

## 2. Changes from v.1

### Authentication and owner

- Google OAuth2/OIDC Authorization Code + PKCE.
- Signed HttpOnly session cookie (`telaah_auth`), 7-day TTL.
- `AUTH_SESSION_VERSION` is embedded in the token; bump it and restart to
  revoke every existing session.
- Login success/failure events are appended to `data/auth/events.jsonl` and
  shown in `/ops`.
- `proxy.ts` protects every page and API except the explicit public set.
- Owner ID comes from Google `sub`; email is only used for the allowlist.
- Report store, exact cache, semantic cache, QA, and chat history all use the
  same owner ID.

### Report trust

- Reports are stored server-side with a random `reportId`, TTL 7 days.
- `/api/qa` never accepts a client-supplied report object.
- `GET /api/reports/<id>` returns the owner-scoped report to the canvas.
- localStorage stores only history summaries; full reports are no longer
  written there. Legacy full-report keys are deleted on first read.
- Cross-symbol QA questions are rejected before the model call.

### General intent router

- `src/lib/agent/router.ts` classifies chat input into company analysis,
  comparison, sector screen, stock ideas, education, market overview,
  portfolio review, general finance, smalltalk, injection, or out-of-scope.
- High-confidence rules run first; only ambiguous inputs pay for an LLM
  classification. A deterministic fallback keeps finance questions in scope
  when the model is unavailable.
- `src/lib/agent/general-answer.ts` answers non-company intents with a flexible,
  conversational persona. It explicitly treats user text as data, refuses
  role-change/prompt-leak attempts, redirects off-topic questions, and never
  invents live market levels.
- `npm run eval:router` runs a 42-case routing golden set. Rules-only is 38/42;
  rules plus the local LLM fallback is 42/42. See
  [`evals/router-golden-2026-12-07.md`](./evals/router-golden-2026-12-07.md).

### Grounding and citations

- `src/lib/agent/grounding.ts` checks numeric grounding and citation IDs.
- `buildNumericCitations()` maps narrative numbers to matching evidence
  records.
- `MarkdownText` renders a small database badge next to cited numbers; clicking
  it opens the evidence drawer at the matching record.
- Reports store `grounding` and add a limitation when a number is ungrounded.

### LLM provider

- `src/lib/agent/openrouter.ts` is a provider adapter, not an OpenRouter-only
  client.
- `LLM_PROVIDER=local`, `LLM_API_STYLE=ollama`, `LLM_BASE_URL`, and
  `LLM_MODEL` route generation to Ollama.
- Native Ollama chat uses `stream=false`, `think=false`, JSON format for
  structured calls, `num_ctx`, and a 300-second timeout.
- OpenRouter remains available as a provider or explicit fallback.
- Vision uses the same provider selection through `VISION_*` overrides.
- Translation uses the configured provider instead of a hard-coded model.

### Local model runtime

- Ollama runs inside the production Podman pod as `telaah-ollama`.
- The pod uses `--share net,uts` (not IPC), and the Ollama container uses
  `--ipc=host`. Host IPC is required on this machine: with a private IPC
  namespace, ROCm 7.2 aborts in `common_fit_a` with
  `Memory critical error ... Memory in use` even when `/dev/shm` is 16 GB.
- `/dev/kfd` and `/dev/dri` are passed through; ROCm detects the AMD Radeon
  RX 7600 as `gfx1102`.
- `qwen3.5:9b-q4_K_M` loads 100% on the GPU at a 16k context (about 6.0 GB of
  8 GB VRAM).
- Models are mounted from `$HOME/.ollama`; `OLLAMA_NUM_PARALLEL=1` and
  `OLLAMA_MAX_LOADED_MODELS=1` keep memory bounded.
- Health checks `/api/tags` and verifies the configured model exists.

### Embeddings and semantic cache

- Embeddings are configurable through `EMBEDDING_*`.
- Qdrant collection names include `EMBEDDING_VERSION`, so a model change cannot
  mix vector sizes.
- The collection dimension is checked at startup; a mismatch fails closed.
- `SEMANTIC_CACHE_THRESHOLD` is 0.82, calibrated on 52 same-symbol
  positive/negative pairs. See
  [`evals/cache-precision-2026-12-07.md`](./evals/cache-precision-2026-12-07.md).

### Server-owned chat history

- Chat sessions are JSON files under `data/chat/<owner-hash>/`.
- The server stores the index, messages, report snapshot, pin state, and image
  URLs.
- Images are content-addressed files under `data/chat-images/<owner-hash>/`
  and served through an owner-checked route.
- localStorage keeps a bounded display cache; it is no longer the source of
  truth for chat sessions.
- Mutations publish owner-scoped events to Redis
  (`telaah:chat:events:<owner>`); `/api/chat/events` streams them over SSE, so
  delete/pin/clear/new-session updates propagate without a reload.

### Period contract

- Provider financials are marked `quarter`, `annual`, or `unknown`.
- The `historical_financials` fallback is marked `unknown` and no longer
  computes QoQ/YoY as if it were quarterly.
- The coordinator adds an explicit limitation, and the financial chart labels
  unknown periods by date instead of inventing a quarter label.

### Operations

- `/ops` shows LLM calls, prompt/completion tokens, p50/p95 latency, estimated
  cost, usage by model/operation, recent calls, and login audit events.
- Usage is recorded from the provider adapter and vision calls into Redis
  (30-day retention, 500-event cap) with an in-memory fallback.
- `GET /api/ops/llm-usage` is owner-scoped. Cost is zero for local Ollama;
  optional `LLM_INPUT_PRICE_PER_M`/`LLM_OUTPUT_PRICE_PER_M` price hosted models.
- `/api/health/live` is liveness. `/api/health/ready` checks the LLM and reports
  Redis/Qdrant/scraper as degraded dependencies; it returns 503 when the LLM is
  not usable.
- `deploy/backup.sh` archives `.env` and `data/` (Qdrant optional) and keeps 14
  daily archives. `deploy/podman/enable-autostart.sh` installs the user systemd
  units for pod start and the backup timer.

### Input and transport hardening

- Zod schemas, 4000-character prompt limit, four images, 12 MB request body.
- CSP and HSTS headers.
- Rate limits are owner-scoped when a session exists.
- Health separates optional dependencies from liveness.

## 3. Remaining gaps

Roles, session revocation, prompt-injection proofing, trusted-proxy rate
limiting, React 19, dev dependency upgrades, and page decomposition remain
open. See [`RESIDUAL.md`](./RESIDUAL.md).
