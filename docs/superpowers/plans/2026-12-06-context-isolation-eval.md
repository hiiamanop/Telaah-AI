# Context Isolation Evaluation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Add offline and live context-isolation scenarios, runner, CLI, and committed reports.

**Spec:** `docs/superpowers/specs/2026-12-06-context-isolation-eval-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Offline mode uses the real session store with process-local cache; no mocks.
- Live mode uses session/display APIs only; no model calls.
- Unique owner/session IDs per run; cleanup after scenarios.
- Reports never include cookie values or full owner UUIDs.

### Task 1: Types and offline scenarios

- [x] Add scenario/result/run types.
- [x] Add 13 offline scenarios.
- [x] Add cleanup and unique IDs.
- [x] Run the scenarios through the runner.

### Task 2: Live HTTP scenarios

- [x] Add cookie-jar helpers and live scenario set.
- [x] Cover session, list, display, stale epoch, and bulk delete isolation.
- [x] Keep model calls out of live mode.

### Task 3: Runner and CLI

- [x] Add summary/by-category metrics.
- [x] Add `scripts/eval-context.ts` and `npm run eval:context`.
- [x] Inventory, `--offline`, `--live`, id/category filters.
- [x] Write timestamped reports and `latest-context-*` for full runs.

### Task 4: Tests and verification

- [x] Add runner/scenario tests.
- [x] Run offline eval 13/13.
- [x] Run live eval 5/5 against the webos pod at `127.0.0.1:3000`.
- [x] Full suite, tsc, lint, build.
- [x] Fresh review passed; PR opened.

### Deferred

- Browser-level two-device Playwright isolation.
- Qdrant multi-tenant isolation.
- Full auth/tenant isolation.
