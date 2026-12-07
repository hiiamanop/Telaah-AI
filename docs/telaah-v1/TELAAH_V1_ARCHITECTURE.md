# Telaah v.1 Architecture Checkpoint

**Checkpoint date:** 2026-12-07  
**Code commit:** `38a012e` — Bypass report cache when a newer period override exists  
**Production:** `webos`, same commit, rebuilt  
**Status:** source of truth untuk Telaah v.1 yang berjalan saat ini

Dokumen ini menggambarkan arsitektur yang benar-benar ada di commit `38a012e`, bukan arsitektur target. Setelah rollback, fitur-fitur seperti server session, document RAG, theory RAG, sitasi per angka, verifier, DCF, dan model lokal tidak ada di codebase ini.

Untuk detail per alur end-to-end, lihat [`E2E_FLOWS.md`](./E2E_FLOWS.md).

---

## 1. Ringkasan produk

Telaah 360 adalah aplikasi riset saham IDX berbasis Next.js. Aplikasi menggabungkan:

- data pasar publik dari Yahoo Finance;
- data publik IDX melalui scraper Python;
- perhitungan kuantitatif lokal;
- sintesis bahasa alami melalui OpenRouter;
- semantic cache Qdrant;
- exact cache Redis atau in-memory;
- chat, report canvas, watchlist, screener, harmonic, insider, commodity, portfolio, alert, BSJP, dan Telegram.

Aplikasi ini bukan rekomendasi investasi. Semua output membawa disclaimer edukasi.

---

## 2. Topologi runtime

```text
Browser
  Next.js App Router UI
  chat · report canvas · watchlist · portfolio · technical · insider · commodity
  localStorage: sessions, watchlist, portfolio
        │
        ▼
Next.js API routes
  /api/analyze · /api/qa · /api/compare · /api/chart · /api/screener
  /api/harmonic · /api/insider-feed · /api/telegram/webhook · /api/health
        │
        ├── Agent layer
        │     guards · classifier · coordinator · quant · synthesizer · cache
        │
        ├── Market provider
        │     OpenMarketProvider (default)
        │       Yahoo Finance + IDX scraper
        │     SectorsProvider (legacy, optional)
        │
        ├── OpenRouter
        │     synthesis · classifier · vision · embeddings
        │
        └── Storage
              Redis: exact cache + translation cache + alert dedupe
              Qdrant: semantic report cache + harmonic knowledge
              local files: market cache, RAG? no, alerts, BSJP paper
        │
        ▼
Podman pod
  telaah-app · telaah-scraper · telaah-redis · telaah-qdrant · cloudflared
```

---

## 3. Struktur repository

```text
src/
  app/
    api/                 route handlers
    page.tsx             chat + terminal canvas
    watchlist/           watchlist page
    technical/           technical station
    insider/             insider station
    commodity/           commodity station
    harmonic/            harmonic pages
    screener/            screener page
    portfolio/           portfolio page
    news/                news page
    workspace/           workspace page
  components/            UI modules
  lib/
    agent/               classifier, coordinator, synthesizer, guards
    market/              provider abstraction, Yahoo, scraper client
    sectors/             legacy Sectors types/provider
    quant/               deterministic analysis
    storage/             Redis/in-memory cache, alerts, history
    vector/              Qdrant semantic cache and harmonic knowledge
    screener/            bank/market screeners
    harmonic/            harmonic research and outcomes
    bsjp/                BSJP backtest, paper, scanner
    alerts/              alert rules and runners
    telegram/            Telegram bot and brief
    chart/               chart data helpers
    portfolio/           portfolio helpers
    workspace/           workspace layouts
    terminal/            terminal commands
    i18n/                language context
scraper/                 Python FastAPI IDX scraper
deploy/                  Podman and Cloudflare deployment
docs/                    product, architecture, research, plans
scripts/                 eval, index, operational scripts
```

---

## 4. Route inventory

Route utama:

