# Audit Telaah v.1 terhadap Best Practices

> **V.2 status:** sebagian besar temuan di dokumen ini sudah diremediasi di branch `feat/telaah-v2`. Lihat [`../telaah-v2/CHANGELOG.md`](../telaah-v2/CHANGELOG.md) dan [`../telaah-v2/RESIDUAL.md`](../telaah-v2/RESIDUAL.md) untuk sisa risiko. Dokumen ini dipertahankan sebagai snapshot audit v.1.

**Checkpoint:** `38a012e`  
**Audit date:** 2026-12-07  
**Metode:** static review kode, konfigurasi, test output, dan `npm audit --omit=dev`  
**Scope:** aplikasi Next.js, API, agent pipeline, market provider, quant, cache, security, testing, deployment

Dokumen ini menilai **Telaah v.1** apa adanya. Tujuannya bukan menambah fitur, tetapi menunjukkan bagian mana yang belum sesuai dengan praktik baik untuk sistem AI yang menangani data finansial.

---

## 1. Ringkasan eksekutif

Telaah v.1 lebih kuat daripada chatbot biasa karena punya provider abstraction, capability gating, modul quant deterministik, dan status unavailable yang jujur. Tetapi sebagai sistem AI untuk keputusan bernilai tinggi, masih ada gap besar di lima area:

1. **Keamanan dependency dan input** — ada advisory kritis/high di dependency, SSRF pada web fetch, dan tidak ada validasi schema di API.
2. **Grounding dan verifikasi output** — model bisa menulis angka yang tidak ada di evidence; tidak ada verifier.
3. **Integritas data** — ada fallback yang mengarang harga Rp 1.000 dan heuristic unit/period yang bisa salah skala.
4. **Konteks dan isolasi** — report/history datang dari client, cache global, dan tidak ada server session.
5. **Pengukuran dan observability** — belum ada evaluation harness, tracing, cost, atau latency metrics.

### Skor praktik baik

| Area | Status | Catatan |
|---|---|---|
| Security dependency | **Merah** | 1 critical, 2 high dari `npm audit` |
| API input validation | **Merah** | Zod tersedia tetapi tidak dipakai |
| SSRF / external fetch | **Merah** | URL dari gambar bisa mengarah ke internal service |
| AI grounding | **Merah** | Tidak ada numeric/citation verifier |
| Prompt injection | **Merah** | Regex guard dangkal; report/web content tidak diisolasi |
| Data integrity | **Kuning-merah** | Fallback harga dan heuristic unit/period |
| Context isolation | **Kuning-merah** | Client-owned report/history; cache global |
| Evaluation | **Merah** | Tidak ada golden set di commit ini |
| Observability | **Merah** | Tidak ada trace, token, cost, latency metrics |
| Code quality | **Kuning** | File besar, banyak `any`, duplicate pipeline |
| Ops | **Kuning** | Health semantics dan auto-start belum matang |

---

## 2. Temuan kritis

### C-01 — Dependency dengan advisory kritis/high

**Severity:** Critical / High  
**Evidence:** `npm audit --omit=dev` pada commit ini:

```text
critical: 1
high: 2
total: 3

next     <=16.3.0-preview.10   critical
postcss  <=8.5.22              high
zod      <4.6.6                high
```

`package.json` memakai:

```json
"next": "^14.2.24",
"postcss": "^8.5.2",
"zod": "^3.24.2"
```

`npm audit` mencatat advisory Next.js yang mencakup RCE pada Image Optimization API, SSRF pada WebSocket upgrade, DoS pada Server Components, dan cache poisoning. PostCSS memiliki path traversal / arbitrary file read. Zod memiliki memory exhaustion pada constrained collections.

**Why it matters:** aplikasi ini self-hosted dan mengekspos HTTP. Bahkan jika `next/image` tidak dipakai secara eksplisit, route image optimizer dan RSC tetap menjadi permukaan serangan. Next 14 juga sudah tertinggal beberapa major dari versi perbaikan.

