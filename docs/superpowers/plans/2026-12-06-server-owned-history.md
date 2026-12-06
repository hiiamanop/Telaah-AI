# Server-Owned Chat History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Add an owner-scoped session index and list API, then hydrate the chat list from the server while keeping rich local display data.

**Spec:** `docs/superpowers/specs/2026-12-06-server-owned-history-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Index writes are bounded and best-effort; session CAS remains authoritative for session content.
- Never expose owner IDs, expiry, claims, or preferences in summaries.
- Local rich cards/images are display cache only.
- Existing localStorage sessions remain usable.

### Task 1: Session index

- [x] Add `SessionIndex` / `SessionSummary` types.
- [x] Add touch/remove/list helpers in `src/lib/session/store.ts`.
- [x] Touch on create/save; remove on delete.
- [x] Mark ad-hoc tool sessions non-discoverable so they do not enter history.
- [x] Add store tests for ordering, cap, deletion, owner isolation, and non-discoverable sessions.
- [x] Run focused tests.

### Task 2: List API

- [x] Add `GET /api/sessions`.
- [x] Add bulk `DELETE /api/sessions` and wire single/bulk UI deletion.
- [x] Return safe summaries; empty list without an owner cookie.
- [x] Add route tests for owner isolation, safe fields, and bulk delete.
- [x] Run focused tests.

### Task 3: UI hydration

- [x] Add a client fetcher for `/api/sessions` with shape validation.
- [x] Add client delete helpers for single and bulk deletion.
- [x] On load, merge server summaries with local sessions by ID.
- [x] Convert server-only text messages into display messages.
- [x] Keep rich local transcripts and reports when present.
- [x] Add helper tests for fetch validation, merge, and hydration decisions.
- [x] Run focused tests.

### Task 4: Docs and verification

- [x] Update tracker, master plan, and architecture reference.
- [x] Run full suite, tsc, lint, build.
- [x] Run live Playwright acceptance on the deployed feature branch.
- [x] Fresh review/PR (merged #22).

### Deferred

- Rich card/image persistence server-side.
- Cross-device rich-card restore.
- Removing all legacy local-only chats.
- Client report payload removal.