| Route | Fungsi |
|---|---|
| `POST /api/analyze` | Teks dan gambar: klasifikasi, evidence, quant, synthesis, cache |
| `POST /api/qa` | Tanya jawab terhadap report aktif |
| `POST /api/compare` | Perbandingan dua emiten |
| `GET /api/chart` | Data chart |
| `GET /api/chart/stream` | Stream chart |
| `GET /api/quote` | Harga terkini |
| `GET /api/news` | Berita |
| `GET /api/insider-feed` | Feed insider |
| `GET /api/market-overview` | Indeks dan komoditas |
| `GET /api/commodity-prices` | Harga komoditas |
| `GET /api/dividend-calendar` | Kalender dividen |
| `GET /api/corporate-actions` | Aksi korporasi |
| `GET /api/screener/snapshot` | Snapshot screener |
| `GET /api/screener/full-snapshot` | Snapshot lengkap |
| `GET /api/watchlist-metrics` | Metrik batch watchlist |
| `GET /api/health` | Health check |
| `POST /api/translate` | Terjemahan |
| `POST /api/telegram/webhook` | Webhook Telegram |
| `GET/POST /api/alerts` | Alert |
| `POST /api/alerts/run` | Jalankan alert |
| `GET /api/bandar/alerts` | Alert bandar |
| `POST /api/brief/harmonic` | Harmonic brief |
| `GET /api/harmonic/*` | Scan, evaluate, stats, calibration, knowledge |
| `POST /api/bsjp/*` | Scan, backtest, research, paper |
| `GET /api/stockbit/session-check` | Cek sesi Stockbit |

Tidak ada route `/api/sessions` di commit ini. Tidak ada server session.

---

## 5. Pipeline utama `/api/analyze`

Detail per flow ada di [`E2E_FLOWS.md`](./E2E_FLOWS.md), tetapi ringkasan arsitekturnya:

```text
POST /api/analyze
  rate limit
  parse body
  images? ── yes ──► vision pipeline
  no
  runAnalysis
    sanitize
    guards
    exact cache
    semantic cache
    classifier
    validate symbol
    exact + semantic cache again
    executeEvidencePlan
    synthesizeIntelligenceReport
    cache write
  response report
```

### 5.1 Guard

Sebelum menyentuh provider atau LLM:

- prompt kosong atau terlalu panjang ditolak;
- prompt injection ditolak;
- pertanyaan belajar harmonic dijawab dari Qdrant harmonic knowledge;
- permintaan sektor bank dijawab dengan shortlist;
- sapaan/conversational dijawab deterministik.

### 5.2 Cache

Exact cache:

```text
terminal:exact:{tanggal WIB}:{hash(prompt|mode|symbol)}
```

Semantic cache:

```ts
searchSemanticReportCache(prompt, symbol, 0.88, mode)
```

Keduanya memakai `hasNewerFundamentalUpdate` untuk membuang cache jika ada override laporan fundamental yang lebih baru.

Cache tidak memuat session atau user. Cache bersifat global untuk kombinasi prompt, mode, dan simbol.

### 5.3 Classifier

`classifyInputAndExtractClaims` memakai OpenRouter untuk menghasilkan:

- `symbol`: satu kode empat huruf;
- `intent`: `claim_check`, `news_event`, `company_overview`, `thesis_review`, atau `market_technical`;
- `claims`: maksimal lima klaim;
- `explanation`.

Setiap klaim dinormalisasi menjadi `AtomicClaim`:

| Pola klaim | Tipe |
|---|---|
| laba, pendapatan, margin, DER | `financial` |
| asing, broker, bandar, akumulasi | `flow` |
| RSI, MACD, SMA, breakout, support | `price_technical` |
| dividen, rights, RUPS, akuisisi | `event` |
| lainnya | `general` |

Classifier bisa menebak simbol dari nama perusahaan, tetapi tidak memvalidasi ke daftar 962 emiten. Validasi hanya empat huruf kapital.

### 5.4 Ticker detection

Browser memakai `extractValidTickers`:

- pola `saham|emiten|kode|$` + empat huruf, case-insensitive; jadi `saham ptba` menghasilkan `PTBA`;
- pola empat huruf kapital; jadi `PTBA` cocok, `ptba` tidak;
- blacklist kata umum seperti `BILA`, `JIKA`, `SAYA`, `TAPI`, dan `BANK` lowercase bertanda.