**Risiko:** RCE/DoS, kebocoran file, cache poisoning, ketidakstabilan production. Untuk domain finansial, downtime dan kebocoran data bukan sekadar bug kosmetik.

**Rekomendasi:**

1. Upgrade Next ke versi yang tidak terkena advisory (audit menyarankan `16.5.1+`), lalu jalankan seluruh test/build.
2. Upgrade PostCSS dan Zod.
3. Tambahkan `npm audit --omit=dev` sebagai CI gate, minimal untuk severity high/critical.
4. Pin versi dan review changelog breaking changes sebelum upgrade.
5. Jika upgrade major belum memungkinkan, nonaktifkan image optimizer dan batasi route yang tidak dipakai, tetapi ini bukan pengganti patch.

**Effort:** L

---

### C-02 — SSRF pada web fetch dari gambar

**Severity:** Critical  
**Evidence:** `src/lib/agent/web-fetcher.ts`:

```ts
if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
  return null;
}
const res = await fetch(cleanUrl, { ... });
```

`src/lib/agent/vision.ts` memanggil `fetchArticleFromUrl(detectedUrl)` ketika model vision menemukan URL di gambar. Tidak ada:

- allowlist domain berita;
- blokir IP private/link-local/loopback;
- validasi redirect;
- timeout;
- batas ukuran response.

**Why it matters:** user bisa mengunggah screenshot yang berisi URL seperti `http://127.0.0.1:8001/health`, `http://169.254.169.254/latest/meta-data/`, atau host internal lain. Server akan mengambil URL itu dan memasukkan hasilnya ke prompt. Di lingkungan Podman, ini bisa mencapai scraper, Redis, Qdrant, atau metadata cloud.

**Risiko:** SSRF, kebocoran data internal, konsumsi resource, prompt injection dari konten web yang di-fetch.

**Rekomendasi:**

1. Gunakan allowlist domain berita tepercaya, bukan URL bebas.
2. Resolve DNS dan tolak private, loopback, link-local, multicast, dan metadata IP.
3. Set `redirect: "manual"` atau validasi setiap redirect.
4. Tambahkan `AbortSignal.timeout`.
5. Batasi ukuran response dan content-type.
6. Jangan pernah memasukkan hasil fetch mentah sebagai instruksi; bungkus sebagai data dan validasi output.

**Effort:** M

---

## 3. Temuan high

### H-01 — Tidak ada verifier angka dan sitasi

**Severity:** High  
**Evidence:** `synthesizeIntelligenceReport` meminta JSON, tetapi tidak memverifikasi bahwa angka di `directAnswer`/`executiveSummary` ada di `evidenceSummary`. `claim.evidenceIds` diisi heuristic berdasarkan `claimType` di `src/lib/agent/synthesizer.ts`. Tidak ada `GroundingReport`, tidak ada numeric grounding, tidak ada citation precision.

**Why it matters:** ini adalah gap inti AI engineering. Model bisa menulis “PER 5,17x” atau “laba Rp 13,17 T” tanpa angka itu benar-benar ada di context. Pemetaan evidence berdasarkan modul membuat report terlihat punya bukti padahal model tidak mengutipnya.

**Risiko:** halusinasi angka, klaim palsu, kepercayaan user yang salah.

**Rekomendasi:**

1. Tambahkan verifier deterministik: ekstrak semua angka dari output, cocokkan dengan `evidenceSummary` dan raw evidence.
2. Validasi setiap `usedEvidenceIds` terhadap daftar ID yang benar-benar ada.
3. Simpan `GroundingReport` di report.
4. Jika verifikasi gagal: repair sekali, hapus klaim, atau fallback deterministik.
5. Tampilkan sitasi per angka/klaim di UI.

**Effort:** L

---

### H-02 — `/api/qa` mempercayai report dan history dari client

**Severity:** High  
**Evidence:** `src/app/api/qa/route.ts` menerima `body.report` dan `body.history`. Validasi hanya mengecek `symbol`, `technical`, `financials`, dan `flowLens`. Setelah itu `companyName`, `overview.sector`, `affiliates`, `peerLens`, dan history dimasukkan ke prompt.

