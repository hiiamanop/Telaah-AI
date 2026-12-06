# Telaah Evaluation Deck

**Judul:** Dari jawaban yang terdengar benar menjadi riset yang bisa dibuktikan  
**Format:** 16:9, 15 slides, 20–25 menit  
**Audiens:** reviewer portofolio AI engineering, hiring manager, atau audience teknis  
**Sumber:** `docs/AI_ENGINEER_PORTFOLIO.md`, `docs/ARCHITECTURE.md`, `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`, `docs/DEMO_READINESS.md`

---

## Slide 1 — Title

**Kicker:** TELAAH EVALUATION · 2026

**Title:** Dari jawaban yang terdengar benar menjadi riset yang bisa dibuktikan.

**Subtitle:** Evaluasi Telaah v1, alasan redesign, dan kontrak arsitektur yang dipilih.

**Visual:** tiga kartu vertikal: FACTS (harga, laporan, flow, quant), DOCUMENTS (filing, berita, annual report), THEORY (fundamental, technical, risk).

**Speaker notes:**
Deck ini bukan demo fitur. Ini evaluasi mengapa Telaah v1 belum cukup untuk riset bernilai tinggi, apa yang sengaja diubah, dan bagaimana perubahan itu dibuktikan. Saya akan jujur soal v1, tradeoff, dan hal yang masih belum selesai.

---

## Slide 2 — The uncomfortable finding

**Kicker:** 01 · THE FINDING

**Title:** V1 menjual trust. Sistemnya belum bisa membuktikan trust.

**Left — YANG DIKLAIM:**
- "Tidak ada angka yang dikarang."
- "Setiap angka membawa sumber, timestamp, dan limitation."
- "Jejak bukti" ada di setiap laporan.

**Right — YANG BISA DIBUKTIKAN:**
- Golden set: belum ada.
- Citation verifier: belum ada.
- Typed context: belum ada.
- Document RAG: belum ada.
- Honest unavailable states: sudah ada.
- Structured facts + quant: sudah ada.

**Bottom callout:** Trust bukan fitur UI. Trust adalah mekanisme yang bisa diuji.

**Speaker notes:**
V1 tidak berbohong dengan sengaja. Timnya memang ingin transparan. Masalahnya, klaim trust tidak punya mekanisme di belakangnya. Tidak ada golden set, tidak ada verifier, dan context yang sampai ke model terlalu tipis. Di slide berikutnya saya bedah arsitekturnya.

---

## Slide 3 — What v1 actually was

**Kicker:** 02 · V1 ARCHITECTURE

**Title:** Monolit yang kuat di data, tipis di konteks.

**Diagram:**
`Yahoo / IDX / PDF → provider + quant → thin prompt → hosted LLM → answer`
`Qdrant semantic cache + harmonic KB` di samping; `client history` di ujung.

**Callouts:**
- **Kuat:** 962 simbol, provider abstraction, quant module, honest partial states.
- **Tipis:** context berupa ringkasan tangan; valuation, peers, corporate actions, deret kuartalan banyak yang tidak masuk prompt.
- **Buta:** tidak ada evaluation harness; kualitas tidak bisa dibandingkan antar-perubahan.

**Speaker notes:**
V1 sudah punya fondasi yang serius: data terstruktur, quant, caching, security, deployment. Yang belum ada adalah control plane untuk AI: context contract, verifier, dan evaluasi. Jadi ini bukan cerita "produk jelek", tapi cerita sistem AI yang belum bisa membuktikan kualitasnya.

---

## Slide 4 — Six failure modes

**Kicker:** 03 · FAILURE MODES

**Title:** Enam kegagalan yang terlihat seperti fitur.

1. **Retrieval ≠ context** — data diambil, tetapi field penting tidak sampai ke prompt.
2. **Plane collapse** — fakta, dokumen, dan teori berpotensi tercampur dalam satu kolam teks.
3. **Citation as claim** — sitasi ditulis, tetapi tidak diverifikasi terhadap evidence.
4. **No golden set** — kualitas tidak bisa diukur; improvement hanya opini.
5. **Isolation gap** — session dan cache belum punya batas owner/session yang tegas.
6. **Hosted dependency** — biaya, latency, privacy, dan vendor risk belum dikendalikan.

**Speaker notes:**
Dua tambahan yang tidak masuk kartu: claim-evidence mapping masih heuristic, dan vector database dipakai untuk semantic cache, bukan document retrieval. Enam ini yang paling berdampak ke kepercayaan jawaban.

---

## Slide 5 — Why it matters

**Kicker:** 04 · DOMAIN

**Title:** Di riset saham, jawaban yang salah terdengar sama yakinnya.

- **Salah angka** — laba, DER, FCF, PER; satu angka salah bisa mengubah kesimpulan.
- **Salah periode** — Q2 3M vs H1 kumulatif; perbedaan yang sering tidak terlihat.
- **Data bolong** — provider lag, PDF scan, token Stockbit kedaluwarsa.
- **Saran investasi** — model harus menolak, bukan mengarang target harga.

