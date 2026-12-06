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

- [ ] Add scenario/result/run types.
- [ ] Add 12 offline scenarios.
- [ ] Add cleanup and unique IDs.
- [ ] Run the scenarios through the runner.

### Task 2: Live HTTP scenarios

- [ ] Add cookie-jar helpers and live scenario set.
- [ ] Cover session, list, display, stale epoch, and bulk delete isolation.
- [ ] Keep model calls out of live mode.

### Task 3: Runner and CLI

- [ ] Add summary/by-category metrics.
- [ ] Add `scripts/eval-context.ts` and `npm run eval:context`.
- [ ] Inventory, `--offline`, `--live`, id/category filters.
- [ ] Write timestamped reports and `latest-context-*` for full runs.

### Task 4: Tests and verification

- [ ] Add runner/scenario tests.
- [ ] Run offline eval 12/12.
- [ ] Deploy branch and run live eval 5/5.
- [ ] Full suite, tsc, lint, build.
- [ ] Fresh review/PR.

### Deferred

- Browser-level two-device Playwright isolation.
- Qdrant multi-tenant isolation.
- Full auth/tenant isolation.
