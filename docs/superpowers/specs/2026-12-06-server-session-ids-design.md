# Server-Issued Chat Session IDs Design Spec

**Date:** 2026-12-06  
**Status:** First UI-migration slice  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Stop minting new conversation IDs in the browser. New chats ask the server for an ID, and the browser treats the returned `session.id` as the canonical conversation key.

## 2. Scope

- Add a small client helper that calls `POST /api/sessions/current` and validates the returned session ID.
- Make `ensureChatSessionId` asynchronous and create the local chat entry only after the server returns an ID.
- Make `handleNewChat` asynchronous and server-backed.
- Use the main chat session ID for the copilot instead of `${chatSessionId}_copilot`.
- Remove fallback client-generated IDs from `updateActiveSession`.
- Unit-test the client helper for success, HTTP failure, and malformed IDs.

Out of scope:

- removing localStorage as the chat-history store;
- a server session-list API;
- hydrating rich chat cards from the server;
- migrating existing localStorage sessions;
- deleting server sessions when the local chat is deleted (existing DELETE flow remains separate).

## 3. Contract

```ts
createServerSessionId(fetcher = fetch): Promise<string | null>
```

- `POST /api/sessions/current` with an empty JSON body.
- Returns `session.id` only when the response is ok and the ID matches `^chat_[A-Za-z0-9_-]{1,64}$`.
- Returns `null` on HTTP failure, network failure, malformed JSON, or malformed ID.
- No cookie handling in the helper; the route already sets and reads the signed owner cookie.

UI rules:

1. New chats use the server-issued ID.
2. Existing localStorage IDs remain valid and are lazily created by server routes.
3. If server session creation fails, show an error and do not create a local-only chat.
4. Copilot uses the active conversation ID so `/api/qa` can resolve the session report.
5. `updateActiveSession` never invents an ID.

## 4. Isolation rules

- The server owns ID generation and the owner cookie; the client cannot choose a new ID.
- Existing IDs are treated as selectors, not identity.
- No session content is moved to Qdrant.
- The migration does not weaken cache scoping or CAS.

## 5. Acceptance

- New chat calls `POST /api/sessions/current` and stores the returned ID.
- First-message session creation also goes through the server.
- Copilot calls `/api/qa` with the active session ID.
- No new `"chat_" + Date.now()` IDs are generated.
- Helper errors are handled without creating a local-only session.
- Focused helper tests, full suite, tsc, lint, and build pass.
