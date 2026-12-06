# Session Concurrency CAS Design Spec

**Date:** 2026-12-06  
**Status:** Slice spec under the full architecture spec  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Prevent lost updates when two requests mutate the same owner/session at the same time. The current `saveSession` writes a stale snapshot and increments its version locally, so the last writer silently overwrites messages, the active report, or the active symbol.

## 2. Scope

- Add an atomic compare-and-set primitive to the JSON cache layer.
- Make `saveSession` write only when the stored session still matches the version the caller loaded.
- Add a bounded read-modify-write helper, `mutateSession`, for append/reset/report mutations.
- Route active-report and QA session writes through the retrying helper.
- Return `409` when a write cannot commit after bounded retries.
- Tests for stale writes, concurrent appends, reset, and conflict handling.

Out of scope:

- distributed locks across independent session keys;
- CAS for report blobs (report writes are last-writer-wins by design);
- Qdrant cache CAS;
- multi-user ownership changes;
- UI retry/backoff behavior.

## 3. Storage contract

```ts
type CacheCasResult = "ok" | "conflict" | "missing";

cacheCompareAndSet<T>(
  key: string,
  expected: T,
  next: T,
  ttlSeconds: number
): Promise<CacheCasResult>
```

- Redis path: a Lua script compares the stored JSON byte-for-byte with the expected JSON, writes only on equality, and returns `ok`/`conflict`/`missing`.
- In-process fallback: compare the memory entry synchronously and replace it; no `await` between compare and write.
- A successful CAS refreshes the TTL on both paths.
- The CAS primitive is generic; session semantics stay in `src/lib/session/store.ts`.

Note: Redis and the in-process cache can diverge when Redis is unavailable. Redis remains authoritative while ready; the memory path is the documented degraded mode.

## 4. Session contract

```text
saveSession(session):
  current = getSession(session.ownerId, session.id)
  require current.version === session.version
  next = {...session, version: current.version + 1, updatedAt, expiresAt}
  cacheCompareAndSet(key, current, next, TTL)
  on conflict -> throw SessionConflictError

mutateSession(ownerId, sessionId, mutate, maxAttempts = 3):
  repeat:
    current = getSession(...)
    if missing -> null
    next = mutate(current)
    saveSession(next)
    on SessionConflictError -> retry
  throw SessionConflictError
```

Rules:

1. Versions only increase; a stale snapshot never overwrites a newer one.
2. `appendSessionMessages` retries so two concurrent answers both land.
3. `resetSession` retries so a symbol reset is not lost.
4. Route writes for `activeSymbol`/`activeReportId` use `mutateSession`.
5. A conflict that survives the retry budget becomes `409` with a retryable error; it is not a `500`.
6. Session keys remain `session:{ownerId}:{sessionId}`; no cross-owner or cross-conversation access changes.
7. Report blob storage keeps its existing last-writer-wins behavior; only session metadata is CAS-protected.

## 5. Acceptance

- A stale `saveSession` throws and leaves the newer session intact.
- Two concurrent `appendSessionMessages` calls preserve both messages.
- `resetSession` applies to the latest version even after a competing write.
- `/api/analyze` and `/api/qa` session writes use the retrying helper.
- Exhausted retries produce `409`, not `500`.
- Existing owner/session isolation tests still pass.
- Focused tests, full suite, tsc, lint, and build pass.
