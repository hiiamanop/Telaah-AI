# Session Storage Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Split session state into metadata, messages, and display keys without losing CAS or isolation guarantees.

**Spec:** `docs/superpowers/specs/2026-12-06-session-storage-split-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Keep `SessionContext` as the assembled read model.
- Keep owner/session isolation and CAS semantics.
- The list endpoint never returns transcripts or display payloads.
- Legacy single-key sessions must remain readable.

### Task 1: Atomic multi-key CAS

- [x] Add `cacheCompareAndSetMany` to `json-cache`.
- [x] Redis Lua checks the base key and writes all targets with one TTL.
- [x] Memory fallback compares and writes in one block.
- [x] Update test cache mocks.

### Task 2: Split the store

- [x] Add meta/messages/display keys.
- [x] Add `SessionMeta`, `title`, `SessionIndexEntry`; drop messages from summaries.
- [x] Assemble `SessionContext` on read.
- [x] Save through one multi-key CAS.
- [x] Store metadata in the index; support legacy ids.
- [x] Lazy-migrate legacy single-key sessions.
- [x] Update delete paths.

### Task 3: Display caps

- [x] Lower total display bytes to 512 KB.
- [x] Lower image count to 2 and per-image chars to 120 KB.
- [x] Keep client strip/retry behavior.

### Task 4: Client and UI

- [x] Remove `messages` from summary validation.
- [x] Add `fetchServerSession` for on-demand transcript + display.
- [x] Make `mergeServerSessions` use local transcripts and server metadata.
- [x] Hydrate the active/open conversation from the server.
- [x] Update client/history tests.

### Task 5: Verification and docs

- [x] Store/API tests for split keys, list payload, legacy migration, CAS.
- [x] `npm test`, `tsc`, `lint`, `build`.
- [x] Review fixes: CAS meta write, atomic migration/create, index expiry, empty-snapshot hydration, requested-session selection, epoch-after-reset test.
- [x] Offline context eval 13/13; live 5/5.
- [x] Update architecture, master plan, progress, and reports.
- [ ] Fresh review/PR.

### Deferred

- Durable SQLite/Postgres history.
- Object storage for images.
- Per-owner byte accounting.
- Redis AOF/persistence and autostart.
