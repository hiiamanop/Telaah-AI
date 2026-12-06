# Context Engine Progress Tracker

**Last updated:** 2026-12-06  
**Branch:** `feat/context-server-session-ids`  
**Status:** Active-report ownership, cache scoping, CAS, and server-issued chat IDs implemented; server-owned history migration remains.

## Source of truth

- Full architecture spec: `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`
- Master plan: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`
- Active-report slice spec: `docs/superpowers/specs/2026-12-06-active-report-ownership-design.md`
- Active-report plan: `docs/superpowers/plans/2026-12-06-active-report-ownership.md`
- Image-report spec: `docs/superpowers/specs/2026-12-06-image-report-ownership-design.md`
- Image-report plan: `docs/superpowers/plans/2026-12-06-image-report-ownership.md`
- Server-session-ids spec: `docs/superpowers/specs/2026-12-06-server-session-ids-design.md`
- Server-session-ids plan: `docs/superpowers/plans/2026-12-06-server-session-ids.md`
- Runtime reference: `docs/ARCHITECTURE.md`

## Completed

- [x] Owner/session-scoped report store (`session-report:{owner}:{session}`).
- [x] `activeReportId` on `SessionContext`.
- [x] 7-day report TTL.
- [x] `/api/analyze` text path stores report and binds it to session.
- [x] `/api/analyze` returns `sessionId` and sets owner cookie.
- [x] UI sends `sessionId` to both `/api/analyze` fetch sites.
- [x] `/api/qa` loads the session report when the client omits it.
- [x] Session report wins over same-symbol client report.
- [x] Different-symbol client report resets and rebinds the session.
- [x] Owner isolation tests.
- [x] Missing/invalid report still returns 400.
- [x] Exact report cache key includes a scoped token (`session:<id>` or `global`).
- [x] Qdrant report cache payload/filter uses the same scoped token.
- [x] Qdrant point ID includes the scope, so sessions cannot overwrite each other.
- [x] Global callers only read `global` entries; session callers only read their own.
- [x] Session-agnostic callers keep global cache.
- [x] Exact-key and Qdrant cache-scoping tests.
- [x] Redis Lua compare-and-set plus in-process CAS fallback.
- [x] Redis `SET NX` insert-if-absent; `createSession` is idempotent.
- [x] `saveSession` rejects stale versions instead of overwriting newer state.
- [x] `mutateSession` retries bounded read-modify-write operations.
- [x] Concurrent message appends preserve both messages.
- [x] Repeated same-symbol application preserves concurrent messages.
- [x] `/api/analyze` and `/api/qa` write active state through `mutateSession`.
- [x] Exhausted retries return `409 session_conflict`.
- [x] Redis CAS, reset-retry, and insert-if-absent tests.
- [x] Session CAS and insert idempotence merged (PR #18).
- [x] Image final report persists through `persistActiveReport`.
- [x] Image semantic-cache hits persist through the same helper.
- [x] Both image branches return `sessionId` and set the owner cookie.
- [x] Image final-report and cache-hit ownership tests.
- [x] Image report ownership merged (PR #19).
- [x] Merged `main` deployed and smoke-tested on `webos`.
- [x] Client helper requests and validates server-issued chat IDs.
- [x] New chats and first-message creation use `POST /api/sessions/current`.
- [x] Copilot uses the active conversation ID instead of a synthetic `_copilot` session.
- [x] `updateActiveSession` no longer invents browser IDs.
- [x] Client session-helper tests for success, HTTP failure, malformed ID, invalid JSON, and network failure.
- [x] Sidebar order preserves newest-first array order for UUID IDs.
- [x] Session creation is deduplicated and commits from a live ref, not a stale render snapshot.
- [x] Late analysis, QA, and compare responses only update the visible transcript when their session is still active.
- [x] AppShell delete/clear events resync the page session list.

## Verification

| Check | Result |
|---|---|
| `npm test` | 431 passing / 86 files |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors; existing warnings only |
| `npm run build` | succeeds |

## Deployment

- [x] `main` at `edea541` pulled on `webos`.
- [x] App image rebuilt and pod recreated with `REBUILD=1 ./deploy/podman/up.sh`.
- [x] `/api/health`: app, Redis, Qdrant, scraper, documents ok; Stockbit down (expired token).
- [x] Session API returns `activeReportId`, confirming active-report ownership is live.
- [x] Theory smoke: "Apa itu PER?" returns cited theory material from the no-symbol `/api/analyze` path.
- [x] QA smoke: report + `/api/qa` stores `activeReportId` and appends user/assistant messages.
- Note: the deploy script recreates Redis without persistence, so session/cache entries were reset; Qdrant data was preserved.

## Review fixes

- [x] Normalize symbols (`.JK`, case) before session/client comparison.
- [x] Validate stored report envelope and `activeReportId` before using it.
- [x] Delete orphaned session reports when they do not match the session.
- [x] Delete the session report when `/api/sessions/current` deletes a session.
- [x] Add lowercase/.JK same-symbol and session-delete report tests.
- [x] Update slice spec wording for explicit symbol switching.
- [x] Scope exact key and Qdrant point ID with the same `session:<id>`/`global` token.
- [x] Add global-no-session and distinct-session point-ID tests.
- [x] Prevent global callers from reading session-scoped Qdrant points.

## Known risk

- The cache scope uses the client-supplied conversation ID plus the signed owner cookie at the API boundary. The cache token itself does not include a `userId`; this is acceptable for the current single-owner deployment but must be bound to `userId` before multi-user or shared-cache use.
- Existing Qdrant collections may not have the new `sessionId` payload index until recreated; filtering still works, but index creation should become idempotent in a follow-up.
- Redis and the in-process cache can diverge while Redis is unavailable. Redis remains authoritative when ready; the memory CAS is the documented degraded mode.
- On a `409`, the report blob may already be stored while the session still points at the previous report. The next `/api/qa` deletes the orphan; a follow-up can clean it up eagerly.
- Clearing or deleting the active chat while an analysis/QA/compare request is in flight can let the late response re-add that chat locally. The server session remains valid; request cancellation is a follow-up.
- Copilot and main chat share one server session. A symbol switch can reset the shared message history, which is the chosen Context Engine trade-off.

## Remaining Context Engine work

- [ ] Add a server-owned chat session list/history API.
- [ ] Make the server, not localStorage, the source of truth for chat history.
- [ ] Remove the client report payload after history migration.
- [ ] Make Qdrant payload-index creation idempotent for existing collections.

## Next

1. Add server session list/history hydration.
2. Migrate chat history off localStorage.
3. Add context-isolation evaluation.
