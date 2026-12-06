# Analysis Cache Scoping Design Spec

**Date:** 2026-12-06  
**Status:** Slice spec under the full architecture spec  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Prevent report cache entries produced with one session/context from being reused by another session.

## 2. Scope

- Add a scoped cache token (`session:<id>` or `global`) to the exact report cache key.
- Add the same token to the Qdrant report-cache payload/filter/index and point ID.
- Pass `sessionId` from `/api/analyze`/`runAnalysis`/image cache calls.
- Keep global cache behavior for callers without a session (offline eval, Telegram, scripts).
- Ensure global readers cannot read session-scoped points and sessions cannot overwrite each other.
- Tests for exact-key separation, Qdrant filter/payload, point IDs, and global scoping.

Out of scope:

- concurrency CAS;
- removing global cache for session-agnostic callers;
- full UI session migration;
- mixed theory+facts.

## 3. Contract

```text
terminal:exact:{date}:{hash(prompt|mode|symbol|ragVersion|scope)}
```

`scope` is `session:<id>` when a session is present, otherwise `global`. Qdrant payload stores the same scope under `sessionId`; search always filters by the scope. The point ID includes the scope so two sessions with the same prompt/symbol cannot overwrite each other. Payload index: `sessionId` keyword.

## 4. Isolation rules

1. Same prompt/symbol/mode with different sessions must not share exact cache.
2. Semantic cache search with a session must filter by that session.
3. Session-agnostic callers share only `global` entries and cannot read session entries.
4. Different sessions must not overwrite each other's Qdrant points.
5. Cache entries must still be invalidated by data/RAG/embedding versions.
6. Session-scoped report content is readable only through the matching scope.

Known limitation: the cache token is based on the client conversation ID and does not include `userId`; this is acceptable for the single-owner deployment, but multi-user/shared caching must bind the scope to the owner/tenant.

## 5. Acceptance

- Exact keys differ across sessions and match within one session.
- Qdrant search always includes a scope filter (`session:<id>` or `global`).
- Qdrant upsert payload includes the scope token.
- Different sessions generate distinct point IDs.
- Existing cache/version tests pass.
- Full suite, tsc, lint, and build pass.
