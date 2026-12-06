# Analysis Cache Scoping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Scope report cache keys and Qdrant report-cache entries to the owner conversation when a session is present.

**Spec:** `docs/superpowers/specs/2026-12-06-analysis-cache-scoping-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Session-agnostic callers keep global cache.
- No session report content in Qdrant payload beyond the report cache contract.
- Existing TTL/version behavior remains.

### Task 1: Exact key scoping

- [x] Add `sessionId` to `AnalysisInput`.
- [x] Export and test `exactTerminalKey`.
- [x] Include `sessionId` (or `global`) in the key hash.
- [x] Pass `sessionId` from `/api/analyze` to `runAnalysis`.

### Task 2: Qdrant scoping

- [x] Add `sessionId` to `VectorCachePayload`.
- [x] Add session filter to semantic search.
- [x] Add session payload field and keyword index.
- [x] Pass session through analysis and image cache calls.
- [x] Add filter/payload tests.

### Task 3: Docs and verification

- [x] Update spec/master plan/tracker.
- [x] Full suite, tsc, lint, build.
- [ ] Fresh review/PR.

### Deferred

- CAS/concurrency.
- Full UI migration.
