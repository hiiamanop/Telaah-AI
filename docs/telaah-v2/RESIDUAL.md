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

`eval:v2` hanya deterministic checks: ticker, schema, grounding, SSRF. Belum ada 30–50 pertanyaan golden set untuk retrieval, faithfulness, numeric accuracy, refusal, latency, dan cost.

**Next:** golden set + rubric + live eval report; jangan jadikan CI gate sampai stabil.

### 3. Per-number citation UI

`report.grounding` dan evidence ID sudah ada di server, tetapi report canvas belum menampilkan sitasi per angka/klaim. Yang terlihat masih label sumber per modul.

**Next:** render `grounding` + `evidenceRecords` per claim/number.

### 4. Semantic cache precision

Cache sudah owner-scoped dan versioned, tetapi threshold 0.88 belum diukur precision/recall-nya. Prompt mirip masih bisa mengambil report yang tidak tepat.

**Next:** evaluasi cache dengan pasangan prompt positif/negatif; pertimbangkan exact/semantic split.

### 5. Prompt injection is not fully solvable

Guard regex diperluas, report/vision/web data dibungkus sebagai untrusted, dan QA memakai JSON context. Tetapi tidak ada jaminan model tidak bisa dipengaruhi instruksi dalam data.

**Next:** output policy enforcement, allowlist tools, structured decoding, dan red-team suite.

### 6. Local storage still owns chat history

Chat, report objects, dan data URL gambar masih disimpan di `localStorage`. Ini berarti:
- tidak ada sinkronisasi lintas perangkat;
- tidak ada retensi/eraser server;
- quota browser bisa penuh;
- XSS pada origin bisa membaca history.

**Next:** server-owned session/history + object storage; localStorage hanya cache tampilan.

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

### 13. No full offline mode

Synthesis masih OpenRouter hosted. Tidak ada model lokal di v.2.

**Next:** tentukan apakah target produk memang hosted; jika offline, tambahkan model lokal dan evaluasi kualitas.

---

## Status deployment

- PR #32 sudah merged; production `webos` menjalankan **v0.2.0**.
- PR #33 (Google OAuth2 login) merged dan deployed 2026-12-07 pada commit `7ce8c1e`.
- `OWNER_SECRET` dan enam auth env (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `AUTH_ALLOWED_EMAILS`, `AUTH_SESSION_SECRET`, `APP_URL`) sudah diset di `.env` production dengan backup.
- `npm audit --omit=dev` = 0.
- Smoke auth: `/` → `/login`; `/api/analyze` tanpa cookie → 401; `/api/auth/login` → Google dengan PKCE; callback state invalid → `/login?error=state`; session sintetis → analyze BBCA 200 + `reportId`, QA 200, cross-symbol guard 200, `/api/auth/me` benar.
- Smoke production: analyze BBCA → 200 + `reportId`; QA dengan `reportId` → 200; cross-symbol guard → 200 dengan pesan.
- Health: app/Redis/Qdrant/scraper/OpenRouter ok; Stockbit degraded (known token issue).
- Sisa verifikasi: login browser nyata dengan akun allowlist, lalu logout.

Aturan untuk perubahan berikutnya tetap: jangan deploy jika audit production tidak nol, dan uji analyze → QA → cross-symbol → restart sebelum menganggap rilis aman.
