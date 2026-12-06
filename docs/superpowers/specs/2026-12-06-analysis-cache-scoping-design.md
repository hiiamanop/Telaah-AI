# Analysis Cache Scoping Design Spec

**Date:** 2026-12-06  
**Status:** Slice spec under the full architecture spec  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Prevent report cache entries produced with one session/context from being reused by another session.

## 2. Scope

- Add `sessionId` to the exact report cache key.
- Add `sessionId` to the Qdrant report-cache payload/filter/index.
- Pass `sessionId` from `/api/analyze`/`runAnalysis`/image cache calls.
- Keep global cache behavior for callers without a session (offline eval, Telegram, scripts).
- Tests for exact-key separation, Qdrant filter, and payload.

Out of scope:

- concurrency CAS;
- removing global cache for session-agnostic callers;
- full UI session migration;
- mixed theory+facts.

## 3. Contract

```text
exact:{date}:{hash(prompt|mode|symbol|ragVersion|sessionId)}
```

If `sessionId` is absent, the literal `global` is used. Qdrant payload adds `sessionId: string | null`; search adds a `sessionId` filter when provided. Payload index: `sessionId` keyword.

## 4. Isolation rules

1. Same prompt/symbol/mode with different sessions must not share exact cache.
2. Semantic cache search with a session must filter by that session.
3. Session-agnostic callers can share global cache.
4. Cache entries must still be invalidated by data/RAG/embedding versions.
5. No session report content is written to the semantic cache by this slice.

## 5. Acceptance

- Exact keys differ across sessions and match within one session.
- Qdrant search includes the session filter.
- Qdrant upsert payload includes `sessionId`.
- Existing cache/version tests pass.
- Full suite, tsc, lint, and build pass.
