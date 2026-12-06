# Rich Display Persistence Design Spec

**Date:** 2026-12-06  
**Status:** Architecture slice 3 (Context Engine)  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Restore rich chat content (stock cards, comparison cards, fact-check cards, and attached images) on a different browser/device. Text history is already server-owned; this slice persists the display payload under bounded, validated server storage.

## 2. Scope

- Add optional `displayMessages` to the server session with strict shape and size limits.
- Add `GET`/`PUT /api/sessions/current/display`.
- Store only JSON-safe display fields; never store `isLoading`.
- Save a display snapshot after UI message updates.
- Hydrate display on first load and when switching chats.
- Keep text history as the authority for session existence/order and LLM context.
- Clear display on symbol switches with the rest of issuer-scoped state.
- Tests for sanitization, owner isolation, size rejection, and hydration merge.

Out of scope:

- binary object storage or CDN uploads for images;
- preserving images larger than the per-message/per-session caps;
- server-side rendering of rich cards;
- migrating the text-message schema to rich payloads;
- multi-user isolation.

## 3. Data contract

```ts
interface DisplayMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  timestamp: string;
  images?: string[];       // data:image/...;base64,...
  stockCard?: Record<string, unknown>;
  compareCard?: Record<string, unknown>;
  factCheckCard?: Record<string, unknown>;
}
```

Limits:

- max 20 messages;
- max 4 images per message, each data URL max 250,000 chars;
- max text 4,000 chars;
- max rich payload 400,000 chars per rich field (`stockCard`, `compareCard`, `factCheckCard`);
- max total serialized display 2,000,000 chars;
- request body above 2,500,000 bytes is rejected before parsing when `Content-Length` is present.

Invalid individual messages or rich fields are dropped; oversized payloads are rejected with `413`.

## 4. Storage contract

- `SessionContext.displayMessages?: DisplayMessage[]`.
- `createSession` initializes an empty display.
- `saveSession`/`appendSessionMessages` preserve it.
- `applyActiveSymbol` and `resetSession` clear it on a real symbol change and increment `displayEpoch`.
- `summaryFor` includes `displayEpoch` but never `displayMessages`.
- Display writes use `mutateSession`, so they obey the same CAS/retry rules as text state.
- A write with a stale `expectedEpoch` is rejected with `409 display_conflict`.

## 5. API contract

```text
GET /api/sessions/current/display?sessionId=... 
200 { success: true, displayMessages: DisplayMessage[], displayEpoch: number }

PUT /api/sessions/current/display
body { sessionId, displayMessages, expectedEpoch? }
200 { success: true, displayMessages, displayEpoch, version }
400 invalid session/body
409 { code: "display_conflict" | "session_conflict" }
413 display too large
```

- Owner comes only from the signed cookie.
- GET returns an empty array for an unknown/missing session, without creating one.
- PUT requires an existing owner session.
- Responses are `Cache-Control: private, no-store`.

## 6. UI rules

1. Text history remains the source of truth for which messages/turns exist.
2. Display hydrates as a tail overlay: it can only replace the tail whose sender sequence and user-message text match the authoritative transcript.
3. A symbol switch resets the local transcript to the current turn and adopts the server `displayEpoch`.
4. After every session message update, send a display snapshot with `expectedEpoch` (fire-and-forget; failures do not block chat).
5. On `display_conflict`, re-fetch the display snapshot/epoch rather than retrying blindly.
6. Never send `isLoading` or transient UI state.
7. Oversized snapshots are shrunk client-side (images first, then rich cards) before the first send; a 413 still retries without them.
8. A new device with the owner cookie restores text and rich cards/images up to the caps.

## 7. Acceptance

- Display sanitizer drops invalid fields/images and enforces caps.
- API is owner-scoped and never leaks display across sessions.
- Symbol change clears display.
- UI saves display after updates and hydrates it on load/switch.
- Clearing localStorage and reloading restores a stock card from the server.
- Text history still drives session list/order and LLM context.
- Full suite, tsc, lint, build pass; Playwright acceptance on the deployed branch.