Tidak ada signature, server-side report, atau verifikasi bahwa report berasal dari pipeline Telaah.

**Why it matters:** client bisa mengirim report palsu dengan angka atau instruksi berbahaya. Ini bukan sekadar data salah; ini jalur prompt injection dan penyalahgunaan LLM.

**Risiko:** prompt injection, jawaban atas data fiktif, biaya LLM untuk report palsu, kebocoran konteks.

**Rekomendasi:**

1. Simpan report aktif di server (Redis) dengan owner/session ID.
2. Client hanya mengirim `reportId`, bukan objek report penuh.
3. Tanda tangani report jika tetap dikirim dari client.
4. Validasi schema report dengan Zod.
5. Jangan pernah memperlakukan field report sebagai instruksi; bungkus sebagai data.

**Effort:** L

---

### H-03 — Prompt injection guard dangkal, permukaan input luas

**Severity:** High  
**Evidence:** `looksLikePromptInjection` hanya beberapa regex: `ignore previous instructions`, `system prompt`, `jailbreak`, dan sejenisnya. Guard ini tidak memeriksa:

- `report.companyName`/`affiliates`/`peerLens` dari client;
- `visionContext` hasil OCR;
- `webArticleContent` hasil fetch;
- isi berita/segmen/evidence yang masuk ke prompt;
- output model sebelum ditampilkan.

**Why it matters:** OWASP LLM Top 10 menempatkan prompt injection sebagai risiko utama. Regex tidak cukup untuk input adversarial, apalagi jika data berasal dari web dan gambar.

**Risiko:** model mengabaikan aturan, membocorkan prompt, mengubah output, atau menghasilkan instruksi berbahaya.

**Rekomendasi:**

1. Pisahkan instruksi dan data secara eksplisit; jangan gabungkan dalam satu pesan user.
2. Gunakan structured messages atau XML delimiter yang tidak bisa dipalsukan.
3. Validasi output terhadap schema dan aturan domain.
4. Periksa semua field report dan konten web, bukan hanya prompt user.
5. Tambahkan test prompt injection untuk report, gambar, dan web content.

**Effort:** M

---

### H-04 — Ticker detection tidak konsisten dan tidak divalidasi ke registry

**Severity:** High  
**Evidence:** `src/lib/agent/chat-router.ts` hanya mendeteksi:

- ticker bertanda `saham/emiten/kode/$` + 4 huruf;
- empat huruf kapital.

`ptba` huruf kecil tanpa penanda tidak terdeteksi. `/api/qa` tidak menjalankan classifier atau deteksi ticker. `classifier.ts` memakai LLM, dan validasi akhir hanya `/^[A-Z]{4}$/`. Tidak ada pengecekan ke `src/data/idx-companies.json`.

**Why it matters:** `PTBA` dan `ptba` bisa masuk jalur berbeda. Saat report BBCA aktif, `ptba` huruf kecil bisa dianggap follow-up BBCA dan dijawab dengan konteks yang salah. Simbol hallucination `ZZZZ` juga lolos validasi sampai provider gagal.

**Risiko:** jawaban untuk emiten yang salah, data salah, pengalaman user tidak deterministik.

**Rekomendasi:**

1. Gunakan registry 962 emiten sebagai sumber kebenaran, bukan regex/LLM.
2. Normalisasi lowercase dan nama perusahaan secara deterministic.
3. Jalankan ticker detection di semua entry point, termasuk `/api/qa`, atau tolak ticker baru di QA dan minta analisis ulang.
4. Pisahkan `activeSymbol` dari `mentionedSymbol`.
5. Tambahkan test untuk `PTBA`, `ptba`, `saham ptba`, `Bukit Asam`, dan report aktif emiten lain.

**Effort:** M

---

### H-05 — Cache global, threshold semantik, dan key tidak lengkap

**Severity:** High  
**Evidence:** `exactTerminalKey` di `analysis-service.ts`:

