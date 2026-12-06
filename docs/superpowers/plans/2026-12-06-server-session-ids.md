# Server-Issued Chat Session IDs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Make new UI conversations use server-issued session IDs instead of browser timestamps.

**Spec:** `docs/superpowers/specs/2026-12-06-server-session-ids-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Existing localStorage chats keep working.
- No local-only fallback IDs for new chats.
- No changes to server session storage, cache scoping, or CAS.
- Auth cookies remain handled by the existing route.

### Task 1: Client helper

- [x] Add `src/lib/session/client.ts` with `createServerSessionId`.
- [x] Validate the ID shape and handle HTTP/network/JSON failures.
- [x] Add `src/lib/session/__tests__/client.test.ts`.
- [x] Run the focused test.

### Task 2: Page wiring

- [x] Make `ensureChatSessionId` async and server-backed.
- [x] Make `handleNewChat` async and server-backed.
- [x] Await session creation in `handleChatSend`, `handleSelectEmitenDirect`, and `executeAnalysis`.
- [x] Use the active conversation ID for copilot QA.
- [x] Pass the known session ID through every `updateActiveSession` call.
- [x] Remove `"chat_" + Date.now()` creation from `updateActiveSession`.
- [x] Deduplicate concurrent session creation and commit from live refs.
- [x] Guard late analysis/QA/compare responses against the active session changing.
- [x] Preserve newest-first sidebar order for UUID IDs.
- [x] Resync page sessions after AppShell delete/clear events.
- [x] Add session-order and invalid-JSON helper tests.

### Task 3: Docs and verification

- [x] Update tracker, master plan, and architecture reference.
- [x] Run full suite, tsc, lint, build.
- [ ] Fresh review/PR.

### Deferred

- Server session list and history hydration.
- Removing localStorage as the authority.
- Client report payload removal.
- Server-session deletion from the chat list.