Kalau browser tidak menemukan ticker, classifier masih bisa menebak. Tetapi pada follow-up, `/api/qa` tidak menjalankan classifier, sehingga ticker lowercase yang tidak terdeteksi bisa masuk ke konteks report yang salah.

### 5.5 Coordinator

`executeEvidencePlan` memilih provider, mengecek capability, lalu mengambil data secara paralel:

- company report;
- quarterly financials;
- daily OHLCV sekitar 95 hari;
- broker summary;
- foreign flow;
- corporate actions;
- filings;
- news;
- suspensions;
- segments.

Semua promise diberi `.catch()` agar satu modul gagal tidak menjatuhkan seluruh report. Jika company report dan daily transactions sama-sama null, coordinator melempar `MarketDataError`.

### 5.6 Quant modules

| Modul | Fungsi | Evidence |
|---|---|---|
| `analyzeFinancialHealth` | Revenue, laba, margin, DER, kas, FCF, QoQ, YoY | `ev_fin_01` |
| `computeTechnicalIndicators` | Harga, SMA, EMA, RSI, MACD, volume, trend | `ev_tech_01` |
| `analyzeFlowLens` | Foreign flow, top buyer/seller, cohort, bandarmology | `ev_flow_01` |
| `analyzeInsiderCluster` | Cluster insider dan whale | `ev_insider_01` |
| `analyzeCommodityLens` | Sensitivitas komoditas | `ev_commodity_01` |
| `calculateIntegrityScore` | Skor integritas dan red flag | `ev_integrity_01` |
| `calculateTradingPlan` | Support, resistance, entry, SL, TP, RRR | `ev_tradingplan_01` |

Modul quant tidak memakai LLM. Mereka deterministik.

### 5.7 Synthesis

`synthesizeIntelligenceReport` membangun `evidenceSummary` dari hasil coordinator, lalu memanggil OpenRouter dengan system prompt yang meminta:

- bahasa Indonesia formal;
- data kuartalan 3M, bukan kumulatif;
- jangan mengarang angka;
- jangan mengonversi mata uang/satuan/periode;
- jangan memberi rekomendasi beli/jual;
- output JSON.

Kalau synthesis gagal, report fallback tetap dibuat dengan data mentah dan pesan kegagalan. Klaim yang tidak dapat diverifikasi ditandai.

### 5.8 Claim-evidence mapping

Setelah model menjawab, aplikasi memetakan evaluasi klaim ke evidence. Jika model tidak memberi `evidenceIds`, aplikasi memilih evidence berdasarkan `claimType`:

- `financial` → `financials`;
- `flow` → `flowlens`;
- `price_technical` → `technical`;
- `event` → `events`;
- `valuation` → `valuation`.

Ini heuristic, bukan verifikasi sitasi. Report bisa terlihat punya evidence walaupun model tidak benar-benar mengutipnya.

---

## 6. Pipeline `/api/qa`

```text
POST /api/qa
  validasi report
  guard injection/sector
  vision jika ada gambar
  susun prompt dari report + history 6
  OpenRouter
  answer text
```

`/api/qa` tidak memakai classifier, tidak mengambil data baru, tidak mencari dokumen, tidak mencari teori, dan tidak memverifikasi angka. Ia hanya memakai report yang dikirim browser.

Report harus punya `symbol`, `technical`, `financials`, dan `flowLens`. Kalau tidak, request ditolak.

Prompt yang dikirim berisi:

- simbol dan sektor;
- harga terakhir;
- PER/PBV;
- market cap;
- YoY laba dan NPM;
- arus broker 5 hari;
- afiliasi;
- peers;
- vision context jika ada;
- enam pesan terakhir.

Kalau `OPENROUTER_API_KEY` tidak ada, route membuat jawaban fallback dari `directAnswer`, harga, trend, dan foreign flow.

---

## 7. Pipeline gambar

```text
POST /api/analyze + images
  extractVisionDataWithClaude
  detectedTicker
  semantic cache
  classifier
  executeEvidencePlan
  synthesizeIntelligenceReport
  Qdrant upsert async
  response report
```

