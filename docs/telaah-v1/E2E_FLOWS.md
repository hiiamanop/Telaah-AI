# Telaah v.1 E2E Flow Notes

**Commit:** `38a012e` — Bypass report cache when a newer period override exists  
**Scope:** kode Telaah v.1 yang benar-benar berjalan saat ini. Belum ada server session, document RAG, theory RAG, sitasi per angka, verifier, DCF, atau model lokal.

Dokumen ini menjelaskan siapa yang membangun konteks dari prompt user, bagaimana prompt narasi diolah, dan apa yang terjadi pada beberapa alur end-to-end yang berbeda.

---

## 1. Siapa yang membangun konteks?

Konteks tidak dibangun oleh satu komponen. Ada lima lapisan.

**Browser** membangun konteks percakapan. Di `src/app/page.tsx`, `handleChatSend` membaca prompt, mencari ticker, memutuskan apakah ini analisis baru atau follow-up, lalu mengirim request ke API. Browser juga menyimpan `messages` dan `report` di `localStorage` dengan key `telaah_chat_sessions`. Server tidak menyimpan percakapan.

**API** membangun konteks request. `/api/analyze` menjalankan rate limit, membaca body, memilih jalur teks atau gambar, lalu memanggil `runAnalysis`. `/api/qa` memvalidasi report yang dikirim browser dan menyusun prompt follow-up.

**Classifier** membangun konteks semantik. `classifyInputAndExtractClaims` memanggil OpenRouter untuk mengubah prompt bebas menjadi `symbol`, `intent`, dan daftar `claims`. Ini penting untuk prompt narasi, karena kalimat seperti “laba naik 298% tapi harga belum bergerak” harus dipecah menjadi klaim finansial dan teknikal.

**Coordinator** membangun konteks evidence. `executeEvidencePlan` mengambil data dari provider, menghitung modul quant, dan menghasilkan `EvidenceRecord`.

**Synthesizer** membangun konteks generation. `synthesizeIntelligenceReport` menyusun `evidenceSummary`, menambahkan prompt user dan daftar klaim, lalu memanggil OpenRouter untuk menulis report.

Untuk follow-up, **browser dan `/api/qa`** yang membangun konteks. Tidak ada classifier, tidak ada coordinator, dan tidak ada retrieval baru. Report yang sudah ada dikirim ulang dari browser, lalu diringkas menjadi prompt.

---

## 2. Dari mana ticker dikenali?

Ada dua mekanisme yang berbeda.

### 2.1 Browser: regex di `chat-router.ts`

`extractValidTickers` memakai dua pola.

Pola pertama mencari ticker yang diberi penanda:

```ts
/(?:saham|emiten|kode|\$)\s*([a-zA-Z]{4})\b/gi
```

Pola ini case-insensitive. Jadi `saham ptba`, `emiten ptba`, `kode ptba`, dan `$ptba` semuanya menghasilkan `PTBA`.

Pola kedua mencari empat huruf kapital:

```ts
/\b([A-Z]{4})\b/g
```

Pola ini case-sensitive. `PTBA` cocok, `ptba` tidak.

Ada blacklist kata umum seperti `BILA`, `JIKA`, `SAYA`, `TAPI`, dan `BANK` lowercase yang diberi penanda. Tujuannya supaya kalimat biasa tidak dianggap ticker.

Kalau tidak ada ticker, `detectNewTargetSymbol` mengembalikan `null`.

### 2.2 Classifier: LLM di `classifier.ts`

Kalau browser tidak menemukan ticker, request masih bisa masuk ke `/api/analyze` tanpa `confirmedSymbol`. Di sana classifier LLM membaca prompt dan diminta:

> “Ambil 1 kode saham IDX 4 huruf kapital. Jika pengguna menyebut nama perusahaan (‘Bank BCA’), ubah ke simbolnya (BBCA).”

Classifier bisa menebak `PTBA` dari `ptba` huruf kecil, dari “Bukit Asam”, atau dari konteks batubara. Tapi ini tebakan LLM, bukan pencarian deterministic ke daftar emiten.

Setelah classifier mengembalikan simbol, `classifier.ts` melakukan sanitasi:

```ts
let sym = String(result.symbol || "").toUpperCase().replace(".JK", "").trim();
const isAmbiguous = !/^[A-Z]{4}$/.test(sym);
```

