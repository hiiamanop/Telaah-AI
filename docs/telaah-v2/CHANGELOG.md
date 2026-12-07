# Telaah v.2 — Audit Remediation Changelog

**Branch:** `feat/telaah-v2`  
**Base:** `38a012e` (Telaah v.1)  
**Status:** v.2 deployed to production as v0.2.0; Google OAuth2 login deployed 2026-12-07 as commit `7ce8c1e`.

Dokumen ini memetakan temuan audit Telaah v.1 ke perubahan di v.2.

---

## Ringkasan

| Area | v.1 | v.2 |
|---|---|---|
| Next.js | 14.2.24 (critical/high advisories) | 16.5.1 |
| Production dependency audit | 1 critical, 2 high | **0** |
| SSRF web fetch | URL bebas | allowlist + private IP block + redirect validation + timeout |
| Report trust | client-supplied report | server-side report store + owner cookie + reportId |
| Ticker | regex/LLM, lowercase inconsistent | registry 962 emiten + lowercase + cross-symbol QA guard |
| Cache | global, no version/model | owner + dataVersion + model + v2 key |
| Trading plan | fallback Rp 1.000 | `null`/unavailable if price missing |
| Growth units | heuristic `<=2` | 5 quarters + explicit period type; no guess |
| OpenRouter | no timeout | 45s timeout, one transient retry, usage log |
| API validation | manual | Zod schemas + body/image limits |
| Pipeline | text/image duplicates | one shared pipeline |
| Grounding | none | numeric/citation verifier + report grounding |
| Prompt injection | regex only | broader guard + untrusted data wrappers |
| Headers | basic | CSP + HSTS added |
| Health | optional deps = 503 | degraded, not false outage |
| CI | test/lint/build | audit, scraper tests, eval:v2 |

---

## Per finding

### C-01 — Dependency advisories

**Fixed:** `next@16.5.1`, `postcss@8.5.23`, `zod@4.6.7`.  
**Evidence:** `npm audit --omit=dev` → 0 vulnerabilities.  
**Residual:** dev-only advisories remain in ESLint/Vitest major versions; see `RESIDUAL.md`.

### C-02 — SSRF

**Fixed:** `src/lib/security/safe-fetch.ts`; `web-fetcher.ts` uses it. Blocks private/loopback/link-local/metadata hosts, validates DNS and redirects, caps bytes, 8s timeout.  
**Tests:** `src/lib/security/__tests__/safe-fetch.test.ts`.

### H-01 — Grounding verifier

**Fixed:** `src/lib/agent/grounding.ts`; `synthesizeIntelligenceReport` verifies numbers and citations, attaches `report.grounding`, and adds limitations for ungrounded numbers/unknown IDs.  
**Residual:** verifier is heuristic; UI does not yet render per-number citations.

### H-02 — Client report trust

**Fixed:** `/api/analyze` stores report in `report-store` under an owner cookie; `/api/qa` requires `reportId`, fetches server-side report, and rejects unknown/expired reports.  
**Residual:** owner cookie is not a login system; Cloudflare Access remains the outer perimeter.

### H-03 — Prompt injection

**Fixed:** broader injection patterns; report/vision/web content wrapped as untrusted data; QA uses JSON context.  
**Residual:** prompt injection is not fully solvable with regex; output validator remains best-effort.

### H-04 — Ticker detection

**Fixed:** `ticker-registry.ts` uses 962 IDX symbols; lowercase known tickers accepted; unknown four-letter words rejected; `/api/qa` rejects questions mentioning a different known ticker.  
**Tests:** chat-router + eval:v2.

### H-05 — Cache

**Fixed:** exact key includes `v2`, owner, dataVersion, model; semantic cache filters owner; `REPORT_DATA_VERSION` bumped to 10.  
**Residual:** semantic threshold 0.88 still not precision-evaluated.

### H-06 — Fabricated price

**Fixed:** `calculateTradingPlan` returns `null` if `lastPrice` invalid; coordinator skips trading plan and adds limitation; insider value fallback removed.  
**Tests:** trading plan test updated.

### H-07 — Unit/period

**Fixed:** fetch 5 quarters for YoY; remove `normalizeGrowthRatio` heuristic; add `periodType` (`quarter`/`annual`/`unknown`); fallback historical data marked `unknown`; UI labels period unknown.  
**Residual:** annual fallback still may be partial and is labeled.

### H-08 — OpenRouter timeout

**Fixed:** 45s `AbortSignal.timeout`, one retry for 429/5xx, usage log.  
**Residual:** no hard cost budget/dashboard.

### H-09 — API validation

**Fixed:** Zod schemas for analyze/QA/compare; body size guard; image count/size limits; friendly 400/413.  
**Tests:** schema and route tests.

### H-10 — Duplicate pipeline

**Fixed:** image path uses vision extraction then the same `runAnalysis` pipeline; legacy duplicate route removed.

### H-11 — Evaluation/observability

**Fixed:** `npm run eval:v2` deterministic checks; LLM usage/trace log.  
**Residual:** no full 30–50 question LLM golden set or dashboards.

### H-12 — Auth/tenant isolation

**Fixed:** signed owner cookie, owner-scoped report store/cache, reportId required for QA.  
**Residual:** no login, multi-tenant roles, or per-owner rate limit.