Pipeline gambar memakai `extractVisionDataWithClaude` untuk mendapatkan `imageType`, `summary`, `extractedData`, dan `detectedTicker`. Kalau ticker terdeteksi dan belum ada `confirmedSymbol`, ticker itu dipakai. Setelah itu alurnya sama dengan pipeline teks.

Kalau tidak ada ticker dan classifier juga tidak menemukan simbol, route bisa mengembalikan `conversationalReply` dari OpenRouter, bukan report.

---

## 8. Pipeline comparison

`detectComparisonIntent` berjalan sebelum deteksi ticker baru. Kalau prompt mengandung “bandingkan”, “vs”, “versus”, atau “head-to-head”, browser memanggil `/api/compare` dengan dua simbol.

`/api/compare` mengambil data kedua emiten dan mengembalikan `comparison` yang dipakai untuk `compareCard` di chat. Jalur ini tidak memakai classifier report dan tidak memakai synthesizer report.

---

## 9. Pipeline lain

### Chart

`/api/chart` dan `/api/chart/stream` menyajikan data OHLCV dan stream pembaruan. Chart stream memakai `CHART_STREAM_REFRESH_MS`.

### Screener

`/api/screener/snapshot` dan `/api/screener/full-snapshot` mengambil metrik batch untuk screener. Bank screener memakai `BANK_UNIVERSE` dan skor sendiri.

### Harmonic

`/api/harmonic/scan`, `/evaluate`, `/stats`, `/calibration`, `/knowledge` menangani deteksi pola, evaluasi outcome, dan knowledge harmonic. Deteksi harmonic deterministik; tidak memakai LLM.

### Insider

`/api/insider-feed` mengambil filing insider dari scraper. `analyzeInsiderCluster` menghitung cluster buy/sell.

### Alerts

`/api/alerts`, `/api/alerts/run`, dan `/api/bandar/alerts` menjalankan rules dan dedupe, lalu bisa mengirim Telegram. Watchlist alert disimpan di file atau Redis.

### BSJP

`/api/bsjp/scan`, `backtest`, `research`, `sweep`, dan `paper/*` menjalankan strategi BSJP. Ada spec, backtest, paper trading, dan universe syariah. Live order tidak diimplementasikan.

### Telegram

`/api/telegram/webhook` melayani chat owner-only dan brief. Brief harmonic dijalankan dari cron host dan memanggil endpoint lokal dengan `BRIEF_SECRET`.

### Translate

`/api/translate` memakai cache Redis global untuk terjemahan.

### Health

`/api/health` mengecek app, Redis, Qdrant, scraper, Stockbit, dan status data. Pada checkpoint ini production health: app/Redis/Qdrant/scraper ok; Stockbit degraded karena refresh token tidak terbaca.

---

## 10. Data provider

`getMarketProvider()` membaca `MARKET_DATA_PROVIDER`.

Default:

```text
MARKET_DATA_PROVIDER=open
```

Artinya `OpenMarketProvider`:

- Yahoo Finance untuk quote, OHLCV, quarterly financials, valuation, peers, news;
- scraper IDX untuk foreign flow, broker summary, filings, insider, corporate actions, suspensions, segments.

Legacy:

```text
MARKET_DATA_PROVIDER=sectors
SECTORS_API_KEY=...
```

Capability provider:

```text
companyProfile
valuation
quarterlyFinancials
dailyOHLCV
peers
news
corporateActions
brokerSummary
foreignFlow
insiderFilings
suspensions
segments
```

Provider yang tidak punya capability tidak dipaksa. Modul yang gagal ditandai unavailable/partial.

---

## 11. Storage dan cache

### Redis

- exact report cache;
- translation cache;
- alert dedupe;
- in-flight request lock.

Kalau Redis tidak tersedia, aplikasi memakai cache in-memory.

### Qdrant

- `telaah_intelligence_cache`: semantic report cache, cosine similarity, embedding 1536 dimensi;
- `telaah_harmonic_knowledge`: dokumen harmonic.

Qdrant opsional. Kalau tidak tersedia, semantic cache dilewati.

### File

- `data/market_cache.json`;
- `data/alert_watchlist.json`;
- `data/bsjp_paper.json`;
- file cache lain.

### Browser

- `telaah_chat_sessions`;
- watchlist;
- portfolio;
- locale;
- workspace layout.