```text
terminal:exact:{tanggal WIB}:{hash(prompt|mode|symbol)}
```

Key tidak memuat `REPORT_DATA_VERSION`, model, prompt version, atau session/user. Semantic cache di Qdrant memakai threshold 0.88, filter `dataVersion`, dan tidak memuat session/user. Exact cache TTL 18 jam; semantic cache fresh 7 hari.

**Why it matters:** prompt yang mirip bisa mengembalikan report yang berbeda konteks. Dua user bisa berbagi cache. Perubahan kode/schema tidak selalu invalidasi exact cache. Tidak ada evaluasi precision semantic cache.

**Risiko:** jawaban salah, kebocoran lintas user, cache poisoning.

**Rekomendasi:**

1. Masukkan `dataVersion`, model, prompt hash, dan owner/session ke key.
2. Gunakan semantic cache hanya untuk prompt yang sangat dekat dan sudah dievaluasi precision-nya.
3. Tambahkan mekanisme invalidasi per versi.
4. Pisahkan cache publik yang tidak mengandung session dari cache sesi.
5. Ukur cache hit precision/recall, bukan hanya hit rate.

**Effort:** M

---

### H-06 — Mengarang harga Rp 1.000 di trading plan

**Severity:** High  
**Evidence:** `src/lib/quant/tradingPlan.ts`:

```ts
const currentPrice = technical.lastPrice || 1000;
```

Fallback ini dipakai untuk pivot, support, resistance, entry, stop loss, target, dan RRR. `sma20`, `sma50`, dan `avgBuyBandar` juga fallback ke `currentPrice`. `src/lib/quant/insider.ts` memakai `lastPrice || 1000` untuk nilai transaksi.

**Why it matters:** ini melanggar prinsip “tidak ada angka yang dikarang”. Jika data harga tidak tersedia, trading plan tetap menampilkan level yang terlihat valid tetapi berasal dari harga fiktif.

**Risiko:** keputusan trading berdasarkan level palsu; kepercayaan produk rusak.

**Rekomendasi:**

1. Jika `lastPrice` atau chart series tidak valid, return `unavailable` untuk trading plan.
2. Jangan memakai angka fallback untuk level harga.
3. Tandai setiap level dengan sumber dan as-of date.
4. Pisahkan `calculateTradingPlan` menjadi fungsi yang bisa gagal secara eksplisit.
5. Tambahkan test: data harga kosong → tidak ada plan.

**Effort:** S–M

---

### H-07 — Heuristic unit/period bisa salah skala dan mencampur annual dengan quarterly

**Severity:** High  
**Evidence:** `src/lib/quant/financials.ts`:

```ts
const pct = Math.abs(val) <= 2 ? val * 100 : val;
```

Ini menebak apakah angka adalah rasio atau persen. Nilai 1,5 bisa menjadi 150%, sedangkan 2,5 bisa tetap 2,5% padahal mungkin 250%. Fallback `companyReportFinancials.historical_financials` dimasukkan ke `latest` dan diberi label periode kuartalan tanpa bukti bahwa data itu 3M.

**Why it matters:** unit dan period adalah sumber kesalahan klasik di data finansial. Heuristic “kalau kecil berarti rasio” tidak cukup. Data annual yang diberi label kuartalan bisa membuat margin/laba terlihat jauh lebih besar.

**Risiko:** analisis fundamental salah, perbandingan YoY/QoQ salah, keputusan salah.

**Rekomendasi:**

1. Buat kontrak unit eksplisit: `value`, `unit` (`ratio`/`percent`), `periodType` (`3M`/`annual`/`cumulative`), `currency`.
2. Jangan menebak skala dari besaran angka.
3. Jika provider tidak memberi metadata periode, tandai `unknown` dan jangan tampilkan sebagai kuartalan.
4. Pisahkan annual fallback dari quarterly series.
5. Tambahkan test untuk 1,5%, 150%, 250%, annual vs 3M.

**Effort:** M

---

