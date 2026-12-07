# Telaah v.2 — Residual Risks

**Branch:** `main` (merged via PR #32)  
**Status:** deployed to production as v0.2.0; residual risks remain

Tidak semua temuan audit bisa ditutup dalam satu perubahan tanpa mengganti arsitektur produk. Daftar ini adalah sisa risiko yang harus diselesaikan sebelum production serius.

---

## Masih terbuka

### 1. Roles and multi-tenant policy

Google OAuth2/OIDC login is active with an allowlist, owner ID from Google
`sub`, session version revocation, and a login audit trail in `/ops`. What is
still missing is role-based access (admin/viewer), an invitation flow, and
per-tenant policy for a future multi-user product.

**Next:** add roles only when multi-user becomes a product requirement.

### 2. Full LLM evaluation harness

`eval:v2` remains the deterministic CI check. `eval:llm` runs a 30-question
golden set against the configured provider. On 2026-12-07 with
`qwen3.5:9b-q4_K_M` on the RX 7600: 30/30 pass, 100% keyword, 100% refusal,
100% numeric grounding, p50 1.5 s, p95 4.2 s. Report:
[`evals/llm-golden-2026-12-07.md`](./evals/llm-golden-2026-12-07.md).

`eval:router` adds a 42-case intent-routing harness: 38/42 rules-only and 42/42
with the local LLM fallback, p95 2.1 s. Report:
[`evals/router-golden-2026-12-07.md`](./evals/router-golden-2026-12-07.md).

**Next:** expand the golden sets, add a retrieval-specific fixture, and compare
local and hosted models on the same cases. `eval:security` adds 32
injection/scope/allowed cases (32/32) in
[`evals/security-red-team-2026-12-07.md`](./evals/security-red-team-2026-12-07.md).

### 3. Per-number citation UI

Implemented. `buildNumericCitations()` maps numbers in the direct answer and
executive summary to evidence records, and `MarkdownText` renders a clickable
badge that opens the evidence drawer. Numbers that do not match any evidence
record remain uncited.

**Next:** extend the same rendering to QA answers and claim reasoning.

### 4. Semantic cache precision

Measured with `eval:cache` on 2026-12-07 using `qwen3-embedding-8b` (4096
dimensions): old threshold 0.88 had precision 1.0 and recall 0.4; threshold
0.82 had precision 1.0 and recall 1.0 on 20 paraphrases and 28 same-symbol
negatives. Production now uses 0.82.

**Caveat:** the positive minimum was 0.823 and the strongest negative was
0.808. Re-run the harness after changing the embedding model, instruction
prefix, or prompt template. Report:
[`evals/cache-precision-2026-12-07.md`](./evals/cache-precision-2026-12-07.md).

### 5. Prompt injection is not fully solvable

Guard regex was expanded, report/vision/web data is wrapped as untrusted, QA
uses JSON context, and `eval:security` covers 32 injection/scope/allowed cases
(32/32). There is still no guarantee that instructions embedded in data cannot
influence a model.

**Next:** output policy enforcement, tool allowlists, structured decoding for
more paths, and regular red-team runs.

### 6. Report canvas cache

Resolved. Full reports are stored server-side and fetched through the
owner-scoped `GET /api/reports/<id>`; localStorage keeps history summaries
only. Legacy full-report keys are deleted on first read.

### 7. Rate limit still trusts proxy headers

`TRUST_PROXY_HEADERS` is now explicit and defaults to true for the
Cloudflare-tunnel deployment. The app port is bound to `127.0.0.1`; if that
binding changes or a direct listener is added, set
`TRUST_PROXY_HEADERS=false`. Header spoofing is only possible if an attacker
can reach the app directly.

**Next:** add a signed proxy header if the deployment topology changes.

### 8. React 18 on Next 16

Next 16 still supports React 18, but the upgrade warns that React 18 support will be removed in Next 17. V.2 did not upgrade React to 19 to avoid expanding the blast radius.

**Next:** migrate to React 19 with a separate test pass.

### 9. Dev dependency advisories

Production audit bersih. `npm audit` penuh masih melaporkan advisory di ESLint/Vitest versi lama. Ini tidak masuk runtime production, tetapi tetap technical debt.

**Next:** upgrade ESLint ke 9/10 + flat config dan Vitest ke versi aman; jangan campur dengan perubahan runtime.

### 10. Code size and type looseness

`src/app/page.tsx` masih ~1.586 baris; `coordinator.ts` ~687; masih ada `any` dan `catch` kosong.

**Next:** pecah page menjadi hooks/components; domain types; error handling eksplisit.

### 11. Ops durability

- Podman auto-start is installed through a user systemd unit
  (`deploy/podman/enable-autostart.sh`); `telaah-pod.service` is enabled.
- Daily backup is enabled through `telaah-backup.timer` (03:30, 14-day
  retention). A manual run produced a 2.7 MB archive with `.env`,
  `data/chat`, and no `qdrant_storage`; a file-level restore drill extracted
  the archive successfully.
- `/ops` provides LLM token/latency/cost and login audit visibility.
- Stockbit session relogin is still manual; Qdrant backup is opt-in via
  `INCLUDE_QDRANT=1`.

**Next:** perform a full pod restore drill on a non-production host and decide
whether Qdrant belongs in every backup.

### 12. Annual/quarterly fallback

Resolved for the known fallback path. `historical_financials` is marked
`unknown`, QoQ/YoY are not computed from it, and the coordinator/UI expose the
limitation. A future provider should still supply `periodType` directly.

**Next:** extend the provider contract when a compliant data source is
available.

### 13. Local LLM, hosted market data

Synthesis, vision, and translation can now run on a local Ollama model. Market
data, web fetch, and embeddings still depend on external services, so the app
is not fully offline.

**Next:** decide whether offline market data is a product requirement; if yes,
add a local data snapshot and a local embedding model.

---

## Status deployment

- Production `webos` berjalan pada **`c72e031`** (P1/P2 hardening + chat SSE,
  logo CSP, dan Stockbit session).
- PR #33 (Google OAuth2 login) deployed `7ce8c1e`; PR #34 (P1 citations, Ollama,
  server chat history) deployed `bbbe810`; PR #35/#36 (general router + answer
  style) deployed `945e8b5`; PR #37 (P1/P2 hardening) deployed `3328479`;
  PR #38/#39 (backup root/exclude) deployed `eceff76`; PR #40 (docs) deployed
  `40cae83`; PR #41 (chat delete/SSE, logos, Stockbit) deployed `c72e031`.