Tidak ada server session.

---

## 12. Security

- API key hanya di server.
- Prompt injection guard di `/api/analyze` dan `/api/qa`.
- Rate limit per route.
- Telegram owner-only dengan secret webhook.
- Cloudflare Access untuk hostname.
- Tidak ada multi-user auth.
- Tidak ada isolasi session di server.
- Scraper hanya listen di localhost.
- Input user diperlakukan sebagai data tidak tepercaya di prompt.
- Tetapi tidak ada verifier output yang deterministik.

---

## 13. Failure dan degradation

| Kondisi | Perilaku |
|---|---|
| Qdrant mati | semantic cache dilewati |
| Redis mati | exact cache in-memory |
| Scraper mati | flow/insider/segments unavailable; Yahoo tetap |
| Yahoo gagal | company report/daily null; kalau keduanya null, request gagal |
| Broker summary tidak ada | FlowLens partial |
| Insider filing tidak ada | insider status unavailable/partial |
| Synthesis gagal | report fallback tanpa AI |
| OpenRouter key tidak ada | synthesis/QA fallback teks |
| Stockbit token habis | flow degraded |
| Gambar tanpa ticker | conversational reply |

---

## 14. Testing dan CI

- `npm test`: Vitest.
- `npx tsc --noEmit`: typecheck.
- `npm run lint`: Next lint.
- `npm run build`: production build.
- CI GitHub Actions: typecheck, test, lint, build; scraper tests.

Pada checkpoint ini:

- `tsc` clean;
- `npm test`: 204/205 pass; satu test `market-cache` timeout 5 detik, kemungkinan environment/network;
- build lokal sukses;
- build production sukses.

---

## 15. Deployment

- Podman pod di `webos`.
- Service: app, scraper, Redis, Qdrant, cloudflared.
- App listen `127.0.0.1:3000`.
- Public: `https://telaah.hiiamanop.my.id`.
- Rebuild: `REBUILD=1 ./deploy/podman/up.sh`.
- Health: `/api/health`.
- Ollama tidak dipakai di commit ini; synthesis lewat OpenRouter.
- Tidak ada auto-start systemd untuk pod.
- Backup/restore belum otomatis.

---

## 16. Data contracts

### `CompanyIntelligenceReport`

Field utama:

- `id`, `symbol`, `companyName`, `userPrompt`, `mode`, `intent`;
- `generatedAt`, `dataAsOf`;
- `directAnswer`, `executiveSummary`;
- `claims`;
- `overview`, `financials`, `valuation`, `peerLens`;
- `flowLens`, `technical`, `events`;
- `ownership`, `insiderRadar`, `commodityLens`;
- `integrity`, `tradingPlan`, `segments`;
- `providerError`, `fundamentalUpdate`;
- `dataSource`, `dataVersion`, `dataLimitations`;
- `synthesisFailed`, `synthesisError`;
- `openQuestions`, `limitations`;
- `evidenceRecords`, `creditsConsumed`, `toolCallTrace`;
- cache metadata: `fromVectorCache`, `cacheScore`, `cacheDate`.

`REPORT_DATA_SOURCE = "open-market"` dan `REPORT_DATA_VERSION = 9`.

### `EvidenceRecord`

```ts
{
  id: string;
  module: "overview" | "financials" | "valuation" | "flowlens" |
          "technical" | "events" | "ownership" | "insider" |
          "commodity" | "segments";
  sourceEndpoint: string;
  asOfDate: string;
  retrievedAt: string;
  summary: string;
  rawData?: unknown;
}
```

### `FinancialHealthAnalysis`

Berisi `status`, `latestPeriodDate`, `currency`, `unit`, `latest`, `qoqGrowth`, `yoyGrowth`, `periods`, dan `solvencyHealth`.

### `TechnicalAnalysisResult`

Berisi harga, perubahan harian, SMA/EMA, RSI, MACD, volume, trend, dan chart series.

### `FlowLensAnalysis`

Berisi status, coverage, foreign flow 5/14 hari, top buyer/seller, cohort summary, dan bandarmology.

### `TradingPlanResult`