### H-08 — OpenRouter tanpa timeout, retry/backoff, dan budget

**Severity:** High  
**Evidence:** `src/lib/agent/openrouter.ts` memanggil `fetch` tanpa `AbortSignal.timeout`. Tidak ada retry/backoff; fallback hanya pindah model. Tidak ada pencatatan token, biaya, atau latency. `maxTokens` 4000. Classifier dan synthesizer adalah dua panggilan LLM per analisis.

**Why it matters:** request bisa menggantung, biaya tidak terkendali, dan kegagalan provider tidak terlihat di health check.

**Risiko:** latency tinggi, timeout platform, biaya tak terduga, request storm.

**Rekomendasi:**

1. Tambahkan timeout per panggilan dan total budget.
2. Retry hanya untuk error transient, dengan backoff dan jitter.
3. Catat model, token input/output, biaya, latency, dan request ID.
4. Health check untuk OpenRouter/model.
5. Pertimbangkan model lokal/fallback yang eksplisit, bukan silent fallback.

**Effort:** M

---

### H-09 — Tidak ada schema validation di API boundary

**Severity:** High  
**Evidence:** Zod ada di `package.json`, tetapi tidak dipakai di route. `/api/analyze` memakai `body.prompt?.trim()`; jika `prompt` bukan string, ini bisa melempar error dan menghasilkan 500, bukan 400. `images` hanya dicek `Array.isArray`; tidak ada batas jumlah/ukuran. `/api/qa` menerima report object besar tanpa schema. `req.json()` error tidak dipetakan ke 400.

**Why it matters:** API boundary adalah trust boundary. Tanpa schema, input malicious atau malformed bisa menyebabkan 500, memory pressure, atau data yang tidak terduga.

**Risiko:** DoS, error 500, bypass validasi, payload besar.

**Rekomendasi:**

1. Definisikan Zod schema untuk semua route: prompt, mode, symbol, images, report, history.
2. Batasi ukuran body, jumlah gambar, ukuran gambar, dan panjang history.
3. Kembalikan 400/413 dengan pesan yang aman.
4. Gunakan `safeParse` dan jangan pernah `as` tanpa validasi.
5. Test malformed JSON, wrong types, oversized arrays.

**Effort:** M

---

### H-10 — Duplikasi pipeline teks dan gambar

**Severity:** High  
**Evidence:** `/api/analyze` memakai `runAnalysis` untuk teks, tetapi pipeline legacy untuk gambar. Pipeline gambar punya urutan cache/classifier/synthesis sendiri. Cache gambar memakai `prompt` mentah, bukan `effectivePrompt` yang sudah berisi `visionContext`. Exact cache dan `hasNewerFundamentalUpdate` tidak diterapkan sama di kedua jalur.

**Why it matters:** dua pipeline yang mirip akan cepat divergen. Bug yang diperbaiki di satu jalur bisa tetap ada di jalur lain. Ini sudah terlihat pada cache dan override.

**Risiko:** hasil tidak konsisten, cache salah, perbaikan tidak merata.

**Rekomendasi:**

1. Ekstrak satu pipeline inti: `classify → cache → evidence → synthesis`.
2. Vision hanya menghasilkan `visionContext` dan `detectedTicker`, lalu masuk ke pipeline yang sama.
3. Test kedua jalur dengan kontrak yang sama.
4. Hapus kode legacy setelah migrasi.

**Effort:** M

---

### H-11 — Tidak ada evaluation harness, tracing, atau observability

**Severity:** High  
**Evidence:** Pada commit ini tidak ada `npm run eval`, golden set, atau metrik retrieval/generation. Logging hanya `console.warn`/`console.error`. Tidak ada request ID, trace, token count, cost, atau latency histogram. CI hanya typecheck/test/lint/build.

**Why it matters:** tanpa evaluation, perubahan prompt/model tidak bisa dibandingkan. Tanpa tracing, kegagalan production tidak bisa didiagnosis.

**Risiko:** regresi tidak terdeteksi, biaya tidak diketahui, failure analysis tidak mungkin.

