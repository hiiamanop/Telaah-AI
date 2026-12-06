# Document Retrieval Quality Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Raise live document retrieval from 6/12 by fixing chunk headings and indexing the right documents.

**Spec:** `docs/superpowers/specs/2026-12-06-document-retrieval-quality-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Keep the existing 12-question golden set unchanged.
- Do not fabricate missing evidence; document corpus gaps.
- Rebuild derived index data only; do not touch issuer documents or Qdrant theory data.

### Task 1: Heading detection

- [x] Tighten numbered-heading detection.
- [x] Reject dates, numeric table rows, and short acronym pairs.
- [x] Add positive/negative tests.
- [x] Inspect the BBCA filing heading count before/after.

### Task 2: Index selection

- [x] Add `isIndexableAnnouncement` and `announcementPriority`.
- [x] Filter and sort candidates before `--limit`.
- [x] Raise default `--limit` to 30.
- [x] Add adapter tests.

### Task 3: Clean rebuild

- [x] Add `deleteCollection` to `QdrantDocumentStore`.
- [x] Make `--rebuild` require `--all`, prepare all chunks before deleting, and abort on failure, empty output, or skipped dense vectors.
- [x] Rebuild sparse+dense for BBCA, TLKM, BUMI, GOTO, ADRO.
- [x] Verify collection count and per-symbol chunks.

### Task 4: Evaluate and tune

- [x] Run live document eval; target >=10/12.
- [x] Inspect per-question retrieved sections.
- [x] Add ranking changes only if the corrected corpus is insufficient.
- [x] Document the BBCA margin corpus gap.

### Task 5: Verification and docs

- [x] `npm test`, `tsc`, `lint`, `build`.
- [x] Commit `latest-documents-live.*`.
- [x] Update architecture, master plan, progress, and eval README.
- [ ] Fresh review/PR.

### Deferred

- Full annual report/MD&A ingestion.
- Cross-encoder reranker.
- Embedding model change.
- More symbols beyond the five evaluated.
