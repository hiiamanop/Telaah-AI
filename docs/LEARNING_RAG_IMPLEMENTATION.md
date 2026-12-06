# Belajar RAG dari Telaah

Dokumen ini menjelaskan RAG yang benar-benar ada di Telaah: alurnya, keputusan desainnya, kode yang terlibat, metriknya, dan bagian yang masih belum benar. Ini bukan materi konsep umum. Ini catatan implementasi.

---

## 0. Ringkasan jujur

1. Telaah tidak memakai satu vector database untuk semua hal. Ada tiga jalur retrieval: fakta terstruktur, dokumen issuer, dan teori.
2. Dokumen RAG hanya dipakai untuk filing, berita, dan laporan. Harga, laba, DER, flow, dan DCF tetap dihitung sebagai angka.
3. Retrieval dokumen memakai hybrid search: dense embedding + BM25, digabung dengan reciprocal rank fusion, lalu di-rerank dengan aturan heuristik.
4. Sitasi internal ada (`ev_`, `doc_`, `theory_`), tetapi **report canvas belum menampilkan sitasi per angka**. Yang terlihat di UI baru label sumber per modul. Ini gap yang nyata.
5. Satu sesi sekarang bisa menyimpan riwayat beberapa emiten. Konteks aktif tetap satu emiten, dan riwayat untuk model difilter berdasarkan simbol.

---

## 1. Peta sistem: tiga jalur, bukan satu RAG

| Jalur | Isi | Cara mengambil | Contoh output |
|---|---|---|---|
| Fakta terstruktur | Harga, laba, DER, FCF, PER, flow, RSI, DCF | Provider + modul quant, deterministik | `ev_fin_01`, `ev_tech_01`, `ev_dcf_01` |
| Dokumen issuer | Filing, berita, annual report, pengumuman | Dense + BM25, filter simbol/jenis/tanggal | `doc_ab12cd34ef56` |
| Teori | Definisi PER, RSI, manajemen risiko, harmonic | Qdrant + lexical fallback, filter domain | `theory_de8e744645` |

Kenapa dipisah:

- Angka butuh exactness, bukan kemiripan makna. “Laba 1,76 T” tidak boleh dicari dengan cosine similarity.
- Filing butuh struktur: halaman, section, judul, tanggal, jenis dokumen.
- Teori tidak boleh membawa angka emiten. Kalau teori dan fakta dicampur, model bisa memakai contoh angka dari teori sebagai angka emiten.
- Session memory bukan knowledge plane. Riwayat percakapan tidak boleh masuk koleksi global.

---

## 2. Alur ingestion dokumen

Kode utama:

- `src/lib/rag/idx-filings.ts` — mengambil filing/pengumuman dari scraper.
- `src/lib/rag/chunk.ts` — memotong dokumen menjadi chunk.
- `src/lib/rag/dense.ts` — menulis vektor ke Qdrant.
- `src/lib/rag/sparse.ts` — membangun indeks BM25.
- `scripts/rag-index.ts` — CLI indexing.

### 2.1 Normalisasi

Setiap dokumen dinormalisasi menjadi `SourceDocument`:

```ts
{
  id, symbol, kind, title, source, sourceUrl, publishedAt,
  periodEnd, text, pages, tables, metadata
}
```

`kind` penting karena pencarian bisa difilter: `filing`, `announcement`, `news`, `research`.

### 2.2 Chunking

Chunking bukan `slice(0, 1000)`.

1. **Deteksi heading.** Filing IDX sering memakai heading uppercase, nomor bagian, atau judul laporan keuangan. `isHeadingLine` menerima:
   - `BAB I`, `SECTION 2`, `CATATAN 45`;
   - `Laporan posisi keuangan`, `Laporan arus kas`;
   - heading uppercase yang cukup pendek.
   Tapi menolak:
   - baris tanggal seperti `30 September 2026`;
   - baris angka seperti `2.754.719`;
   - baris tabel seperti `0 0 Increase...`.
2. **Pecah per section.** Heading menjadi `section`, isi di bawahnya menjadi teks section.
3. **Window di dalam section.**
   - `maxChars = 1400`
   - `overlapChars = 200`
   - `minChars = 160`
   - tabel maksimal 40 baris.
4. **Simpan parent text.** Kalau satu section dipecah, chunk anak menyimpan `parentText` agar context assembly bisa mengambil konteks section yang lebih utuh.
5. **Metadata.** Setiap chunk membawa `symbol`, `kind`, `title`, `section`, `page`, `publishedAt`, `documentHash`, `contentHash`, `chunkType`, dan `ordinal`.