### M-01 — Provenance labels

**Fixed:** evidence source endpoints now use provider id (`open-market:...`) instead of hardcoded `/v2/...`.

### M-02 — Cache versions

**Fixed:** exact key includes dataVersion/model; `REPORT_DATA_VERSION=10`.

### M-03 — CSP/HSTS

**Fixed:** CSP + HSTS in `next.config.mjs` (dev allows eval).

### M-04 — Health

**Fixed:** Redis/Qdrant degraded, not false 503; OpenRouter key check added.

### M-07 — CI

**Fixed:** `npm audit --omit=dev`, scraper tests, `eval:v2`.

### M-10 — Company name fallback

**Fixed:** uses `getCompanyName()` or symbol instead of `PT XXXX Tbk`.

---

## P1 hardening (2026-12-07)

### Authentication shipped

Google OAuth2/OIDC single-owner login is deployed. `proxy.ts` protects pages and
APIs; report store, caches, QA, and chat history use the session owner.

### Per-number citations

Report answers now map numbers to evidence records and render a clickable badge
that opens the matching evidence. Implemented in `grounding.ts`,
`MarkdownText.tsx`, and `ReportHeader.tsx`.

### General chat router

`router.ts` classifies company, comparison, sector, stock-idea, education,
market, portfolio, general-finance, smalltalk, injection, and out-of-scope
inputs. Rules handle high-confidence cases; the local LLM handles ambiguous
ones. `general-answer.ts` adds flexible persona answers with scope and
injection guards. `eval:router`: 42/42 with the LLM fallback.

### Local model

Generation, vision, and translation use a configurable provider. Production
uses Ollama `qwen3.5:9b-q4_K_M` inside the Podman pod, with the ROCm image and
AMD GPU devices. OpenRouter remains an optional provider/fallback.

### Cache calibration

Embeddings are configurable (`qwen3-embedding-8b`, 4096 dimensions) and the
Qdrant collection name includes `EMBEDDING_VERSION`. The semantic threshold is
0.82 after a 52-pair precision/recall run; see
`evals/cache-precision-2026-12-07.md`.

### Server-owned chat history

Chat sessions, messages, report snapshots, pin state, and images are stored
under `data/chat` and `data/chat-images`, scoped by owner. localStorage is a
bounded display cache. Delete, pin, clear, and save events are published to an
owner-scoped Redis channel and streamed through `/api/chat/events` (SSE), so the
sidebar updates without a reload.

### Evaluations

New scripts:

- `npm run eval:cache`: semantic-cache threshold sweep.
- `npm run eval:llm`: 30-question golden set with keyword, refusal, grounding,
  latency, and token metrics.
- `npm run eval:router`: 42-case intent routing harness.
- `npm run eval:security`: 32-case injection/scope/allowed red-team harness.
- `npm run e2e:smoke`: API E2E against a running build.

---

## P2 hardening (2026-12-07)

### Session revocation and audit

- `AUTH_SESSION_VERSION` is embedded in the session token; bump + restart to
  revoke every cookie.
- Login success/failure events are written to `data/auth/events.jsonl` and
  exposed in `/ops`.
- `AUTH_EVENTS_FILE` can override the log path.

### Server-first report canvas

- `GET /api/reports/<id>` returns the owner-scoped report.
- localStorage stores history summaries only; the full report cache was
  removed and legacy keys are deleted on read.
- Report store TTL is now 7 days.

### Health liveness/readiness

- `/api/health/live`: process liveness.
- `/api/health/ready`: LLM readiness, with Redis/Qdrant/scraper reported as
  degraded dependencies and 503 when the LLM is unusable.

### LLM telemetry

- Provider adapter and vision calls record model, operation, tokens, latency,
  and estimated cost.
- `/ops` shows totals, P95 latency, by-model/by-operation tables, recent calls,
  and login audit.
- `GET /api/ops/llm-usage` is owner-scoped.

### Period contract

- `historical_financials` is marked `unknown`; QoQ/YoY are not computed from it.
- The coordinator adds a limitation and the chart no longer invents a quarter
  label.

### Security and E2E

- `eval:security`: 32/32 injection/scope/allowed cases.
- `e2e:smoke`: 14 checks covering auth, chat, report lookup, health, and ops.
- CI now starts the production build and runs the E2E smoke.

### Ops scripts

- `deploy/backup.sh` + systemd timer: daily `.env`/`data` backup, 14-day
  retention, Qdrant optional.
- `deploy/podman/enable-autostart.sh` + user systemd unit: pod starts after
  reboot with linger enabled.

## Verification

- `npx tsc --noEmit`: clean
- `npm test`: 241 passed / 59 files
- `npm run eval:v2`: 10/10
- `npm run eval:cache`: threshold 0.82, precision 1.0 / recall 1.0
- `npm run eval:llm`: 30/30 on local Ollama, p50 1.5 s / p95 4.2 s
- `npm run lint`: 0 errors (3 existing warnings)
- `npm run build`: passes on Next 16.5.1
- `npm audit --omit=dev`: 0 vulnerabilities
- SSRF, ticker, grounding, report-store, chat-store, QA prompt, and LLM routing tests added
