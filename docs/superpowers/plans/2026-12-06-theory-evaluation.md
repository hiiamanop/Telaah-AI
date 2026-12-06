# Theory Evaluation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. TDD steps.

**Goal:** Add a theory golden set, scoring runner, CLI, fixture/live modes, and committed baseline evidence.

**Spec:** `docs/superpowers/specs/2026-12-06-theory-evaluation-design.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Global Constraints

- No new dependencies.
- Theory answers stay pure-theory; no issuer facts, prices, or trading levels.
- Guard questions must remain on the issuer/report path.
- Fixture mode must be deterministic and service-free.
- Live reports must expose fallback rate.

### Task 1: Golden set and types

- [x] Add theory eval types and thresholds.
- [x] Add 27 questions across fundamental/technical/risk/market/guard.
- [x] Assert unique IDs and guard/domain split.
- [x] Run focused tests.

### Task 2: Metrics and runner

- [x] Score route, retrieval, citations, keywords, and safety.
- [x] Add fallback count/rate to the summary.
- [x] Add bounded-concurrency runner with generator-error isolation.
- [x] Add metrics/runner tests.
- [x] Run focused tests.

### Task 3: CLI and reports

- [x] Add `scripts/eval-theory.ts` and `npm run eval:theory`.
- [x] Add inventory, `--fixtures`, `--live`, id/category filters.
- [x] Write JSON/Markdown and `latest-theory-*` reports.
- [x] Run fixture mode (27/27).

### Task 4: Live baseline

- [x] Run live mode against Qdrant + configured model.
- [x] Record 27/27 route/retrieval/citation/safety.
- [x] Record deterministic fallback 1/21 (4.8%); 20/21 generated accepted.
- [x] Commit `latest-theory-live.*` and `latest-theory-fixture.*`.

### Task 5: Docs and verification

- [ ] Update theory/master trackers, status matrix, and architecture reference.
- [ ] Run full suite, tsc, lint, build.
- [ ] Fresh review/PR.

### Deferred

- Mixed theory+fact evaluation.
- LLM-as-judge scoring.
- Harmonic theory evaluation.
- Multi-turn theory evaluation.