**Bottom quote:** High-stakes domain + probabilistic model = evidence, not confidence.

**Speaker notes:**
Ini alasan domainnya penting. Di chatbot biasa, jawaban salah masih bisa ditoleransi. Di riset saham, angka salah dan periode salah bisa menghasilkan keputusan modal yang salah. Karena itu kita butuh provenance, verifikasi, dan refusal.

---

## Slide 6 — The purpose

**Kicker:** 05 · PURPOSE

**Title:** Bukan menambah fitur. Menutup tiga loop.

1. **CONTEXT LOOP** — setiap fakta yang relevan sampai ke model; tidak ada konteks yang bocor antar-sesi.
2. **VERIFICATION LOOP** — setiap angka, unit, periode, dan sitasi diperiksa; gagal → fallback deterministik.
3. **LEARNING LOOP** — setiap perubahan diukur dengan golden set; bukan opini.

**Bottom statement:** Tujuan: Telaah yang auditable, measurable, dan local-first.

**Speaker notes:**
Purpose-nya bukan "bikin aplikasi lebih canggih". Purpose-nya adalah membuat sistem yang bisa diaudit. Auditable artinya setiap angka punya jejak. Measurable artinya kita tahu apakah perubahan benar-benar membaik. Local-first artinya biaya, latency, dan privasi lebih terkendali.

---

## Slide 7 — Design choice 1: three planes

**Kicker:** 06 · DESIGN CONTRACT

**Title:** Tiga plane, satu session memory—tidak pernah satu kolam.

| Plane | Isi | Storage + retrieval | Citation |
|---|---|---|---|
| Facts | harga, financials, flow, DCF | provider + quant, deterministik | `ev_` |
| Documents | filing, berita, annual report | Qdrant + BM25, hybrid RRF | `doc_` |
| Theory | konsep, framework, indikator | Qdrant + lexical, domain filter | `theory_` |
| Session | history, active report | Redis, context engine only | never global |

**Bottom:** Numbers stay structured. Narrative is retrieved. Theory is retrieved separately.

**Speaker notes:**
Ini keputusan arsitektur paling penting. Harga dan laba tidak boleh masuk vector database sebagai teks. Filing butuh sitasi halaman/section. Teori tidak boleh membawa angka emiten. Session memory tidak boleh masuk koleksi global. Pemisahan ini yang membuat sitasi dan validasi mungkin.

---

## Slide 8 — Design choice 2: context engine

**Kicker:** 07 · CONTEXT ENGINE

**Title:** Browser adalah view. Server yang memegang konteks.

**Flow:** Request → Guard → Session → Router → 3 planes → Typed context → Local LLM → Verifier → Session update.

**Isolation card:**
- owner/session scoped
- CAS untuk multi-key writes
- display dipisah dari transcript
- fail closed kalau session store bermasalah

**Cache key card:**
`exact:{sessionId}:{mode}:{symbol}:{contextHash}:{dataVersion}:{theoryVersion}:{documentVersion}`

**Speaker notes:**
Di v1, history masih client-side. Sekarang server yang memegang session, active report, dan display. Cache harus scoped supaya output satu sesi tidak pernah muncul di sesi lain. Ini dibuktikan dengan eval context isolation 13/13 offline dan 5/5 live.

---

## Slide 9 — Design choice 3: verification

**Kicker:** 08 · VERIFICATION

**Title:** Fallback adalah fitur, bukan kegagalan.

**Left — verifier stack:**
- numeric grounding
- citation precision
- advice/refusal guard
- deterministic fallback

**Right — DCF example:**
- ANTM: `available`, base Rp 4.584/saham, basis FCF disetahunkan ×4 dengan warning.
- BBCA: `unavailable` — bank; tidak ada skenario.
- Tidak ada nilai intrinsik yang dikarang.

**Bottom:** Unknown citation, ungrounded number, atau advice → deterministic fallback.

**Speaker notes:**
Contoh DCF bagus karena di sini sistem berani mengatakan tidak tersedia. BBCA adalah bank; DCF FCFF tidak cocok. Guard-nya sempat gagal karena Yahoo tidak mengirim sector, jadi kita tambahkan issuer-name guard. Ini contoh failure analysis yang nyata, bukan teori.

---

## Slide 10 — Design choice 4: evaluation

**Kicker:** 09 · EVALUATION

**Title:** Lima suite, satu pertanyaan: apakah sistemnya membaik?

| Suite | Metrik utama | Hasil |
|---|---|---|
| Analysis | route, context, grounding | 30–33/37 |
| Documents | Recall@5, MRR, nDCG@5 | 11/12; 91,7%; 0,819; 0,844 |
| Theory | route, retrieval, citation, safety | 27/27 |
| Mixed | route, fact, citation, safety | 12/12; 0 fallback |
| Context | owner/session/cache isolation | 13/13 + 5/5 |