Kalau simbol tidak empat huruf, ia mencoba regex `\b([A-Z]{4})\b` dari teks. Kalau tetap tidak valid, `runAnalysis` mengembalikan confirmation atau pesan agar user menyebut kode saham.

### 2.3 Validasi yang tidak ada

`runAnalysis` hanya memvalidasi bahwa simbol terdiri dari empat huruf kapital. Ia tidak mengecek apakah simbol itu benar-benar ada di daftar 962 emiten IDX. Daftar `idx-companies.json` dipakai untuk search UI, bukan untuk memvalidasi classifier.

Akibatnya, `ZZZZ` bisa lolos validasi regex, lalu provider akan gagal saat mencoba mengambil data. Di titik itu error provider muncul, bukan error “simbol tidak dikenal”.

---

## 3. Flow A — `Analisis PTBA` huruf kapital, belum ada report

```text
User: "Analisis PTBA"
        │
        ▼
Browser handleChatSend
  extractValidTickers → ["PTBA"]
  detectNewTargetSymbol → "PTBA"
  belum ada report → executeAnalysis()
        │
        ▼
POST /api/analyze
  { prompt: "Analisis PTBA", mode: "quick", confirmedSymbol: "PTBA" }
        │
        ▼
runAnalysis()
  sanitasi → guard → cache → classifier → evidence → synthesis
```

Browser mendeteksi `PTBA` dari pola empat huruf kapital. Karena belum ada report aktif, `detectNewTargetSymbol` mengembalikan `PTBA`, dan `executeAnalysis` dipanggil dengan `confirmedSymbol: "PTBA"`.

Di `/api/analyze`, request masuk ke `runAnalysis`. Prompt dibersihkan, guard dijalankan, lalu exact cache dicek dengan key:

```text
terminal:exact:{tanggal WIB}:{hash("Analisis PTBA"|quick|PTBA)}
```

Kalau cache miss, semantic cache dicek. Kalau masih miss, classifier dipanggil. Karena prompt bukan direct lookup, classifier tetap berjalan untuk menentukan intent dan klaim. Tapi `targetSymbol` memakai `confirmedSymbol` lebih dulu:

```ts
const targetSymbol = confirmedSymbol || classification.symbol;
```

Jadi walaupun classifier salah menebak simbol, `PTBA` tetap dipakai. Ini jalur yang paling pasti.

Setelah simbol valid, coordinator mengambil data PTBA, menghitung financial health, technical, flow, integrity, dan trading plan. Synthesizer menulis report. Report disimpan ke cache dan dikirim ke browser. Browser menyimpannya di `localStorage` dan menampilkan report canvas.

---

## 4. Flow B — `Analisis ptba` huruf kecil, belum ada report

```text
User: "Analisis ptba"
        │
        ▼
Browser extractValidTickers
  tidak ada kata penanda
  tidak ada huruf kapital
  → []
        │
        ▼
detectNewTargetSymbol → null
        │
        ▼
executeAnalysis() tanpa confirmedSymbol
        │
        ▼
POST /api/analyze
  { prompt: "Analisis ptba", mode: "quick" }
        │
        ▼
runAnalysis()
  classifier harus menebak "PTBA"
```

Browser tidak mendeteksi ticker. Karena belum ada report, `executeAnalysis` tetap dipanggil, tetapi tanpa `confirmedSymbol`.

Di `runAnalysis`, exact cache pertama dilewati karena `confirmedSymbol` kosong. Classifier LLM membaca “Analisis ptba” dan harus menyimpulkan bahwa maksudnya adalah PTBA. Kalau berhasil, `targetSymbol` menjadi PTBA, lalu exact dan semantic cache dicek lagi dengan simbol itu. Setelah itu coordinator dan synthesizer berjalan sama seperti Flow A.

Kalau classifier gagal, `targetSymbol` tidak valid. `runAnalysis` bisa mengembalikan confirmation dengan kandidat simbol, atau pesan agar user menyebut kode saham empat huruf. Jadi hasil `ptba` tidak dijamin sama dengan `PTBA`.

Perbedaan utamanya bukan di output report, tetapi di jalur: `PTBA` mengunci simbol di browser, sedangkan `ptba` menggantungkan simbol pada tebakan classifier.

