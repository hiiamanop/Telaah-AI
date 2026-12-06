# Context Engine Progress Tracker

**Last updated:** 2026-12-06  
**Branch:** `main`  
**Status:** Context Engine implemented with split server storage (meta/messages/display), metadata-only list, on-demand hydration, atomic CAS, bounded rich display, and context-isolation evaluation; localStorage remains a fallback cache.

## Source of truth

- Full architecture spec: `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`
- Master plan: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`
- Active-report slice spec: `docs/superpowers/specs/2026-12-06-active-report-ownership-design.md`
- Active-report plan: `docs/superpowers/plans/2026-12-06-active-report-ownership.md`
- Image-report spec: `docs/superpowers/specs/2026-12-06-image-report-ownership-design.md`
- Image-report plan: `docs/superpowers/plans/2026-12-06-image-report-ownership.md`
- Server-session-ids spec: `docs/superpowers/specs/2026-12-06-server-session-ids-design.md`
- Server-session-ids plan: `docs/superpowers/plans/2026-12-06-server-session-ids.md`
- Server-owned-history spec: `docs/superpowers/specs/2026-12-06-server-owned-history-design.md`
- Server-owned-history plan: `docs/superpowers/plans/2026-12-06-server-owned-history.md`
- Rich-display spec: `docs/superpowers/specs/2026-12-06-rich-display-persistence-design.md`
- Rich-display plan: `docs/superpowers/plans/2026-12-06-rich-display-persistence.md`
- Context-isolation spec: `docs/superpowers/specs/2026-12-06-context-isolation-eval-design.md`
- Context-isolation plan: `docs/superpowers/plans/2026-12-06-context-isolation-eval.md`
- Storage-split spec: `docs/superpowers/specs/2026-12-06-session-storage-split-design.md`
- Storage-split plan: `docs/superpowers/plans/2026-12-06-session-storage-split.md`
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
- [x] Owner-scoped `session-index:{ownerId}` with newest-first IDs and a 50-session cap.
- [x] Create/save touch the index; delete removes the entry.
- [x] `GET /api/sessions` returns safe summaries without owner/expiry/claims/preferences.
- [x] UI hydrates from the server and merges by ID with the local rich display cache.
- [x] Server-only sessions render text-only; local rich cards/reports/pins survive the merge.
- [x] Report and conversational analysis turns append user/assistant text to the server session.
- [x] UI delete calls `DELETE /api/sessions/current`; clear-all calls bulk `DELETE /api/sessions`.
- [x] Index tests inspect the stored index directly for save reorder, delete removal, and cap.
- [x] Hydration decision helper covers empty, active-present, and missing-active cases.
- [x] Ad-hoc analysis sessions created without a client session ID are non-discoverable and stay out of the history index.
- [x] AppShell delete uses the live session ref, so an in-flight update cannot resurrect a deleted chat.
- [x] Server-owned history merged (PR #22) and `main` redeployed on `webos`.
- [x] `displayMessages` stored on the session with validated, bounded payloads.
- [x] `GET`/`PUT /api/sessions/current/display` with owner isolation and CAS writes.
- [x] Display cleared on real symbol changes.
- [x] UI saves snapshots after message updates and hydrates rich cards/images on load/switch.
- [x] Sanitizer tests for invalid fields, images, per-message caps, and total-size rejection.
- [x] `displayEpoch` + `expectedEpoch` prevents stale snapshots from repopulating a reset display.
- [x] Symbol-switch response carries `sessionReset`; the UI commits only the current turn.
- [x] Display hydration overlays only the authoritative text tail; it never adds older turns.
- [x] Request body cap plus image-stripping/text-only retry on `413`.
- [x] `409` mapping for exhausted display CAS conflicts.
- [x] Context isolation eval: 13 offline + 5 live scenarios (18/18).
- [x] Submitted context eval reports: `latest-context-offline.*`, `latest-context-live.*`.
- [x] Context isolation evaluation merged (PR #27).
- [x] Session storage split merged (PR #28) and `main` pulled on `webos`.
- [x] Session keys split: `session:meta`, `session:messages`, `session:display`; report key unchanged.
- [x] `session-index:{owner}` stores metadata entries; list no longer reads transcripts or display.
- [x] `cacheCompareAndSetMany` writes meta/messages/display in one Redis Lua script.
- [x] Display caps lowered to 512 KB total, 2 images, 120 KB per image.
- [x] Legacy single-key sessions migrate on first read and stay discoverable meanwhile.
- [x] Client fetches the full session on open; summaries are metadata-only.
- [x] Store/API/client tests for split keys, metadata-only list, migration, CAS, and display caps.
- [x] Review fix: CAS Lua writes the meta anchor; a regression test checks the script body.
- [x] Review fix: legacy migration is one compare-write-delete script.
- [x] Review fix: session creation is one insert-many-if-absent script.
- [x] Review fix: index entries carry `expiresAt` and expired entries are hidden.
- [x] Review fix: an empty server snapshot is authoritative, not a hydration failure.
- [x] Review fix: `?session=` wins on a fresh browser and when localStorage has unrelated chats.
- [x] Review fix: display epoch test covers a real symbol reset; stale pre-reset epoch returns 409.

## Verification

| Check | Result |
|---|---|
| `npm test` | 545 passing / 96 files |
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
- [x] Storage-split branch `3daae3e` rebuilt and deployed on `webos`.
- [x] Real Redis/API smoke: three split keys, metadata-only list, display key, legacy migration, owner-scoped cleanup.
- [x] Live context eval after deploy: 5/5.
- Note: the deploy script recreates Redis without persistence, so session/cache entries were reset; Qdrant data was preserved.

## Live UI acceptance (Playwright)

Run against `https://telaah.hiiamanop.my.id` on the feature branch:

- [x] "Obrolan Baru" calls `POST /api/sessions/current`; URL receives a server-issued `chat_<uuid>`.
- [x] Sending "Apa itu PER?" renders a cited theory answer.
- [x] Clearing `localStorage` and reloading restores the chat list and transcript from `GET /api/sessions`.
- [x] A second chat is listed newest-first; switching chats restores the correct transcript and URL.
- [x] Single delete removes the chat locally and from `GET /api/sessions`.
- [x] Clear-all removes every server session and removes the stale `?session=` URL.
- [x] Browser console shows only the pre-existing `favicon.ico` 404.
- Evidence screenshots: `telaah-ui-history.png`, `telaah-ui-cleared.png`.
- Post-merge deploy: `main` at `2e2551d`; health ok (Stockbit degraded), new chat created `chat_<uuid>` and appeared in `GET /api/sessions`.

## Rich display acceptance (Playwright)

- [x] `PUT /api/sessions/current/display` stored a synthetic BBCA stock card.
- [x] After clearing `localStorage` and reloading, the stock card rendered from the server display.
- [x] A real theory turn was auto-saved to the display endpoint (user + assistant entries).
- Evidence screenshot: `telaah-rich-restore.png`.
- Symbol-switch guard: BBCA session with a display card → BBRI QA turn → display count 0, epoch 1, active symbol BBRI, text count 2.
- A stale display PUT with `expectedEpoch: 0` returned `409 display_conflict`.
- QA symbol switches also return `sessionReset` + `displayEpoch`: BBCA→BBRI produced reset `true`, epoch `1`, active BBRI, display `0`, text `2`.
- Oversized snapshots are pre-shrunk client-side; a 413 still retries without images/rich cards.

## Storage split acceptance (Playwright)

- [x] Created a server session, seeded a two-turn transcript and a BBCA stock card.
- [x] Cleared `localStorage` and reloaded with `?session=...`.
- [x] `GET /api/sessions` returned metadata only; `GET /api/sessions/current` returned the transcript/display.
- [x] Page rendered both turns once and the rich card ("Hydrated from server").
- [x] Real Redis: display PUT advanced meta `version` 1→2 and changed `updatedAt`, proving the Lua CAS writes the anchor.
- [x] Legacy migration on Redis: version 4 and display epoch 2 preserved; legacy key deleted.
- [x] Fresh browser with two sessions: `?session=` opened the requested older session, not the newest.
- [x] Browser with an unrelated local chat: the deep link still opened the requested server session and did not rewrite to the local one.
- [x] Stale local messages were cleared when the server snapshot was empty.
- [x] Console had only the pre-existing favicon/quote-stream errors; session requests were 200.
- [x] Cleanup deleted the test sessions.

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
- Session content is split across meta/messages/display keys. The list reads only index metadata, so it never parses transcripts or display payloads. Redis is still non-persistent; durable history is the follow-up.
- Rich card fields are size-checked but only shallowly validated; a malformed envelope could still break a restore on another device.
- Clearing or deleting the active chat while an analysis/QA/compare request is in flight can let the late response re-add that chat locally. The server session remains valid; request cancellation is a follow-up.
- Copilot and main chat share one server session. A symbol switch can reset the shared message history, which is the chosen Context Engine trade-off.
- Rich cards are stored in the display key with a 512 KB cap. Small images restore across devices; large images are omitted and stay client-local. A brand-new browser without the owner cookie sees an empty server list.

## Remaining Context Engine work

- [ ] Add binary/object storage for images beyond the 512 KB display cap.
- [ ] Remove the client report payload after the compatibility window.
- [ ] Make Qdrant payload-index creation idempotent for existing collections.

## Next

1. Improve document retrieval quality (next roadmap slice).
2. Add binary/object storage for large attachments.
3. Add durable history (SQLite/Postgres) so Redis restarts do not lose chats.
4. Make Qdrant payload indexing idempotent.
