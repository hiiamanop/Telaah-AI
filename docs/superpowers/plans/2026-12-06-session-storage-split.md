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

- [ ] Add `cacheCompareAndSetMany` to `json-cache`.
- [ ] Redis Lua checks the base key and writes all targets with one TTL.
- [ ] Memory fallback compares and writes in one block.
- [ ] Update test cache mocks.

### Task 2: Split the store

- [ ] Add meta/messages/display keys.
- [ ] Add `SessionMeta`, `title`, `SessionIndexEntry`; drop messages from summaries.
- [ ] Assemble `SessionContext` on read.
- [ ] Save through one multi-key CAS.
- [ ] Store metadata in the index; support legacy ids.
- [ ] Lazy-migrate legacy single-key sessions.
- [ ] Update delete paths.

### Task 3: Display caps

- [ ] Lower total display bytes to 512 KB.
- [ ] Lower image count to 2 and per-image chars to 120 KB.
- [ ] Keep client strip/retry behavior.

### Task 4: Client and UI

- [ ] Remove `messages` from summary validation.
- [ ] Add `fetchServerSession` for on-demand transcript + display.
- [ ] Make `mergeServerSessions` use local transcripts and server metadata.
- [ ] Hydrate the active/open conversation from the server.
- [ ] Update client/history tests.

### Task 5: Verification and docs

- [ ] Store/API tests for split keys, list payload, legacy migration, CAS.
- [ ] `npm test`, `tsc`, `lint`, `build`.
- [ ] Offline context eval 13/13; live 5/5.
- [ ] Update architecture, master plan, progress, and reports.
- [ ] Fresh review/PR.

### Deferred

- Durable SQLite/Postgres history.
- Object storage for images.
- Per-owner byte accounting.
- Redis AOF/persistence and autostart.
