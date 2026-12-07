# Documentation Archive

Dokumen di folder ini **tidak menjadi acuan arsitektur saat ini**. Mereka disimpan untuk sejarah, konteks keputusan, dan riset yang sudah selesai.

Checkpoint aktif: commit `38a012e`. Untuk arsitektur yang berjalan sekarang, lihat [`../telaah-v1/TELAAH_V1_ARCHITECTURE.md`](../telaah-v1/TELAAH_V1_ARCHITECTURE.md) dan [`../telaah-v1/E2E_FLOWS.md`](../telaah-v1/E2E_FLOWS.md).

## Kategori

### `legacy-product/`

Dokumen produk dan desain dari iterasi lama:

- `prd-stitch-v3.md` — PRD/design spec lama untuk Google Stitch.
- `prd-telaah-360-v2.1.md` — PRD lama yang masih berasumsi Sectors API sebagai sumber utama.
- `design-system-v3.md` — design system lama yang tidak lagi menjadi acuan UI saat ini.
- `api-map-sectors.md` — peta API lama; bagian Sectors sudah legacy dan default provider sekarang `open-market`.

### `research/`

Riset dan audit bertanggal:

- `bsjp-backtest-2026-11-26.md`
- `bsjp-hold-research-2026-11-26.md`
- `bsjp-signal-research-2026-11-26.md`
- `harmonic-audit-2026-11-26.md`
- `sectors-api-v2-audit.md` — audit historis Sectors API v2.

Riset ini tetap relevan sebagai catatan hasil, tetapi bukan dokumentasi arsitektur aktif.

### `design/`

Desain yang belum atau tidak diimplementasikan:

- `robo-trade-design.md` — desain dan phased plan robo trade; live order tidak diimplementasikan.

### `ops/`

Panduan operasional lama:

- `deploy-vps-pm2.md` — deploy Node.js + PM2 + Nginx. Deployment aktif sekarang memakai Podman dan Cloudflare; lihat [`../DEPLOY_PODMAN_CLOUDFLARE.md`](../DEPLOY_PODMAN_CLOUDFLARE.md).

## Restore

Kalau salah satu dokumen dibutuhkan lagi sebagai dokumentasi aktif, pindahkan kembali ke lokasi yang sesuai, perbarui tautan di [`../README.md`](../README.md), dan pastikan isinya cocok dengan kode di commit saat ini.
