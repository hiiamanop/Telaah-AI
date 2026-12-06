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

- [ ] Tighten numbered-heading detection.
- [ ] Reject dates, numeric table rows, and short acronym pairs.
- [ ] Add positive/negative tests.
- [ ] Inspect the BBCA filing heading count before/after.

### Task 2: Index selection

- [ ] Add `isIndexableAnnouncement` and `announcementPriority`.
- [ ] Filter and sort candidates before `--limit`.
- [ ] Raise default `--limit` to 30.
- [ ] Add adapter tests.

### Task 3: Clean rebuild

- [ ] Add `deleteCollection` to `QdrantDocumentStore`.
- [ ] Make `--rebuild` delete the dense collection.
- [ ] Rebuild sparse+dense for BBCA, TLKM, BUMI, GOTO, ADRO.
- [ ] Verify collection count and per-symbol chunks.

### Task 4: Evaluate and tune

- [ ] Run live document eval; target >=10/12.
- [ ] Inspect per-question retrieved sections.
- [ ] Add ranking changes only if the corrected corpus is insufficient.
- [ ] Document the BBCA margin corpus gap.

### Task 5: Verification and docs

- [ ] `npm test`, `tsc`, `lint`, `build`.
- [ ] Commit `latest-documents-live.*`.
- [ ] Update architecture, master plan, progress, and eval README.
- [ ] Fresh review/PR.

### Deferred

- Full annual report/MD&A ingestion.
- Cross-encoder reranker.
- Embedding model change.
- More symbols beyond the five evaluated.