---

## 5. Flow C — prompt narasi dengan ticker kapital, belum ada report

Contoh:

> “Saya lihat laba PTBA naik 298% tapi kenapa harganya belum bergerak? Apa risiko utamanya?”

```text
User menulis narasi
        │
        ▼
Browser extractValidTickers
  "PTBA" huruf kapital → ["PTBA"]
        │
        ▼
detectNewTargetSymbol → "PTBA"
  belum ada report → executeAnalysis()
        │
        ▼
POST /api/analyze
  { prompt: narasi, confirmedSymbol: "PTBA" }
        │
        ▼
runAnalysis()
  guard → cache → classifier
        │
        ▼
Classifier LLM
  symbol: PTBA
  intent: claim_check
  claims:
    - "laba naik 298%" → financial
    - "harga belum bergerak" → price_technical
        │
        ▼
executeEvidencePlan()
  needFinancials = true
  needTechnical = true
  needFlow = true
        │
        ▼
financial health + technical + flow + integrity + trading plan
        │
        ▼
synthesizeIntelligenceReport()
  evidenceSummary + prompt narasi + claims → OpenRouter
        │
        ▼
report + claim evaluations
```

Classifier adalah kunci di sini. Ia tidak hanya mencari simbol, tetapi juga memecah narasi menjadi klaim. Di `classifier.ts`, setiap klaim string dinormalisasi menjadi `AtomicClaim`:

- klaim yang menyebut laba, pendapatan, margin, DER → `financial`;
- klaim yang menyebut asing, broker, bandar, akumulasi → `flow`;
- klaim yang menyebut RSI, MACD, SMA, breakout, support → `price_technical`;
- klaim yang menyebut dividen, rights, RUPS, akuisisi → `event`;
- sisanya `general`.

Dengan klaim `financial` dan `price_technical`, coordinator mengambil quarterly financials, daily OHLCV, flow, dan events. Financial health menghitung YoY laba; technical menghitung harga terakhir, return harian, RSI, SMA, dan trend. FlowLens menghitung arus asing dan top broker.

Synthesizer menerima `evidenceSummary`, prompt narasi, dan daftar klaim. Model diminta menulis direct answer, executive summary, dan claim evaluations. Untuk klaim “laba naik 298%”, model bisa membandingkan dengan YoY laba di evidence. Untuk “harga belum bergerak”, model bisa melihat harga terakhir, return harian, RSI, dan trend. Tapi model tidak membaca annual report dan tidak mencari berita baru di luar evidence yang sudah diambil.

Setelah report jadi, browser menyimpannya di `localStorage`. Kalau user bertanya lagi, pertanyaan itu masuk ke `/api/qa`, bukan ke `/api/analyze`.

---

## 6. Flow D — follow-up dengan report aktif

Contoh, setelah report PTBA terbuka:

> “Apa risiko utamanya?”

```text
User: "Apa risiko utamanya?"
        │
        ▼
Browser handleChatSend
  extractValidTickers → []
  detectNewTargetSymbol → null
  ada report aktif → /api/qa
        │
        ▼
POST /api/qa
  { question, report: report PTBA, history: 6 pesan terakhir }
        │
        ▼
validasi report
  symbol, technical, financials, flowLens harus ada
        │
        ▼
guard injection / sector
        │
        ▼
susun prompt
  simbol, sektor, harga, PER/PBV, market cap,
  YoY, NPM, flow, afiliasi, peers, history
        │
        ▼
OpenRouter
        │
        ▼
answer text
```

Di jalur ini tidak ada classifier, tidak ada coordinator, dan tidak ada pengambilan data baru. Server hanya memvalidasi bahwa report yang dikirim browser masih punya field penting. Setelah itu ia menyusun prompt ringkas dari report dan history, lalu memanggil OpenRouter.

Konsekuensinya: jawaban hanya sebaik report yang dipegang browser. Kalau report sudah basi, atau ada data baru yang belum masuk, `/api/qa` tidak akan mengambil data itu. Ia juga tidak mencari dokumen atau teori. Ia hanya membaca ringkasan report dan percakapan terakhir.

---

## 7. Flow E — `ptba` huruf kecil saat report lain aktif

Ini kasus yang paling berbahaya.

