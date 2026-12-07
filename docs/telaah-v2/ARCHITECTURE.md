# Telaah v.2 — Architecture Delta

**Base:** Telaah v.1 (`38a012e`)  
**Branch:** `feat/telaah-v2`

Dokumen ini hanya menjelaskan perubahan arsitektur dari v.1. Untuk pipeline v.1, lihat [`../telaah-v1/TELAAH_V1_ARCHITECTURE.md`](../telaah-v1/TELAAH_V1_ARCHITECTURE.md).

---

## 1. Request lifecycle v.2

```text
POST /api/analyze
  rate limit (owner jika ada, selain itu IP)
  body size + Zod schema
  ensure signed owner cookie
  vision (jika ada gambar) → visionContext
  runAnalysis
    sanitize + guards
    exact cache (owner + dataVersion + model)
    semantic cache (owner + dataVersion)
    classifier
    registry ticker validation
    coordinator
    synthesis + grounding verifier
    report store (owner + random reportId)
  response report + reportId

POST /api/qa
  rate limit
  body size + Zod schema
  ensure owner
  reportId → server-side report store
  cross-symbol ticker guard
  prompt with untrusted JSON context
  OpenRouter
  answer
```

## 2. Yang berubah

### Owner dan report store

- Signed HttpOnly owner cookie (`telaah_owner`), HMAC dengan `OWNER_SECRET`.
- Report disimpan di `report-store` dengan TTL 24 jam, key `ownerId:reportId`.
- `/api/qa` tidak menerima report object dari client; hanya `reportId`.
- Cache exact/semantic memakai owner.

### Schema dan batas input

- `src/lib/security/api-schemas.ts` memakai Zod.
- Batas prompt 4000 karakter, gambar maksimal 4, body maksimal 12 MB.
- JSON invalid → 400, body besar → 413.

### Pipeline tunggal

- Route gambar tidak lagi punya pipeline legacy.
- Vision menghasilkan konteks, lalu `runAnalysis` yang sama menangani cache, classifier, evidence, synthesis, grounding, dan report store.

### Ticker registry

- `src/lib/market/ticker-registry.ts` memakai 962 emiten.
- Lowercase `ptba` dikenali; kata umum seperti `naik` tidak.
- QA menolak pertanyaan yang menyebut ticker lain dari report aktif.

### Grounding

- `src/lib/agent/grounding.ts` memeriksa angka dan sitasi.
- Report menyimpan `grounding` dan menambahkan limitation jika ada angka tidak ditemukan atau ID sitasi tidak dikenal.

### OpenRouter

- Timeout 45 detik.
- Satu retry untuk 429/5xx.
- Log `llm_call` berisi model, latency, dan usage.

### Security headers

- CSP dan HSTS ditambahkan.
- Health check memisahkan dependency opsional (Redis/Qdrant) dari liveness aplikasi.

## 3. Yang belum berubah

- Chat history masih di `localStorage`.
- Belum ada login/multi-tenant roles.
- Belum ada full LLM golden set.
- Semantic cache masih memakai threshold 0.88.
- Belum ada citation UI per angka.
- Belum ada model lokal/offline.

Lihat [`RESIDUAL.md`](./RESIDUAL.md).
