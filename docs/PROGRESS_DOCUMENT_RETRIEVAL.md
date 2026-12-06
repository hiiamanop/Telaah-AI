# Document Retrieval Quality Progress

**Last updated:** 2026-12-06  
**Branch:** `feat/document-retrieval-quality`  
**Status:** 11/12 live retrieval; merged in PR #29. The remaining BBCA margin question is a corpus gap, not a ranking failure.

## Source of truth

- Spec: `docs/superpowers/specs/2026-12-06-document-retrieval-quality-design.md`
- Plan: `docs/superpowers/plans/2026-12-06-document-retrieval-quality.md`
- Report: `docs/portfolio/evals/latest-documents-live.md`
- Runtime reference: `docs/ARCHITECTURE.md`
- Master plan: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Baseline

| Metric | Before | After |
|---|---|---|
| Passed | 6/12 | 11/12 |
| Recall@5 | 50.0% | 91.7% |
| MRR | 0.500 | 0.819 |
| nDCG@5 | 0.500 | 0.844 |

## Root causes

1. **Heading detection treated table rows as sections.** A 74-page BBCA filing produced 701 headings (`30 September 2026`, `0 0 Increase...`, `1 PT Bank`), collapsing the statement into 162 `Ringkasan` chunks.
2. **The index only covered the 10 newest attachments.** BBCA had 5 documents, TLKM 3, BUMI 3; annual reports, public-expose materials, press releases, and news explanations were missing.
3. **Candidate fusion was too narrow.** `retrieveDocuments` reranked only 20 fused candidates, so sparse-only section matches fell out before reranking.
4. **Generic query words beat section words.** Without term weighting, `kinerja`/`usaha` in press releases outranked `segmen`/`strategi` in statements and annual reports.

## Changes

- [x] Numbered headings require punctuation; dates, numeric table rows, short acronyms, and long note references are rejected.
- [x] Real statement headings (`Laporan posisi keuangan`, `Laporan arus kas`, `Catatan 45.`) are retained.
- [x] Index filtering skips monthly registration, ownership, buyback, lost-share, advertising proof, report schedules, and administrative changes.
- [x] Index priority orders annual/sustainability reports, statements, press releases/news, public expose, material info, then dividends/RUPS.
- [x] Default document limit raised from 10 to 30; the clean rebuild used 20 per symbol.
- [x] `--rebuild` requires `--all`, deletes the dense collection once, and aborts on delete failure or an empty scrape.
- [x] Candidate pool widened from 20 to 50 before reranking.
- [x] Embedding client retries 429/5xx; a rebuild aborts on skipped dense vectors.
- [x] Rerank weights high-signal section terms (`segmen`, `strategi`, `prospek`, `margin`, `tata kelola`, `risiko`, `arus kas`, `ekuitas`, etc.).
- [x] Tests for heading false positives, index selection/priority, collection deletion, weighted rerank, and candidate width.

## Index state

- Symbols: BBCA, TLKM, BUMI, GOTO, ADRO.
- 20 documents per symbol; **5,871 chunks** in BM25 and Qdrant.
- Dense collection: `telaah_document_chunks`, rebuilt clean.
- Sparse snapshot: `data/rag_index/bm25.json`.
- Live report records git SHA, index version, collection, chunk count, and the retrieved top-5 for failures.
- Rebuild command: `npm run rag:index -- --all --limit=20 --rebuild` (a subset or single-symbol `--rebuild` is refused). Verified end-to-end at `f4fad4e`: 100 documents, 5,871 chunks, 5,871 dense, 0 skipped.
- Corpus check: `grep -i margin` over the BBCA BM25 chunks returns 0 matches; full MD&A is not in the attachment set.

## Remaining gap

`doc-margin-bbca` still fails. No indexed BBCA attachment contains the word `margin`; the scraper exposes a 20-page annual/sustainability summary and interim statements, not the full annual-report MD&A. This is a **corpus coverage gap**. Do not weaken the golden set to make it pass.

Next options:

1. ingest the full annual report/MD&A from an IDX e-report or issuer IR source;
2. add a dedicated news/article source that covers management commentary;
3. keep the question as an explicit abstention/limitation case.

## Verification

| Check | Result |
|---|---|
| `npm test` | 545 passing / 96 files |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors; existing warnings only |
| `npm run build` | succeeds |
| Live document eval | 11/12, Recall@5 91.7%, MRR 0.819, nDCG@5 0.844 |
| Offline fixture eval | 12/12 (unchanged) |

## Next

1. Mixed theory + issuer facts.
2. Full annual-report ingestion for the margin gap.
3. Durable session history and object storage.
4. Full annual-report ingestion for the margin gap.