Misalnya report aktif adalah BBCA, lalu user menulis:

> “Saya lihat ptba naik 298%, kenapa harganya belum bergerak?”

```text
Browser extractValidTickers
  "ptba" huruf kecil, tanpa kata penanda
  → []
        │
        ▼
detectNewTargetSymbol → null
        │
        ▼
karena ada report aktif BBCA
  → dianggap follow-up BBCA
        │
        ▼
POST /api/qa
  { question: narasi ptba, report: BBCA }
        │
        ▼
model menjawab dengan konteks BBCA
```

Browser tidak mendeteksi ticker baru. Karena ada report aktif, ia menganggap ini follow-up tentang BBCA. `/api/qa` tidak menjalankan classifier dan tidak mencari ticker di dalam pertanyaan. Jadi pertanyaan tentang PTBA bisa dijawab dengan konteks BBCA, atau model mungkin menyadari ada PTBA di teks tetapi datanya tidak tersedia.

Kalau user menulis `PTBA` huruf kapital, browser mendeteksi ticker berbeda dari BBCA, lalu memanggil `/api/analyze` untuk PTBA. Jalurnya benar.

Jadi perbedaan `PTBA` dan `ptba` bukan kosmetik. Ia mengubah routing, dan routing menentukan apakah sistem mengambil data PTBA atau malah memakai report BBCA.

---

## 8. Flow F — comparison

Kalau prompt mengandung kata seperti “bandingkan”, “vs”, “versus”, atau “head-to-head”, browser memanggil `detectComparisonIntent` sebelum `detectNewTargetSymbol`.

```text
User: "Bandingkan PTBA vs BBCA"
        │
        ▼
detectComparisonIntent
  tickers: PTBA, BBCA
        │
        ▼
POST /api/compare
  { symbolA: "PTBA", symbolB: "BBCA" }
        │
        ▼
comparison response
        │
        ▼
compareCard di chat
```

Jalur ini tidak memakai classifier dan tidak memakai synthesizer report. `/api/compare` mengambil data kedua emiten lalu menyusun perbandingan. Kalau hanya satu ticker yang disebut dan ada report aktif, comparison bisa memakai emiten aktif sebagai pembanding pertama.

---

## 9. Flow G — gambar

Kalau user mengirim gambar, `handleChatSend` selalu memanggil `executeAnalysis`, yang mengirim ke `/api/analyze` dengan `images`.

```text
POST /api/analyze + images
        │
        ▼
extractVisionDataWithClaude()
  imageType, summary, extractedData, detectedTicker
        │
        ▼
kalau detectedTicker dan belum ada confirmedSymbol
  confirmedSymbol = detectedTicker
        │
        ▼
semantic cache
        │
        ▼
classifier
        │
        ▼
executeEvidencePlan()
        │
        ▼
synthesizeIntelligenceReport()
        │
        ▼
Qdrant upsert async
        │
        ▼
report
```

Pipeline gambar tidak memakai `runAnalysis`. Ia menjalankan vision extraction lebih dulu. Kalau gambar mengandung ticker, ticker itu dipakai sebagai `confirmedSymbol`. Setelah itu alurnya sama dengan pipeline teks: semantic cache, classifier, evidence, synthesis.

Kalau gambar tidak mengandung ticker dan classifier juga tidak menemukan simbol, route bisa mengembalikan `conversationalReply` dari OpenRouter, bukan report.

---

## 10. Flow H — cache

```text
request
   │
   ▼
exact cache (kalau confirmedSymbol ada)
   │ hit + tidak ada override baru ──► report
   ▼
semantic cache 0.88
   │ hit + fresh + tidak ada override ──► report
   ▼
classifier
   │
   ▼
exact + semantic cache dengan targetSymbol
   │ hit ──► report
   ▼
evidence → synthesis → cache write
```

Exact cache memakai key:

```text
terminal:exact:{tanggal WIB}:{hash(prompt|mode|symbol)}
```

Key ini tidak memuat session atau user. Cache bersifat global untuk kombinasi prompt, mode, dan simbol. TTL exact cache 18 jam.

Semantic cache ada di Qdrant. `searchSemanticReportCache(prompt, symbol, 0.88, mode)` mencari report yang mirip. Kalau match, fresh, dan tidak ada override fundamental yang lebih baru, report dari cache dipakai.