- `OWNER_SECRET`, enam auth env, `AUTH_SESSION_VERSION=1`, and
  `TRUST_PROXY_HEADERS=true` are set in `.env` production with backups.
- `LLM_PROVIDER=local`, `LLM_BASE_URL=http://127.0.0.1:11434`,
  `LLM_MODEL=qwen3.5:9b-q4_K_M`, `LLM_CONTEXT_LENGTH=16384`.
- Ollama berjalan di pod dengan `ollama/ollama:rocm`, `/dev/kfd`, `/dev/dri`,
  dan `--ipc=host`; model **100% GPU** di RX 7600, 6.0 GB VRAM.
- Embedding production memakai `qwen3-embedding-8b` 4096 dimensi; koleksi
  Qdrant baru berisi 1 point setelah analyze BBCA.
- `npm audit --omit=dev` = 0.
- Smoke auth: `/` → `/login`; `/api/analyze` tanpa cookie → 401;
  `/api/auth/login` → Google dengan PKCE; callback state invalid →
  `/login?error=state`; synthetic session → `/api/auth/me` benar.
- Smoke P1: analyze BBCA full → 200, `reportId`, `synthesisFailed=false`,
  grounding 1 (85 s); QA → 200 (3,2 s); cross-symbol guard → 200; semantic
  cache paraphrase → hit score 0.894 (0,9 s); cross-owner QA → 409.
- Smoke P2: `/api/health/live` 200; `/api/health/ready` 200 (app/LLM/Redis/
  Qdrant/scraper ok); general answer 200 (9,4 s, no LaTeX); `/ops` 200;
  telemetry records `general_answer` and `qa`; analyze cache hit 1,5 s;
  `GET /api/reports/<id>` 200; QA with `reportId` 200 (2,4 s).
- Smoke chat: upload gambar → 200; PUT/GET list/GET session → 200; GET gambar →
  200 `image/png`; PATCH pin → 200; DELETE → 200; GET setelah delete → 404.
- Realtime chat: mutasi mem-publish event owner-scoped ke Redis
  (`telaah:chat:events:<owner>`) dan `/api/chat/events` mengalirkannya lewat
  SSE. Diuji di localhost dan HTTPS Cloudflare: `session_deleted` diterima
  tanpa reload.
- Logo emiten: CSP mengizinkan `assets.stockbit.com` dan `www.google.com`;
  logo BBCA mengembalikan HTTP 200. Setelah hard refresh, logo tampil.
- Ops: `telaah-pod.service` + `telaah-backup.timer` enabled; backup 2,7 MB
  without Qdrant; file-level restore drill passed.
- Health: app/Redis/Qdrant/scraper/LLM ok; Stockbit **ok** (refresh token
  tersisa 6 hari, valid sampai 2026-12-14).
- Eval: cache 52 pairs (precision/recall 1.0 at 0.82); LLM golden set 30/30;
  router 42/42; security red-team 32/32.
- Sisa verifikasi: login browser nyata dengan akun allowlist, lalu logout.

Aturan untuk perubahan berikutnya tetap: jangan deploy jika audit production tidak nol, dan uji analyze → QA → cross-symbol → chat history → restart sebelum menganggap rilis aman.
