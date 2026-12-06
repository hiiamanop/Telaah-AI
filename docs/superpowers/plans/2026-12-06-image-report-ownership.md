# Image Analysis Report Ownership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Route image-analysis reports through `persistActiveReport` so `/api/qa` can use the session-owned report.

**Spec:** `docs/superpowers/specs/2026-12-06-image-report-ownership-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Reuse `persistActiveReport`; do not duplicate report/session logic.
- Preserve `fromVectorCache`, `cacheScore`, and `cacheDate` metadata.
- No changes to vision extraction, synthesis, or conversational branches.

### Task 1: Route changes

- [x] Return the final image report through `persistActiveReport`.
- [x] Return the early semantic-cache hit through `persistActiveReport`.
- [x] Return the post-classification semantic-cache hit through `persistActiveReport`.
- [x] Remove the unused `getTodayWIB` import.

### Task 2: Tests

- [x] Add image-route test for the final synthesized report.
- [x] Add image-route test for a cache-hit report.
- [x] Assert `sessionId`, owner cookie, active symbol, active report id, and stored report.
- [x] Run focused tests.

### Task 3: Docs and verification

- [x] Update tracker, master plan, and architecture status.
- [x] Run full suite, tsc, lint, build.
- [x] Fresh review/PR (merged #19).

### Deferred

- Full UI migration.
- Client report fallback removal.
- Report blob cleanup on conflict.