`hasNewerFundamentalUpdate` adalah pengaman freshness. Kalau ada override laporan fundamental dengan `periodEnd` lebih baru dari report, cache dibuang.

Karena exact cache pertama hanya dicek kalau `confirmedSymbol` ada, prompt `Analisis ptba` tidak mengecek cache di awal. Ia baru mengecek cache setelah classifier menentukan `targetSymbol`.

---

## 11. Flow I — provider gagal sebagian

Coordinator mengambil data secara paralel. Setiap promise diberi `.catch()` supaya satu modul gagal tidak menjatuhkan seluruh report.

Kalau company report dan daily transactions sama-sama null, coordinator melempar `MarketDataError`. Kalau hanya sebagian yang gagal, report tetap dibuat dan `dataLimitations` diisi, misalnya:

- “Profil/valuasi emiten tidak tersedia.”
- “Data harga harian tidak tersedia.”
- “Broker summary/foreign flow tidak tersedia.”
- “Keterbukaan informasi insider tidak tersedia.”
- “Rincian segmen pendapatan tidak tersedia.”

Modul yang gagal tetap ada di report dengan status `unavailable` atau `partial`. Tidak ada angka nol palsu.

---

## 12. Flow J — pertanyaan konsep tanpa ticker

Contoh: “Apa itu PER?”

Di commit ini tidak ada theory RAG. Browser tidak menemukan ticker, jadi `detectNewTargetSymbol` null. Kalau belum ada report, `executeAnalysis` dipanggil tanpa `confirmedSymbol`. `/api/analyze` menjalankan classifier. Kalau classifier tidak menemukan simbol, `runAnalysis` mengembalikan confirmation atau pesan agar user menyebut kode saham.

Kalau ada report aktif, “Apa itu PER?” masuk ke `/api/qa` dan dijawab sebagai pertanyaan umum oleh OpenRouter dengan konteks report. Jadi perilakunya berbeda tergantung apakah ada report aktif atau tidak.

---

## 13. Peta file

| File | Peran |
|---|---|
| `src/app/page.tsx` | Routing chat, localStorage, panggilan `/api/analyze` dan `/api/qa` |
| `src/lib/agent/chat-router.ts` | Deteksi ticker, comparison, new target |
| `src/lib/agent/classifier.ts` | LLM untuk simbol, intent, klaim |
| `src/lib/agent/analysis-service.ts` | Guard, cache, classifier, coordinator, synthesis |
| `src/lib/agent/coordinator.ts` | Fetch provider, quant, evidence records |
| `src/lib/agent/synthesizer.ts` | Evidence summary, OpenRouter, fallback |
| `src/app/api/analyze/route.ts` | Rate limit, teks vs gambar, response |
| `src/app/api/qa/route.ts` | Follow-up dari report + history |
| `src/lib/vector/qdrant.ts` | Semantic report cache, harmonic knowledge |
| `src/lib/market/index.ts` | Pemilihan provider |
| `src/lib/quant/*` | Perhitungan deterministik |

---

## 14. Gaps yang terlihat dari alur ini

1. **Ticker lowercase tidak konsisten.** `PTBA` dan `ptba` bisa masuk jalur berbeda.
2. **Follow-up tidak mendeteksi ticker baru.** `/api/qa` tidak menjalankan classifier, jadi `ptba` huruf kecil saat report lain aktif bisa dijawab dengan konteks yang salah.
3. **Tidak ada validasi registry.** Simbol hanya dicek empat huruf, bukan dicek ke daftar emiten.
4. **Tidak ada server session.** History ada di browser, sehingga refresh, ganti perangkat, dan isolasi sesi bergantung pada client.
5. **Tidak ada document RAG.** Annual report, filing, dan berita tidak di-retrieve untuk menjawab.
6. **Tidak ada theory RAG.** Pertanyaan konsep tidak dijawab dari knowledge base.
7. **Tidak ada sitasi per angka.** Yang ada hanya label sumber per modul.
8. **Tidak ada verifier.** Angka di jawaban tidak dicek ulang terhadap evidence.
9. **Tidak ada DCF dan model lokal.** Semua synthesis lewat OpenRouter.
10. **Cache global.** Key tidak memuat session atau user.