**Rekomendasi:**

1. Tambahkan golden set kecil (20–50 pertanyaan) dengan rubric.
2. Ukur numeric grounding, citation coverage, refusal, latency, cost.
3. Tambahkan request ID dan structured logs.
4. Simpan trace untuk setiap panggilan LLM/provider.
5. Jadikan eval regression gate untuk perubahan prompt/model.

**Effort:** L

---

### H-12 — Tidak ada auth/tenant isolation di aplikasi

**Severity:** High  
**Evidence:** Tidak ada `src/middleware.ts`, tidak ada pengecekan user di `/api/analyze` atau `/api/qa`. Keamanan mengandalkan Cloudflare Access di luar aplikasi. Report dan history tidak memiliki owner. `/api/qa` menerima report dari siapa pun.

**Why it matters:** single-owner adalah keputusan produk, tetapi “tidak ada auth” tetap bukan best practice untuk aplikasi yang menyimpan riset dan memanggil LLM berbayar. Jika Cloudflare Access salah konfigurasi, endpoint terbuka.

**Risiko:** penyalahgunaan biaya, kebocoran data, cross-user context.

**Rekomendasi:**

1. Tambahkan auth minimal (signed session/owner cookie) dan middleware.
2. Scope report/history/cache ke owner.
3. Rate limit per owner, bukan hanya IP.
4. Tambahkan audit log untuk akses report.
5. Dokumentasikan Cloudflare Access sebagai lapisan tambahan, bukan satu-satunya kontrol.

**Effort:** L

---

## 4. Temuan medium

### M-01 — Source endpoint evidence masih label Sectors legacy

`src/lib/agent/coordinator.ts` menulis `sourceEndpoint: "/v2/financials/quarterly/..."`, `/v2/broker-summary/...`, dan seterusnya, walaupun default provider adalah `OpenMarketProvider` (Yahoo + scraper). Ini membuat audit trail menyesatkan. **Rekomendasi:** gunakan endpoint aktual per provider atau label `yahoo:quarterly`/`idx:foreign-flow`.

### M-02 — Exact cache tidak memuat versi/model

`exactTerminalKey` tidak memuat `REPORT_DATA_VERSION`, model, atau prompt version. Semantic cache memfilter `dataVersion`, tetapi exact cache tidak. **Rekomendasi:** masukkan versi dan model ke key; invalidasi saat deploy.

### M-03 — Header keamanan belum lengkap

`next.config.mjs` sudah punya `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, dan `Cross-Origin-Opener-Policy`. Belum ada `Content-Security-Policy` dan `Strict-Transport-Security`. **Rekomendasi:** tambahkan CSP yang kompatibel dengan Next, dan HSTS di edge.

### M-04 — Health check salah mengklasifikasikan dependency opsional

`/api/health` menganggap Redis/Qdrant `down` sebagai `coreDown` dan mengembalikan 503, padahal aplikasi punya fallback in-memory/lexical. Health juga tidak mengecek OpenRouter. **Rekomendasi:** pisahkan liveness/readiness; dependency opsional → degraded; cek model provider.

### M-05 — Rate limit mempercayai header proxy

`clientIp` memakai `cf-connecting-ip` dan `x-forwarded-for` tanpa verifikasi bahwa request benar-benar dari Cloudflare. Jika port lokal atau proxy lain bisa diakses, header bisa dipalsukan. **Rekomendasi:** batasi app ke localhost/tunnel, verifikasi header dari trusted proxy, dan rate limit per owner jika ada auth.

### M-06 — localStorage menyimpan report dan gambar penuh

`telaah_chat_sessions` menyimpan messages, report, dan data URL gambar. Quota fallback hanya memotong jumlah session/gambar; tidak ada enkripsi, retensi, atau batas ukuran eksplisit. **Rekomendasi:** pindahkan history ke server/object storage; batasi ukuran gambar; jangan simpan data sensitif di browser.

### M-07 — CI tidak menjalankan audit, scraper test, atau E2E

`.github/workflows/ci.yml` hanya typecheck, test, lint, build. Tidak ada `npm audit`, test scraper Python, atau E2E API. Pada checkpoint ini `npm test` juga punya 1 timeout `market-cache`. **Rekomendasi:** tambahkan job audit, scraper test, dan smoke test API.

### M-08 — File besar dan tipe longgar

`src/app/page.tsx` 1.586 baris; `coordinator.ts` 687; `analysis-service.ts` 266. Ada 34 penggunaan `any` di `src/lib/agent` dan route utama. Banyak `catch` kosong. **Rekomendasi:** pecah page menjadi hooks/components; gunakan tipe domain; tangani error secara eksplisit.

### M-09 — Error message bisa membocorkan detail internal

`/api/qa` mengembalikan `error.message` mentah; `callOpenRouter` menyertakan response body di error. **Rekomendasi:** map error ke pesan publik; log detail hanya di server dengan redaksi.

### M-10 — Nama perusahaan fallback bisa mengarang identitas

`coordinator.ts` memakai `companyReport?.company_name || \`PT ${clean} Tbk\``. Jika provider tidak memberi nama, report menampilkan nama yang tidak diverifikasi. **Rekomendasi:** gunakan `symbol` atau `null`, bukan nama rekaan.

