# Active Report Ownership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Slice steps are TDD-driven.

**Goal:** Store the active issuer report in the server session and make `/api/qa` load it instead of trusting the client report.

**Architecture:** Add an owner/session report cache, extend `SessionContext` with `activeReportId`, persist reports from `/api/analyze`, resolve them in `/api/qa`, and send `sessionId` from the UI. Cache scoping and CAS remain follow-ups.

**Tech Stack:** TypeScript, existing Redis/memory cache adapter, Next.js route handlers, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-active-report-ownership-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Report key: `session-report:{ownerId}:{sessionId}`.
- Report TTL: 7 days.
- Owner/session mismatch fails closed.
- Client report is compatibility fallback only.
- No global vector-cache writes in this slice.
- No secrets/report payloads in logs.

## Review Focus

1. `/api/qa` works without a client report when the session has one.
2. Another owner cannot read the session report.
3. Client report cannot override an existing session report of the same symbol.
4. Symbol switch resets history and binds the new report.
5. Missing/invalid report still returns 400.
6. Existing theory and issuer QA paths remain green.
7. `/api/analyze` sets owner cookie/session report on report results.

---

### Task 1: Session report store

**Files:**
- Create: `src/lib/session/report.ts`
- Modify: `src/lib/session/types.ts`
- Modify: `src/lib/session/store.ts`
- Test: `src/lib/session/__tests__/report.test.ts`

**Interfaces:**

- `activeReportId: string | null` on `SessionContext`.
- `storeSessionReport(ownerId, sessionId, report): Promise<string>`
- `getSessionReport(ownerId, sessionId): Promise<CompanyIntelligenceReport | null>`
- `deleteSessionReport(ownerId, sessionId): Promise<void>`
- `reportIdFor(report): string`

**Steps:**

1. Write failing tests for store/get/owner isolation/delete.
2. Implement report cache using `cacheGet/cacheSet/cacheDel` and SHA-256 ID.
3. Add `activeReportId` to session creation/reset.
4. Run store tests and commit.

### Task 2: Persist report in `/api/analyze`

**Files:**
- Modify: `src/app/api/analyze/route.ts`
- Modify: `src/app/page.tsx`
- Test: `src/app/api/__tests__/analyze-session-report.test.ts`

**Steps:**

1. Write failing route test with mocked `runAnalysis` returning a report.
2. On text report result, load/create owner/session, store report, set `activeSymbol`/`activeReportId`, set cookie.
3. Add `sessionId` to both `/api/analyze` UI fetch payloads.
4. Run tests and commit.

### Task 3: Resolve report in `/api/qa`

**Files:**
- Modify: `src/app/api/qa/route.ts`
- Test: `src/app/api/__tests__/qa-active-report.test.ts`

**Steps:**

1. Write failing tests: no client report + session report works; other owner fails; client report does not override session report; symbol switch rebinds.
2. Reorder QA route to load session/report before report validation.
3. Use session report when present; use client report only when session has none; store fallback report.
4. Preserve theory/issuer behavior.
5. Run tests and commit.

### Task 4: Docs and verification

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/PROGRESS_THEORY_QA.md` or create `docs/PROGRESS_CONTEXT_ENGINE.md`
- Modify: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

**Steps:**

1. Mark active-report ownership partial/implemented for text path.
2. Document client report fallback and remaining cache/CAS work.
3. Run focused tests, full suite, tsc, lint, build.
4. Commit and review.
