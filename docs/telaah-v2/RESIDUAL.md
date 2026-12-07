# Telaah v.2 — Residual Risks

**Branch:** `main` (merged via PR #32)  
**Status:** deployed to production as v0.2.0; residual risks remain

Tidak semua temuan audit bisa ditutup dalam satu perubahan tanpa mengganti arsitektur produk. Daftar ini adalah sisa risiko yang harus diselesaikan sebelum production serius.

---

## Masih terbuka

### 1. Roles, tenant policy, and session revocation

Google OAuth2/OIDC login sudah aktif di production dengan allowlist owner dan owner ID dari Google `sub`. Report store, cache exact/semantic, dan `/api/qa` memakai owner dari session. Yang belum ada: role admin/viewer, invitation flow multi-tenant, dan pencabutan session sebelum TTL 7 hari.

**Risiko:** akun yang dihapus dari `AUTH_ALLOWED_EMAILS` masih memegang cookie valid sampai TTL habis; tidak ada audit trail login.

**Next:** role/tenant policy, session version/revocation, dan log login gagal/berhasil.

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
local and hosted models on the same cases.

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

Guard regex diperluas, report/vision/web data dibungkus sebagai untrusted, dan QA memakai JSON context. Tetapi tidak ada jaminan model tidak bisa dipengaruhi instruksi dalam data.

**Next:** output policy enforcement, allowlist tools, structured decoding, dan red-team suite.

### 6. Report cache still uses localStorage

Chat sessions, messages, reports inside sessions, and images are now
server-owned. The report canvas still writes a full report to localStorage as
an offline display cache (`telaah360_cache_rep_*`), so XSS on the origin could
read the cached report until it is evicted.

**Next:** add `GET /api/reports/<id>` and make the canvas fetch the server copy;
keep localStorage to summaries only.

### 7. Rate limit masih mempercayai proxy header

Rate limit sekarang memakai owner jika cookie tersedia, tetapi `clientIp` masih mempercayai `cf-connecting-ip`/`x-forwarded-for` untuk request tanpa owner. Header ini bisa dipalsukan jika aplikasi tidak hanya dijangkau lewat Cloudflare.

**Next:** verifikasi trusted proxy dan batasi port aplikasi ke tunnel/localhost.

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

- Podman belum auto-start.
- Backup/restore belum otomatis.
- Scraper/Stockbit session manual.
- Tidak ada dashboard token/cost/latency.

**Next:** systemd/quadlet, backup job, OpenRouter health/metrics, scheduled index refresh.

### 12. Annual/quarterly fallback

V.2 menandai `periodType` dan tidak menebak unit growth. Tetapi fallback `historical_financials` masih bisa berasal dari data annual; UI menandainya “periode tidak diketahui”, bukan menjamin 3M.

**Next:** kontrak period type dari provider; tolak data yang tidak punya metadata.

### 13. Local LLM, hosted market data

Synthesis, vision, and translation can now run on a local Ollama model. Market
data, web fetch, and embeddings still depend on external services, so the app
is not fully offline.

**Next:** decide whether offline market data is a product requirement; if yes,
add a local data snapshot and a local embedding model.

---

## Status deployment

- PR #32 sudah merged; production `webos` menjalankan **v0.2.0**.
- PR #33 (Google OAuth2 login) merged dan deployed 2026-12-07 pada commit `7ce8c1e`.
- PR #34 (P1 citations, Ollama, server chat history) merged dan deployed 2026-12-07 pada commit `bbbe810`.
- `OWNER_SECRET` dan enam auth env (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `AUTH_ALLOWED_EMAILS`, `AUTH_SESSION_SECRET`, `APP_URL`) sudah diset di `.env` production dengan backup.
- `LLM_PROVIDER=local`, `LLM_BASE_URL=http://127.0.0.1:11434`, `LLM_MODEL=qwen3.5:9b-q4_K_M`, `LLM_CONTEXT_LENGTH=16384`.
- Ollama berjalan di pod dengan `ollama/ollama:rocm`, `/dev/kfd`, `/dev/dri`, dan `--ipc=host`; model **100% GPU** di RX 7600, 6.0 GB VRAM.
- Embedding production memakai `qwen3-embedding-8b` 4096 dimensi; koleksi Qdrant baru berisi 1 point setelah analyze BBCA.
- `npm audit --omit=dev` = 0.
- Smoke auth: `/` → `/login`; `/api/analyze` tanpa cookie → 401; `/api/auth/login` → Google dengan PKCE; callback state invalid → `/login?error=state`; session sintetis → `/api/auth/me` benar.
- Smoke P1: analyze BBCA full → 200, `reportId`, `synthesisFailed=false`, grounding 1 (85 s); QA → 200 (3,2 s); cross-symbol guard → 200; semantic cache paraphrase → hit dengan score 0.894 (0,9 s); cross-owner QA → 409.
- Smoke chat: upload gambar → 200; PUT/GET list/GET session → 200; GET gambar → 200 `image/png`; PATCH pin → 200; DELETE → 200; GET setelah delete → 404.
- Health: app/Redis/Qdrant/scraper/LLM ok; Stockbit degraded (known token issue).
- Eval: cache 52 pairs (precision/recall 1.0 di 0.82); LLM golden set 30/30, p50 1,5 s, p95 4,2 s.
- Sisa verifikasi: login browser nyata dengan akun allowlist, lalu logout.

Aturan untuk perubahan berikutnya tetap: jangan deploy jika audit production tidak nol, dan uji analyze → QA → cross-symbol → chat history → restart sebelum menganggap rilis aman.