Berisi harga saat ini, horizon terbaik, support/resistance, dan rencana per horizon (scalping, swing, trend, investing).

---

## 17. Known gaps

1. **Ticker lowercase tidak konsisten.** `PTBA` dan `ptba` bisa masuk jalur berbeda.
2. **Follow-up tidak mendeteksi ticker baru.** `/api/qa` tidak menjalankan classifier; `ptba` lowercase saat report lain aktif bisa dijawab dengan konteks salah.
3. **Tidak ada validasi registry.** Simbol hanya dicek empat huruf, bukan dicek ke 962 emiten.
4. **Tidak ada server session.** History di browser, tidak ada isolasi server.
5. **Tidak ada document RAG.** Filing dan annual report tidak di-retrieve.
6. **Tidak ada theory RAG.** Pertanyaan konsep tidak dijawab dari knowledge base.
7. **Tidak ada sitasi per angka.** Hanya label sumber per modul.
8. **Tidak ada verifier.** Angka tidak dicek ulang terhadap evidence.
9. **Claim-evidence mapping heuristic.** Evidence dipilih berdasarkan tipe klaim.
10. **Cache global.** Tidak memuat session/user.
11. **OpenRouter dependency.** Tidak ada model lokal.
12. **Tidak ada DCF.**
13. **Scraper/Stockbit rapuh.** Token dan sesi manual.
14. **Tidak ada multi-user auth.**
15. **Tidak ada auto-start/backup ops.**

---

## 18. File map

| File | Peran |
|---|---|
| `src/app/page.tsx` | Chat, terminal, localStorage, routing UI |
| `src/lib/agent/analysis-service.ts` | Guard, cache, classifier, coordinator, synthesis |
| `src/lib/agent/classifier.ts` | Simbol, intent, klaim |
| `src/lib/agent/coordinator.ts` | Provider fetch, quant, evidence |
| `src/lib/agent/synthesizer.ts` | Evidence summary, OpenRouter, fallback |
| `src/lib/agent/chat-router.ts` | Ticker, comparison, new target |
| `src/app/api/analyze/route.ts` | Teks/gambar, rate limit, response |
| `src/app/api/qa/route.ts` | Follow-up report + history |
| `src/lib/market/*` | Provider abstraction, Yahoo, scraper |
| `src/lib/quant/*` | Technical, financials, flow, integrity, trading plan |
| `src/lib/vector/*` | Qdrant semantic cache, harmonic knowledge |
| `src/lib/storage/*` | Redis/in-memory cache, alerts, history |
| `src/lib/bsjp/*` | BSJP scan, backtest, paper |
| `src/lib/alerts/*` | Alert rules, bandar alerts |
| `src/lib/telegram/*` | Bot, brief |
| `scraper/` | FastAPI IDX scraper |
| `deploy/` | Podman, Cloudflare |

---

## 19. Dokumentasi

- [`E2E_FLOWS.md`](./E2E_FLOWS.md) — detail per alur end-to-end.
- [`AUDIT.md`](./AUDIT.md) — audit best practices dan daftar gap.
- [`../../README.md`](../../README.md) — dokumentasi produk dan quickstart.
- [`../PRODUCTION_TERMINAL.md`](../PRODUCTION_TERMINAL.md) — rencana terminal produksi.
- [`../PHASE2_IDX_SCRAPER.md`](../PHASE2_IDX_SCRAPER.md) — scraper IDX dan batasan data.
- [`../TELEGRAM_HARMONIC_BRIEF.md`](../TELEGRAM_HARMONIC_BRIEF.md) — bot Telegram dan brief harmonic.
- [`../BSJP_DAILY.md`](../BSJP_DAILY.md) — spesifikasi strategi BSJP.
- [`../ALERTS.md`](../ALERTS.md) — alert dan bandar alerts.
- [`../CLOUDFLARE_ACCESS.md`](../CLOUDFLARE_ACCESS.md) — akses Cloudflare.
- [`../DEPLOY_PODMAN_CLOUDFLARE.md`](../DEPLOY_PODMAN_CLOUDFLARE.md) — deployment.

Dokumen riset dan desain yang bersifat historis dipindahkan ke `docs/archive/` dan tidak menjadi acuan arsitektur saat ini.