`contentHash` dipakai untuk membuat evidence ID yang stabil: `doc_<12 karakter pertama contentHash>`.

### 2.3 Index

- Dense: embedding 4096 dimensi, Qdrant collection `telaah_document_chunks`.
- Sparse: BM25 snapshot di `data/rag_index/bm25.json`.
- Index version: mtime + size file BM25, atau `RAG_INDEX_VERSION` kalau di-set.
- Rebuild penuh: `npm run rag:index -- --all --limit=20 --rebuild`.
- Rebuild subset ditolak; ini sengaja supaya indeks tidak setengah-setengah.

---

## 3. Alur retrieval dokumen

Kode utama:

- `src/lib/rag/retrieval.ts` — routing, rerank, assembly.
- `src/lib/rag/hybrid.ts` — dense + sparse + RRF.
- `src/lib/rag/document-index.ts` — searcher.
- `src/lib/rag/service.ts` — singleton dan index version.

### 3.1 Routing: kapan dokumen dipakai?

`routeDocumentQuery` memutuskan:

- Query naratif seperti “kenapa margin turun”, “risiko likuiditas”, “strategi segmen”, “prospek”, “dividen” → dokumen.
- Query yang menyebut berita/filing → filter jenis dokumen.
- Query fakta terstruktur seperti “berapa RSI”, “harga”, “PER” → tidak memakai dokumen.

Ini penting. Tidak semua pertanyaan harus masuk RAG. Kalau semua dimasukkan ke vector search, angka bisa diambil dari teks yang salah.

### 3.2 Filter

Filter yang tersedia:

- `symbol`
- `kinds` (filing, news, announcement)
- `sources`
- `periodEnd`
- `publishedFrom`, `publishedTo`

Filter simbol wajib untuk issuer document RAG. Tanpa filter, dokumen BBCA bisa muncul saat menjawab TLKM.

### 3.3 Candidate generation

```text
query
  ├─ dense: top 50
  └─ sparse BM25: top 50
        ↓
  reciprocal rank fusion (k=60)
        ↓
  top 50 kandidat
```

Kenapa hybrid:

- Dense bagus untuk parafrase dan makna.
- BM25 bagus untuk istilah exact: “margin”, “segmen”, “rights issue”, nama section.
- RRF dipakai karena skor dense dan BM25 tidak sebanding; yang dibandingkan adalah peringkat, bukan skor mentah.

### 3.4 Rerank

Setelah fusi, kandidat di-rerank dengan aturan:

```text
rerankScore =
  fusedScore
  + 0.6 * lexicalOverlap
  + phraseBonus (0.25)
  + recencyBonus (maks 0.1)
  + sectionBonus (0.15)
  + titleBonus (maks 0.1)
```

- `lexicalOverlap`: berapa banyak term query muncul di chunk.
- Term penting seperti `segmen`, `strategi`, `margin`, `risiko`, `arus kas` diberi bobot 3.
- `phraseBonus`: query utuh muncul di teks.
- `recencyBonus`: dokumen lebih baru sedikit diuntungkan.
- `sectionBonus`: section mengandung term yang relevan.
- `titleBonus`: judul dokumen mengandung term query.

Ini bukan cross-encoder. Ini heuristic yang murah dan bisa diukur. Cross-encoder masih backlog.

### 3.5 Context assembly

- Ambil maksimal 5 dokumen.
- Total maksimal 6000 karakter.
- Dedupe berdasarkan `documentId + section`.
- Sertakan `parentText` sampai 600 karakter.
- Setiap dokumen menjadi `RetrievedDocument` dengan `evidenceId`, `sourceUrl`, `publishedAt`, `section`, `page`, dan `score`.

---

## 4. Generation dan verifikasi

Kode utama:

- `src/lib/agent/synthesis-context.ts` — membangun context typed.
- `src/lib/agent/synthesizer.ts` — prompt dan JSON contract.
- `src/lib/agent/grounding.ts` — numeric/citation check.
- `src/lib/theory/mixed.ts` — jawaban campuran fakta + teori.

Alurnya:

```text
facts + documents + theory
        ↓
typed context (dengan evidence ID)
        ↓
local LLM (qwen3.5 9B)
        ↓
JSON answer + usedEvidenceIds
        ↓
verifier: numeric grounding + citation precision
        ↓
fallback kalau ada angka/sitasi yang tidak dikenal
```

