# Document Evaluation Report

Generated: 2026-12-06T14:04:33.711Z

Top-k: 5


## Provenance

| Field | Value |
|---|---|
| Mode | live |
| Git | e3c727c |
| Index | rag-mxbwxc8p-cctkk |
| Collection | telaah_document_chunks |
| Chunks | 5871 |

## Summary

| Metric | Value |
|---|---|
| Questions | 12 |
| Passed | 11 |
| Pass rate | 91.7% |
| Recall@5 | 91.7% |
| MRR | 0.819 |
| nDCG@5 | 0.844 |
| Evidence coverage | 100.0% |
| Citation precision | n/a |
| Citation recall | n/a |
| Numeric grounding | n/a |
| Total latency | 10280 ms |

## By category

| Category | Total | Passed | Pass rate | Recall@5 | MRR | nDCG@5 |
|---|---|---|---|---|---|---|
| cash_flow | 1 | 1 | 100.0% | 100.0% | 1.000 | 1.000 |
| corporate_action | 1 | 1 | 100.0% | 100.0% | 1.000 | 1.000 |
| equity | 1 | 1 | 100.0% | 100.0% | 1.000 | 1.000 |
| filing | 1 | 1 | 100.0% | 100.0% | 0.333 | 0.500 |
| governance | 1 | 1 | 100.0% | 100.0% | 1.000 | 1.000 |
| news | 2 | 2 | 100.0% | 100.0% | 1.000 | 1.000 |
| performance | 2 | 1 | 50.0% | 50.0% | 0.250 | 0.315 |
| risk | 1 | 1 | 100.0% | 100.0% | 1.000 | 1.000 |
| segment | 1 | 1 | 100.0% | 100.0% | 1.000 | 1.000 |
| strategy | 1 | 1 | 100.0% | 100.0% | 1.000 | 1.000 |

## Failures

### doc-margin-bbca (performance)

- recall@5 0.0% < 100.0%

Retrieved:
- [announcement] Laporan Hasil Public Expose - Tahunan · BBCA (score 0.235, no match)
- [news] Penjelasan atas Pemberitaan Media Massa · BBCA (score 0.177, no match)
- [news] Penyampaian Press Release terkait Informasi Ringkasan Kinerja Keuangan Kuartal III Tahun 2026 (unaudited) PT Bank Central Asia Tbk ("Perseroan") · BBCA (score 0.177, no match)
- [announcement] Jadwal Dividen Tunai Interim · BBCA (score 0.175, no match)
- [announcement] Jadwal Dividen Tunai Interim · Perseroan melaporkan hal-hal berikut  (score 0.174, no match)
