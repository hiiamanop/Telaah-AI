# Document Retrieval Quality Design Spec

**Date:** 2026-12-06  
**Status:** RAG quality slice  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Raise live document retrieval from 6/12 by fixing chunk boundaries, indexing the documents that actually contain narrative evidence, and ranking those chunks correctly. Retrieval quality is measured by the existing 12-question golden set at `k=5`.

## 2. Baseline

- Passed 6/12, Recall@5 50%, MRR 0.500, nDCG@5 0.500.
- Failing: BBCA margin, BBCA governance, BBCA segment, TLKM strategy, BUMI news ×2.
- Corpus: 2,529 chunks from only 16 documents across five symbols; the most recent financial statement dominates.
- Chunking: one BBCA filing produced 701 headings, including table rows such as `30 September 2026`, `0 0 Increase (decrease) in`, and `1 PT Bank`. A single `Ringkasan` section absorbed most of the statement.
- Coverage: BBCA has no `margin` text in any indexed attachment; the full annual-report MD&A is not available from the scraper. This is a data gap, not a ranking gap.

## 3. Scope

### 3.1 Heading detection

- Numbered headings require punctuation (`1.2`, `1.`) instead of a bare number.
- Lines starting with two numeric cells, dates, currency fragments, or repeated short acronyms are not headings.
- All-caps headings require at least one word of four or more letters.
- Keep common Indonesian/English headings, markdown headings, and `BAB`/`CATATAN` prefixes.

### 3.2 Index selection

- Skip low-value announcements: monthly share registration, ownership changes, buyback transfers, lost shares, proof-of-advertising, bond listing/repayment notices, leadership/committee changes, and financial-report schedules.
- Keep and prioritise: annual/sustainability reports, financial statements, press releases, news explanations, public-expose materials/results, material information, acquisitions/divestitures, dividends, and RUPS results.
- Rank candidates by title priority, then recency, before applying `--limit`.
- Raise the default document limit from 10 to 30.

### 3.3 Rebuild

- `--rebuild` requires `--all`, fetches/chunks all symbols before deleting, deletes the dense collection once, and aborts if deletion fails, a symbol yields no chunks, or any dense vector is skipped after retries.
- Rebuild the sparse snapshot and dense collection from a clean state for the five covered symbols with `--all --limit=20 --rebuild`.

### 3.4 Ranking

- Keep hybrid RRF + lexical rerank.
- Verify whether the corrected sections and broader corpus are sufficient before adding more ranking features.
- Prefer no new dependency.

## 4. Out of scope

- Acquiring the full BBCA annual report/MD&A outside the IDX announcement API.
- Changing the embedding model.
- LLM answer synthesis quality.
- New golden-set questions.

## 5. Acceptance

- Live document eval improves from 6/12 to at least 10/12 at `k=5`.
- BBCA governance, BBCA segment, TLKM strategy, and BUMI news pass.
- BBCA margin remains a documented corpus gap unless a source appears.
- Chunking tests prove table rows, dates, and numeric rows are not headings.
- Index-selection tests prove low-value announcements are skipped and high-value documents are ordered first.
- Full suite, tsc, lint, build pass.
- Committed `latest-documents-live.*` report and updated architecture/plan/progress docs.
