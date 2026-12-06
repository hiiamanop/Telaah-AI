# Session Concurrency CAS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Make session writes compare-and-set so concurrent requests cannot silently overwrite each other.

**Spec:** `docs/superpowers/specs/2026-12-06-session-concurrency-cas-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Session keys and owner isolation stay unchanged.
- Report blobs remain last-writer-wins.
- No retry loops without a bounded attempt count.
- Conflict responses are `409` and retryable.

### Task 1: Cache CAS primitive

- [x] Add `CacheCasResult` and `cacheCompareAndSet` to `src/lib/storage/json-cache.ts`.
- [x] Add `cacheSetIfAbsent` (`SET NX EX` plus memory fallback).
- [x] Redis: Lua compare-and-set with TTL refresh.
- [x] Memory fallback: synchronous compare-and-set.
- [x] Add `src/lib/storage/__tests__/json-cache-cas.test.ts` with memory and fake-Redis cases.
- [x] Run the focused test.

### Task 2: Session store CAS

- [x] Add `SessionConflictError`.
- [x] Make `createSession` insert-if-absent and return the existing session.
- [x] Make `saveSession` require the loaded version and commit through `cacheCompareAndSet`.
- [x] Add `mutateSession` with a bounded retry count.
- [x] Add `applyActiveSymbol` so repeated same-symbol writes preserve messages.
- [x] Route `appendSessionMessages` and `resetSession` through `mutateSession`.
- [x] Add stale-write, insert-idempotence, concurrent-append, and reset-retry tests.
- [x] Run focused session tests.

### Task 3: Route wiring

- [x] Replace direct `saveSession`/`resetSession` writes in `/api/analyze` with `mutateSession` + `applyActiveSymbol`.
- [x] Replace direct `saveSession`/`resetSession` writes in `/api/qa` with `mutateSession` + `applyActiveSymbol`.
- [x] Return `409` on `SessionConflictError` in both routes.
- [x] Update test mocks for the new cache function.
- [x] Run focused route tests.

### Task 4: Docs and verification

- [x] Update tracker, master plan, and architecture reference.
- [x] Run full suite, tsc, lint, build.
- [x] Fresh review/PR.

### Deferred

- Distributed locks.
- Report blob CAS.
- Client retry/backoff.
