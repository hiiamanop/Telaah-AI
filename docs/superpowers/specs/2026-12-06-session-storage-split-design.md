# Session Storage Split Design Spec

**Date:** 2026-12-06  
**Status:** Context Engine storage slice  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Keep server-side session authority while removing inline transcripts, display payloads, and base64 images from the session key. The list endpoint must return metadata only; transcripts and rich display are fetched on demand.

## 2. Scope

- Split one session key into `session:meta`, `session:messages`, and `session:display`.
- Keep `session-report` as-is.
- Store metadata entries in `session-index` so listing does not read every session.
- Preserve CAS/version behavior across the split with one atomic multi-key compare-and-set.
- Lower display caps; large base64 images no longer enter Redis inline.
- Migrate legacy single-key sessions lazily on first read.
- Update the client to fetch the full session on open instead of expecting `messages` in the list.
- Keep owner, conversation, cache, display, and delete isolation.

Out of scope:

- durable SQLite/Postgres history;
- object storage for images (follow-up);
- multi-tenant auth;
- report storage changes.

## 3. Key layout

```text
session:meta:{owner}:{id}       metadata, version, expiry, title, displayEpoch
session:messages:{owner}:{id}   bounded SessionMessage[] (20 turns)
session:display:{owner}:{id}    bounded DisplayMessage[]
session-report:{owner}:{id}     report blob (unchanged)
session-index:{owner}           ordered ids + metadata entries
```

Rules:

- `meta` is the CAS anchor and the source of truth for `version`.
- `messages` and `display` are written atomically with `meta` using a Lua script.
- A missing `messages`/`display` key reads as an empty array.
- The index is best-effort; losing an index update only affects discovery.
- Every key uses `SESSION_TTL_SECONDS`; session expiry is still checked from `meta.expiresAt`.

## 4. Types

```ts
interface SessionMeta {
  id: string;
  ownerId: string;
  activeSymbol: string | null;
  activeReportId: string | null;
  summary: string;
  title: string;
  displayEpoch: number;
  claims: string[];
  preferences: Record<string, string>;
  discoverable?: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

interface SessionContext extends SessionMeta {
  messages: SessionMessage[];
  displayMessages?: DisplayMessage[];
}

interface SessionIndexEntry {
  id: string;
  activeSymbol: string | null;
  createdAt: string;
  updatedAt: string;
  title: string;
  displayEpoch: number;
}

interface SessionIndex {
  ids: string[];
  entries?: Record<string, SessionIndexEntry>;
}
```

`SessionSummary` becomes `SessionIndexEntry` (no `messages`).

## 5. Atomic write contract

```ts
cacheCompareAndSetMany(
  baseKey,
  expectedBase,
  writes: Array<{ key: string; value: unknown }>,
  ttlSeconds
): Promise<"ok" | "conflict" | "missing">
```

- Redis: one Lua script checks `baseKey` then writes every target key with the same TTL.
- Memory fallback: compare and apply in one synchronous block.
- Store: expected value is the current serialized `SessionMeta`; writes are `meta`, `messages`, `display`.

Concurrent append/reset behavior is unchanged: writers retry from a fresh snapshot, and a stale writer gets `SessionConflictError`.

## 6. Display caps

- `MAX_DISPLAY_MESSAGES` = 20.
- `MAX_DISPLAY_BYTES` = 512,000 (was 2,000,000).
- `MAX_DISPLAY_IMAGES` = 2 (was 4).
- `MAX_DISPLAY_IMAGE_CHARS` = 120,000 (was 250,000).
- Existing client fallback strips images then rich cards on `413`.

Images remain client-local when too large; object storage is the next step.

## 7. List and on-demand read

- `GET /api/sessions` returns `SessionIndexEntry[]` only: no `messages`, `displayMessages`, report, claims, or preferences.
- `GET /api/sessions/current?sessionId=` returns the full assembled session.
- The client hydrates a conversation from local storage immediately, then replaces it with the server transcript and display snapshot on open.

## 8. Legacy migration

On read, if `session:meta` is absent and the legacy `session:{owner}:{id}` exists:

1. split the legacy object into meta/messages/display;
2. write the new keys;
3. delete the legacy key;
4. touch the index.

List falls back to reading meta for legacy index ids that have no cached entry, so existing chats stay discoverable.

## 9. Acceptance

- Store tests cover split keys, assembled reads, index metadata, legacy migration, CAS retry, stale write, reset, delete, and owner isolation.
- `GET /api/sessions` payload has no `messages`/`displayMessages` and still lists newest first.
- Full suite, tsc, lint, build pass.
- Offline context eval still passes 13/13; live 5/5.
- Display cap tests prove oversized payloads are rejected or stripped.