Aturan penting:

- Angka harus ada di context.
- ID sitasi harus dikenal.
- Teori tidak boleh menyumbang angka emiten.
- Kalau validasi gagal, jawaban diganti fallback deterministik.

---

## 5. Sitasi: apa yang benar-benar ada

Ini bagian yang harus jujur.

### Yang ada

- `RetrievedDocument.evidenceId` = `doc_<hash>`.
- `EvidenceRecord` untuk fakta = `ev_fin_01`, `ev_tech_01`, `ev_dcf_01`, dan seterusnya.
- `TheoryChunk` = `theory_<hash>`.
- Synthesis prompt meminta `usedEvidenceIds`.
- `verifySynthesisGrounding` menghitung `citationPrecision` dan `invalidEvidenceIds`.
- Jawaban mixed QA mengembalikan `factCitations` dan `theoryCitations` terpisah.

### Yang belum ada

- Report canvas **belum menampilkan sitasi per angka**.
- Label “SUMBER: Harga Yahoo, Flow Broker + IDX, Insider IDX filings” adalah label sumber per modul, bukan sitasi untuk setiap angka.
- Jadi kalimat “setiap angka punya sitasi” terlalu kuat. Yang benar: “setiap angka punya evidence ID di backend, tetapi belum semua ditampilkan di UI”.

Contoh PTBA:

- “Pendapatan Rp 13,17 T” tidak punya tanda `[ev_fin_01]` di UI.
- “PER 5,17x” tidak punya tanda `[ev_valuation_01]`.
- “DCF base Rp 10.283” punya `ev_dcf_01` di data, tetapi kartu DCF tidak menampilkan ID itu.

Ini gap produk, bukan sekadar gap dokumentasi. Backlog berikutnya: citation UI yang menampilkan sumber per angka atau per klaim.

---

## 6. Evaluation

Kode utama:

- `src/lib/eval/documents-*`
- `scripts/eval-documents.ts`
- `docs/portfolio/evals/latest-documents-live.md`

Metrik:

- **Recall@5**: apakah dokumen yang relevan ada di 5 hasil teratas.
- **MRR**: seberapa tinggi peringkat hasil relevan pertama.
- **nDCG@5**: kualitas urutan hasil.
- **Pass rate**: apakah semua dokumen yang diwajibkan muncul.

Hasil:

| Metrik | Sebelum | Sesudah |
|---|---:|---:|
| Passed | 6/12 | 11/12 |
| Recall@5 | 50,0% | 91,7% |
| MRR | 0,500 | 0,819 |
| nDCG@5 | 0,500 | 0,844 |

Yang berubah:

1. Heading detection tidak lagi menganggap baris tanggal/tabel sebagai heading.
2. Index mencakup annual report, statements, press release, public expose, bukan hanya 10 attachment terbaru.
3. Candidate pool diperlebar dari 20 ke 50.
4. Rerank memberi bobot pada term section yang penting.
5. Index dibersihkan dan dibangun ulang dengan `--all --rebuild`.

Kegagalan yang tersisa:

- `doc-margin-bbca`: tidak ada dokumen BBCA yang mengandung kata “margin” di korpus. Ini corpus gap, bukan ranking failure.
- Jangan turunkan standar golden set untuk membuat evaluasi lulus.

---

## 7. Session dan konteks

Ini bagian yang sering disalahpahami.

- **Transcript** = riwayat percakapan yang dilihat user.
- **Active report** = laporan emiten yang sedang jadi konteks jawaban.
- **Working memory** = summary, claims, dan report aktif.

Dulu, saat simbol berubah, Telaah menghapus transcript dan display. Akibatnya riwayat hilang. Itu bukan perilaku yang diinginkan.

Perbaikan yang dilakukan:

- Transcript dan display dipertahankan.
- `activeReportId`, `summary`, dan `claims` dibersihkan saat simbol berubah.
- Setiap `SessionMessage` diberi `symbol`.
- Saat `/api/qa` membangun riwayat untuk model, hanya pesan dengan `symbol` yang sama yang dipakai.
- UI juga memotong history ke pesan setelah kartu laporan untuk emiten aktif.

Prinsipnya:

> Riwayat percakapan boleh terlihat panjang, tetapi konteks yang dikirim ke model harus sempit dan sesuai emiten aktif.

---

## 8. Keputusan desain dan alasannya

