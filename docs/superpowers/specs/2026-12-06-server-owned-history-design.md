# Server-Owned Chat History Design Spec

**Date:** 2026-12-06  
**Status:** UI-migration slice 2  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Make the server authoritative for chat-session existence, order, and text history. The browser keeps a local display cache for rich cards and images, but it can reconstruct the conversation from server data alone.

## 2. Scope

- Add an owner-scoped session index (`session-index:{ownerId}`) with ordered IDs.
- Touch the index on create/save and remove entries on delete.
- Add `GET /api/sessions` returning owner-scoped `SessionSummary[]`.
- Include text messages, active symbol, timestamps, and a derived title.
- Hydrate the UI from the server on load and merge with the local display cache.
- Keep localStorage as a rich-display cache, not the authority for session existence or text history.
- Tests for index ordering, owner isolation, deletion, API output, and client fetch validation.

Out of scope:

- persisting rich stock/compare cards server-side;
- image attachment persistence on the server;
- cross-device exact rich-card reconstruction;
- server-session deletion from every legacy local entry;
- client report payload removal.

## 3. Storage contract

```ts
interface SessionIndex {
  ids: string[]; // newest first, max 50
}

interface SessionSummary {
  id: string;
  activeSymbol: string | null;
  createdAt: string;
  updatedAt: string;
  title: string;
  messages: SessionMessage[];
}
```

- Index key: `session-index:{ownerId}`.
- `createSession` and successful `saveSession` move the ID to the front and trim to 50.
- `deleteSession` removes the ID.
- Index writes are best-effort CAS with bounded retries; a lost index update must not corrupt the session itself.
- `listSessionSummaries(ownerId)` reads the index, loads each session, drops missing/expired entries, and returns newest-first.
- Title: first user message, trimmed to 60 characters, or `"Obrolan Baru"`.

## 4. API contract

```text
GET /api/sessions
200 { success: true, sessions: SessionSummary[] }
```

- Owner comes from the signed cookie; no cookie returns an empty list.
- Response never includes `ownerId`, `expiresAt`, claims, or preferences.
- Rate-limited with the existing session rule.

## 5. UI hydration rules

1. Load local sessions immediately for a fast first paint.
2. Fetch `/api/sessions`; if it succeeds, server sessions define which chats exist and their order.
3. Match by `id`; local rich messages/report/pin metadata enrich the server entry.
4. If a server session has no local entry, convert its text messages into display messages.
5. If the server list is empty because the owner cookie is new, keep the local list and let later API calls create the sessions.
6. Never overwrite a local rich transcript with a shorter server text transcript.
7. If a local session is missing from the server list but is still local, keep it until the history migration is complete.

## 6. Acceptance

- Index orders newest-first and caps at 50.
- Sessions are isolated by owner.
- Deleting a session removes it from the index.
- `GET /api/sessions` returns only safe summary fields.
- UI fetches server sessions and merges by ID without losing rich local messages.
- Server-only sessions render text-only.
- Full suite, tsc, lint, and build pass.
