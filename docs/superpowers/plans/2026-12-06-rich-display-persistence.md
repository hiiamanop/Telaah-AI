# Rich Display Persistence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Persist rich chat cards/images server-side with bounded payloads and hydrate them across devices.

**Spec:** `docs/superpowers/specs/2026-12-06-rich-display-persistence-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Text history remains authoritative for turns and session order.
- Display payload is untrusted client data: validate shape and size at the API boundary.
- Display writes use session CAS.
- No `isLoading` or transient UI state is stored.
- Existing text-only history keeps working.

### Task 1: Types and sanitizer

- [x] Add `DisplayMessage` and `SessionContext.displayMessages`.
- [x] Add `src/lib/session/display.ts` with bounded sanitization.
- [x] Add sanitizer tests for invalid shapes, image URLs, rich-size caps, and total-size cap.
- [x] Run focused tests.

### Task 2: Store lifecycle

- [x] Initialize display in `createSession`.
- [x] Preserve display through save/append.
- [x] Clear display on real symbol changes and reset.
- [x] Keep display out of summaries.
- [x] Add store tests.
- [x] Run focused tests.

### Task 3: API and client

- [x] Add `GET`/`PUT /api/sessions/current/display`.
- [x] Add client fetch/save helpers.
- [x] Add API tests for owner isolation, empty GET, epoch conflict, CAS conflict, and size rejection.
- [x] Add client helper tests, including image-stripping retry on 413.
- [x] Run focused tests.

### Task 4: UI hydration and save

- [x] Map `ChatMessage` to/from `DisplayMessage`.
- [x] Save a display snapshot after session message updates with `expectedEpoch`.
- [x] Hydrate display on first load and chat switch using a tail-only overlay.
- [x] Reset the local transcript when the analyze response reports `sessionReset`.
- [x] Add merge, turn-selection, and symbol-switch tests.
- [x] Run focused tests.

### Task 5: Verification

- [x] Update tracker, master plan, and architecture reference.
- [x] Run full suite, tsc, lint, build.
- [x] Deploy the branch and run Playwright rich-card restore acceptance.
- [ ] Fresh review/PR.

### Deferred

- Binary image storage/CDN.
- Server-rendered rich cards.
- Multi-device image sizes beyond caps.
