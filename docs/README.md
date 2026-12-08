# Telaah Documentation Index

**Telaah v.1 code checkpoint:** `38a012e` — Bypass report cache when a newer period override exists  
**Last documentation pass:** 2026-12-07

Dokumen di repo ini harus sesuai dengan kode Telaah v.1 yang benar-benar berjalan. Checkpoint ini adalah versi sebelum server session, document RAG, theory RAG, sitasi per angka, verifier, DCF, dan model lokal. Dokumen tentang fitur-fitur itu tidak boleh dianggap sebagai arsitektur saat ini.

## Start here

| Dokumen | Isi |
|---|---|
| [`telaah-v1/TELAAH_V1_ARCHITECTURE.md`](./telaah-v1/TELAAH_V1_ARCHITECTURE.md) | Checkpoint arsitektur Telaah v.1: topologi, route, pipeline, data contract, storage, failure, testing, deployment |
| [`telaah-v1/E2E_FLOWS.md`](./telaah-v1/E2E_FLOWS.md) | Detail per alur end-to-end: ticker detection, analisis teks, narasi, QA, comparison, gambar, cache, provider gagal |
| [`telaah-v1/AUDIT.md`](./telaah-v1/AUDIT.md) | Audit Telaah v.1 terhadap best practices: security, grounding, data integrity, cache, API, observability |
| [`telaah-v2/ARCHITECTURE.md`](./telaah-v2/ARCHITECTURE.md) | Delta arsitektur Telaah v.2 |
| [`telaah-v2/AUTH.md`](./telaah-v2/AUTH.md) | Setup Google OAuth2, allowlist, session, owner isolation |
| [`telaah-v2/CHANGELOG.md`](./telaah-v2/CHANGELOG.md) | Remediasi audit v.1 dan perubahan Telaah v.2 |
| [`telaah-v2/OPS.md`](./telaah-v2/OPS.md) | Health, dashboard, autostart, backup, dan revocation |
| [`telaah-v2/RESIDUAL.md`](./telaah-v2/RESIDUAL.md) | Risiko dan pekerjaan yang masih tersisa di v.2 |
| [`telaah-v2/TELAAH_V1_VS_V2_DEV.html`](./telaah-v2/TELAAH_V1_VS_V2_DEV.html) | Deck dev versi detail: as-is v1, gap, dan perbaikan v2 (16 slide, interaktif) |
| [`telaah-v2/TELAAH_V1_VS_V2_DEV.pptx`](./telaah-v2/TELAAH_V1_VS_V2_DEV.pptx) | Deck ringkas 8 slide: analisa v1 → v2 dan perbaikan fitur, dengan speaker notes |
| [`../README.md`](../README.md) | Produk, fitur, quickstart, environment, route utama |
| [`../TODO.md`](../TODO.md) | Task tracker operasional |

## Current product and operations

| Dokumen | Isi |
|---|---|
| [`PRODUCTION_TERMINAL.md`](./PRODUCTION_TERMINAL.md) | Rencana terminal produksi dan prioritas produk |
| [`PHASE2_IDX_SCRAPER.md`](./PHASE2_IDX_SCRAPER.md) | Scraper IDX, foreign flow, insider filing, batasan data |
| [`TELEGRAM_HARMONIC_BRIEF.md`](./TELEGRAM_HARMONIC_BRIEF.md) | Bot Telegram dan brief harmonic |
| [`ALERTS.md`](./ALERTS.md) | Alert rules, watchlist, bandar alerts |
| [`BSJP_DAILY.md`](./BSJP_DAILY.md) | Spesifikasi strategi BSJP |
| [`BSJP_PAPER.md`](./BSJP_PAPER.md) | Paper trading BSJP |
| [`HARMONIC_LEARNING_LOOP.md`](./HARMONIC_LEARNING_LOOP.md) | Evaluasi dan pembelajaran harmonic |
| [`CLOUDFLARE_ACCESS.md`](./CLOUDFLARE_ACCESS.md) | Cloudflare Access |
| [`DEPLOY_PODMAN_CLOUDFLARE.md`](./DEPLOY_PODMAN_CLOUDFLARE.md) | Deployment Podman + Cloudflare |
| [`Telaah-360-Deck.pptx`](./Telaah-360-Deck.pptx) | Deck produk |

## Design and implementation history

Dokumen di `docs/superpowers/` adalah spesifikasi dan implementation plan untuk fitur yang sudah ada. Mereka berguna untuk memahami keputusan desain, tetapi bukan pengganti checkpoint Telaah v.1.

- [`superpowers/specs/`](./superpowers/specs/) — desain UI, semantic cache, open-market provider, Telegram brief.
- [`superpowers/plans/`](./superpowers/plans/) — rencana implementasi fitur-fitur tersebut.

## Archive

Dokumen yang sudah tidak menjadi acuan arsitektur saat ini dipindahkan ke [`archive/`](./archive/README.md). Ini termasuk PRD/design lama, audit Sectors API, riset BSJP bertanggal, audit harmonic, desain robo trade, dan panduan deploy VPS lama.

## Documentation rules

1. Setiap dokumen arsitektur harus menyebut commit yang berlaku.
2. Jangan mencampur dokumentasi fitur yang belum ada di kode ke dalam dokumen Telaah v.1.
3. Jika sebuah fitur dihapus atau di-rollback, pindahkan dokumennya ke `docs/archive/`, bukan dibiarkan sebagai dokumentasi aktif.
4. Perbarui `TELAAH_V1_ARCHITECTURE.md` dan `E2E_FLOWS.md` sebelum menambah dokumen baru.
5. Jangan mengklaim sitasi, RAG, session server, verifier, atau model lokal kalau kodenya belum ada.