---

## 5. Yang sudah baik

Audit ini tidak boleh hanya berisi kritik. Beberapa hal sudah sesuai praktik baik:

1. **Provider abstraction dan capability gating.** Modul tidak dipaksa ketika provider tidak mendukung.
2. **Parallel fetch dengan fallback.** Satu modul gagal tidak menjatuhkan seluruh report; limitations dicatat.
3. **Quant deterministik.** Technical, financial health, flow, integrity, dan trading plan tidak memakai LLM.
4. **Honest unavailable states.** Banyak modul mengembalikan `partial`/`unavailable`, bukan angka nol.
5. **Cache freshness override.** `hasNewerFundamentalUpdate` mencegah report lama setelah override periode.
6. **Rate limit, injection guard, dan security headers dasar.**
7. **CI typecheck/test/lint/build.**
8. **Tidak ada `dangerouslySetInnerHTML` untuk output user**; Markdown dirender dengan komponen sendiri.
9. **Disclaimer dan batasan data terlihat di UI.**
10. **Test suite cukup luas untuk logika quant dan route tertentu.**

---

## 6. Rencana perbaikan prioritas

### P0 — sebelum demo publik / production serius

1. Upgrade Next/PostCSS/Zod; tambahkan audit gate.
2. Perbaiki SSRF: allowlist, private IP block, redirect validation, timeout.
3. Tambahkan schema validation dan body/image size limits.
4. Hapus fallback harga Rp 1.000; return unavailable.
5. Tambahkan timeout/retry/budget untuk OpenRouter.
6. Tambahkan verifier angka dan sitasi minimal.

### P1 — kualitas dan kepercayaan

1. Server-side report/session atau signed report.
2. Registry-based ticker detection di semua entry point.
3. Cache scoping + versioning + semantic cache evaluation.
4. Unify text/image pipeline.
5. Perbaiki unit/period contract; pisahkan annual vs quarterly.
6. Tambahkan eval harness dan tracing/cost metrics.

### P2 — hardening dan skala

1. Auth/owner isolation.
2. CSP/HSTS dan audit keamanan.
3. Pindahkan history dari localStorage.
4. Pisahkan health liveness/readiness.
5. Refactor file besar dan `any`.
6. CI audit + scraper test + E2E.

---

## 7. Batasan audit

- Ini audit statis dan test lokal, bukan penetration test.
- `npm audit` menunjukkan advisory pada dependency; eksploitasi aktual bergantung pada konfigurasi deployment.
- Tidak semua route diperiksa satu per satu; fokus pada pipeline utama, security boundary, dan AI trust.
- Tidak ada akses ke production logs atau data user.
- Temuan dapat berubah setelah upgrade dependency atau perubahan arsitektur.