| Keputusan | Alasan | Tradeoff |
|---|---|---|
| Fakta tidak di-embed | Angka butuh exactness dan provenance | Butuh modul quant dan provider |
| Dokumen di-hybrid | Exact term dan makna sama-sama penting | Dua index yang harus dijaga |
| RRF, bukan skor mentah | Skor dense dan BM25 tidak sebanding | Kalah halus dibanding learned fusion |
| Heuristic rerank | Murah, cepat, mudah di-debug | Belum cross-encoder |
| Parent text | Chunk kecil, konteks tetap lebih utuh | Context bisa lebih besar |
| Local LLM | Biaya, privasi, kontrol | Kualitas dan latency terbatas |
| Embedding hosted | Kualitas dan kemudahan | Belum full offline |
| Deterministic fallback | Menghindari jawaban mengarang | Bisa terasa konservatif |
| Symbol filter | Mencegah dokumen emiten lain masuk | Perlu metadata yang konsisten |

---

## 9. Checklist implementasi RAG yang baik

1. Mulai dari data contract, bukan dari vector DB.
2. Pisahkan fakta, dokumen, dan teori.
3. Simpan metadata yang cukup: simbol, jenis, tanggal, section, halaman, sumber.
4. Chunk berdasarkan struktur, bukan panjang karakter saja.
5. Simpan parent text untuk context assembly.
6. Pakai hybrid retrieval: dense + sparse.
7. Gabungkan dengan RRF, bukan menjumlahkan skor mentah.
8. Rerank dan ukur hasilnya.
9. Filter per simbol/tenant; jangan biarkan retrieval lintas konteks.
10. Sitasi harus bisa ditelusuri sampai dokumen dan halaman.
11. Verifikasi angka dan sitasi sebelum jawaban keluar.
12. Evaluasi retrieval terpisah dari evaluasi generation.
13. Simpan index version dan rebuild secara eksplisit.
14. Jangan menurunkan golden set agar lulus.
15. Tulis failure analysis; corpus gap bukan alasan untuk mengubah metrik.

---

## 10. Latihan

1. Baca `src/lib/rag/retrieval.ts` dari `routeDocumentQuery` sampai `assembleDocumentContext`.
2. Jalankan:
   ```bash
   npm run rag:search -- --symbol=BBCA --query="risiko likuiditas" --limit=3
   ```
3. Buka `docs/portfolio/evals/latest-documents-live.md` dan lihat 11/12.
4. Cari satu failure, lalu jelaskan apakah itu routing, retrieval, rerank, atau corpus gap.
5. Baca `src/lib/rag/chunk.ts` dan cari satu aturan heading yang mencegah false positive.
6. Jalankan `npm run eval:docs -- --live` hanya di host dengan index dan embedding yang siap.
7. Setelah paham, coba ubah satu parameter (misalnya `maxChars`) dan ukur dampaknya. Jangan mengubah golden set.

---

## 11. Peta file

| File | Fungsi |
|---|---|
| `src/lib/rag/idx-filings.ts` | Ambil filing/pengumuman |
| `src/lib/rag/chunk.ts` | Heading detection dan chunking |
| `src/lib/rag/dense.ts` | Qdrant dense index |
| `src/lib/rag/sparse.ts` | BM25 |
| `src/lib/rag/hybrid.ts` | RRF |
| `src/lib/rag/retrieval.ts` | Routing, rerank, assembly |
| `src/lib/rag/service.ts` | Singleton dan version |
| `scripts/rag-index.ts` | CLI indexing |
| `scripts/rag-search.ts` | CLI search |
| `src/lib/agent/synthesis-context.ts` | Context typed |
| `src/lib/agent/grounding.ts` | Numeric/citation verification |
| `src/lib/eval/documents-*` | Golden set dan metrik |
| `docs/portfolio/evals/latest-documents-live.md` | Hasil evaluasi |

---

## 12. Yang masih harus diperbaiki

1. **Citation UI.** Tampilkan sumber per angka/klaim di report, bukan hanya label modul.
2. **Cross-encoder rerank.** Heuristic sekarang cukup, tapi belum optimal.
3. **BBCA MD&A corpus.** Gap 11/12 adalah masalah korpus.
4. **Unit/currency/period verifier.** Masih sebagian di prompt/eval.
5. **Full offline.** Embedding masih hosted.
6. **Session UX.** Transcript kini dipertahankan; active report, summary, dan claims tetap direset saat simbol berubah. Sudah di-deploy dan diuji dengan PTBA → BBRI dalam satu sesi.
