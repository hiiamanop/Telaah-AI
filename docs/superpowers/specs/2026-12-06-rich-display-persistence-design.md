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
- max rich payload 400,000 chars per message;
- max total serialized display 2,000,000 chars.

Invalid individual messages or rich fields are dropped; oversized payloads are rejected with `413`.

## 4. Storage contract

- `SessionContext.displayMessages?: DisplayMessage[]`.
- `createSession` initializes an empty display.
- `saveSession`/`appendSessionMessages` preserve it.
- `applyActiveSymbol` and `resetSession` clear it on a real symbol change.
- `summaryFor` never includes display data.
- Display writes use `mutateSession`, so they obey the same CAS/retry rules as text state.

## 5. API contract

```text
GET /api/sessions/current/display?sessionId=... 
200 { success: true, displayMessages: DisplayMessage[] }

PUT /api/sessions/current/display
body { sessionId, displayMessages }
200 { success: true, displayMessages, version }
400 invalid session/body
409 session write conflict
413 display too large
```

- Owner comes only from the signed cookie.
- GET returns an empty array for an unknown/missing session, without creating one.
- PUT requires an existing owner session.
- Responses are `Cache-Control: private, no-store`.

## 6. UI rules

1. Text history remains the source of truth for which messages/turns exist.
2. A display snapshot fills rich fields only when it is at least as long as the local text transcript.
3. If local messages already contain rich fields and lengths are equal, keep local.
4. After every session message update, send a display snapshot (fire-and-forget; failures do not block chat).
5. Never send `isLoading` or transient UI state.
6. Images that exceed caps are omitted rather than failing the whole snapshot.
7. A new device with the owner cookie restores text and rich cards/images up to the caps.

## 7. Acceptance

- Display sanitizer drops invalid fields/images and enforces caps.
- API is owner-scoped and never leaks display across sessions.
- Symbol change clears display.
- UI saves display after updates and hydrates it on load/switch.
- Clearing localStorage and reloading restores a stock card from the server.
- Text history still drives session list/order and LLM context.
- Full suite, tsc, lint, build pass; Playwright acceptance on the deployed branch.