**Bottom:** Golden set tidak boleh dilemahkan untuk membuat evaluasi lulus.

**Speaker notes:**
Yang penting bukan angka 12/12, tapi metodologinya. Mixed live memakai fact plane fixture, jadi yang diukur adalah perilaku jawaban, bukan retrieval fakta end-to-end. Document 11/12 karena korpus BBCA MD&A belum lengkap. Kita sebut caveat ini, bukan menyembunyikannya.

---

## Slide 11 — Purpose → contract → evidence

**Kicker:** 10 · DESIGN DETAIL

**Title:** Setiap tujuan punya kontrak dan bukti.

| Purpose | Design contract | Evidence |
|---|---|---|
| Traceable numbers | fact plane + `ev_` + numeric grounding | analysis; mixed |
| Theory ≠ facts | separate corpus + strict validator | theory 27/27; mixed 12/12 |
| No session leakage | server store + CAS + scoped cache | context 13/13 + 5/5 |
| Honest failure | unavailable + deterministic fallback | DCF bank guard |
| Local / private | Ollama 9B Q4 16k | 100% GPU |
| Measurable | 5 eval suites | committed reports |

**Speaker notes:**
Ini inti "detail rancangan purpose". Setiap tujuan harus punya kontrak desain dan bukti. Kalau tidak ada buktinya, itu masih aspirasi, bukan arsitektur.

---

## Slide 12 — Before/after

**Kicker:** 11 · EVIDENCE

**Title:** V1 → existing: dari 205 test tanpa eval menjadi 582 test dengan lima suite.

**V1:**
- 205 test / 51 file
- tanpa evaluation harness
- tanpa document RAG
- thin context
- hosted model
- client-side history
- citation sebagai klaim
- tanpa DCF

**Existing:**
- 582 test / 99 file
- 5 evaluation suite
- 5.871 chunk dokumen
- typed context
- local 9B 16k
- server-owned session
- verifier + fallback
- DCF + bank guard

**Bottom:** Bukan lebih banyak fitur—lebih banyak bukti.

**Speaker notes:**
Ini bukan perbandingan fitur. Ini perbandingan kemampuan membuktikan. Test count naik, tapi yang lebih penting: ada lima suite yang mengukur retrieval, grounding, sitasi, safety, dan isolasi.

---

## Slide 13 — Tradeoffs

**Kicker:** 12 · TRADEOFFS

**Title:** Yang sengaja belum kami lakukan.

- **Hosted embeddings** → belum full offline.
- **Single-owner** → belum multi-tenant.
- **No fine-tuning** → masih base model.
- **Fixed DCF assumptions** → scenario, bukan target harga.
- **BBCA MD&A gap** → document 11/12.
- **Manual Stockbit** → token expires, refresh manual.

**Bottom:** Scope discipline: demo path first, backlog explicit.

**Speaker notes:**
Portofolio yang kredibel justru menyebut batasannya. Kita belum full offline karena embedding masih hosted. Belum multi-tenant. Belum fine-tuning. DCF-nya fixed-assumption, bukan WACC. Semua ini sengaja dicatat sebagai backlog, bukan disembunyikan.

---

## Slide 14 — Backlog

**Kicker:** 13 · NEXT

**Title:** Backlog yang menaikkan kredibilitas, bukan sekadar fitur.

**P0 — trust**
- deterministic unit/period/currency verifier
- case study, ADR, postmortem
- eval dashboard
- demo video + reproducible quickstart

**P1 — quality**
- BBCA MD&A corpus + cross-encoder
- citation UI for facts/theory
- historical valuation snapshots
- binary/object storage

**P2 — scale**
- fine-tuning QLoRA
- multi-user auth/tenant
- ops hardening (systemd, auto-start, backup)

**Timeline:** now → 2 weeks → 6 weeks → 3 months

**Speaker notes:**
Urutannya sengaja: verifikasi dan narrative dulu, baru retrieval quality, baru fine-tuning. Fine-tuning sebelum verifier stabil hanya akan mengukur model yang salah.

---

## Slide 15 — Closing

**Kicker:** 14 · CLOSING

**Title:** V1 answered questions. Existing proves answers. To-be automates the proof.

**Three chips:**
- 3 planes
- 5 eval suites
- fail-closed on missing inputs

**Bottom quote:** The gap was not more features. It was evidence of rigor.

**Footer:** Telaah 360 · Portofolio AI engineering · 2026

**Speaker notes:**
Kalau audience hanya mengingat satu hal: v1 sudah bisa menjawab, tapi belum bisa membuktikan. Existing sudah bisa membuktikan di beberapa area. To-be akan membuat pembuktian itu otomatis, terukur, dan bisa diulang. Itulah bedanya demo dengan sistem engineering.
