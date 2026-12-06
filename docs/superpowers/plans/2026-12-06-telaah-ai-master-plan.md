# Telaah-AI Master Delivery Plan

> **For agentic workers:** Read the full spec and the active slice plan before touching code. Slice plans carry the TDD steps; this master plan carries scope, order, status, and gates.

**Goal:** Deliver the full Telaah-AI architecture described in the binding full spec, one testable slice at a time.

**Architecture:** Local-first IDX research terminal with three knowledge planes, a server-owned Context Engine, a cited theory/document RAG layer, deterministic verifier, separate evaluations, and a later fine-tuning loop.

**Tech Stack:** Next.js 14, TypeScript, Ollama `qwen3.5:9b-q4_K_M`, OpenCode Go embeddings, Qdrant, Redis, BM25/lexical fallback, Vitest, Podman.

**Spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`

**Runtime reference:** `docs/ARCHITECTURE.md`

## Scope Check

This spec covers multiple independent subsystems. It must be delivered through slice plans, one per subsystem, each producing working, testable software. This master plan decides order and gates; slice plans decide exact interfaces, tests, and commits.

Active and completed slice plans:

- Context Engine foundation: `docs/superpowers/plans/2026-12-06-context-engine-foundation.md`
- Theory knowledge foundation: `docs/superpowers/plans/2026-12-06-theory-knowledge-mvp.md`
- Theory answer integration: `docs/superpowers/plans/2026-12-06-theory-answer-integration.md`
- Theory QA integration: `docs/superpowers/plans/2026-12-06-theory-qa-integration.md`
- Theory QA slice spec: `docs/superpowers/specs/2026-12-06-theory-qa-slice-design.md`
- Active-report ownership: `docs/superpowers/plans/2026-12-06-active-report-ownership.md`
- Active-report spec: `docs/superpowers/specs/2026-12-06-active-report-ownership-design.md`
- Analysis cache scoping: `docs/superpowers/plans/2026-12-06-analysis-cache-scoping.md`
- Analysis cache scoping spec: `docs/superpowers/specs/2026-12-06-analysis-cache-scoping-design.md`
- Session concurrency CAS: `docs/superpowers/plans/2026-12-06-session-concurrency-cas.md`
- Session concurrency CAS spec: `docs/superpowers/specs/2026-12-06-session-concurrency-cas-design.md`
- Image report ownership: `docs/superpowers/plans/2026-12-06-image-report-ownership.md`
- Image report ownership spec: `docs/superpowers/specs/2026-12-06-image-report-ownership-design.md`
- Server-issued chat session IDs: `docs/superpowers/plans/2026-12-06-server-session-ids.md`
- Server-issued chat session IDs spec: `docs/superpowers/specs/2026-12-06-server-session-ids-design.md`
- Server-owned chat history: `docs/superpowers/plans/2026-12-06-server-owned-history.md`
- Server-owned chat history spec: `docs/superpowers/specs/2026-12-06-server-owned-history-design.md`
- Rich display persistence: `docs/superpowers/plans/2026-12-06-rich-display-persistence.md`
- Rich display persistence spec: `docs/superpowers/specs/2026-12-06-rich-display-persistence-design.md`
- Theory evaluation: `docs/superpowers/plans/2026-12-06-theory-evaluation.md`
- Theory evaluation spec: `docs/superpowers/specs/2026-12-06-theory-evaluation-design.md`
- Context isolation eval: `docs/superpowers/plans/2026-12-06-context-isolation-eval.md`
- Context isolation eval spec: `docs/superpowers/specs/2026-12-06-context-isolation-eval-design.md`

## Global Constraints

- No new dependency without explicit approval.
- TypeScript strict; use `@/*` alias.
- API routes thin; domain logic in `src/lib`.
- Numbers stay structured; theory/document text is retrieved.
- Theory answers cite `theory_...`; document answers cite `doc_...`.
- No current prices, issuer facts, flow, or trading levels inside theory collections.
- Session memory never enters global collections or cross-session caches.
- No secrets in code, logs, prompts, or tests.
- Every behavior change has a runnable test.
- Do not claim completion without fresh verification output.
- Every merged slice receives a fresh whole-branch review, except when the human partner explicitly waives it.

## Status Legend

- **Done** — merged to `main`, tests green.
- **Partial** — implemented on a branch or in runtime but not fully integrated/evaluated.
- **Planned** — designed, not implemented.
- **Blocked** — depends on a provider/session/ops item.

## Current Status Matrix

| Area | Status | Evidence / gap |
|---|---|---|
| Local Ollama inference | Done | `qwen3.5:9b-q4_K_M`, 100% GPU, 16k context, text + vision |
| OpenCode Go embeddings 4096 | Done | Qdrant document/theory dimensions 4096 |
| Document RAG collection | Done | 5,871 document chunks; 20 docs/symbol; clean rebuild |
| Context Engine session store | Done | owner/session store, signed cookie, session API |
| QA history isolation | Done | `/api/qa` server session history |
| Active-report ownership | Partial | text and image `/api/analyze` store the report; `/api/qa` prefers it; full UI migration pending |
| Analysis cache scoping | Done | exact key + Qdrant payload/filter/index session-scoped |
| Session CAS/concurrency | Done | Redis Lua CAS + insert-if-absent + retrying writes; 409 on exhausted conflicts |
| Theory corpus/chunking/store | Done | 10 docs, 41 chunks, Qdrant store |
| Theory routing/lexical fallback | Done | domain filters, 3-chunk budget, 2/domain cap |
| Theory answer service | Done | citations, validation, deterministic fallback |
| Theory `/api/analyze` no-symbol path | Done | pure conceptual questions |
| Theory `/api/qa` pure path | Done | merged in PR #14 |
| Mixed theory + issuer facts | Done | routing, separate theory/fact citations, numeric guard, report theory context; fixture 12/12, live 12/12 with 0 fallback |
| Theory Qdrant population | Done | 41 chunks, 4096 dims, four domains |
| Theory golden-set evaluation | Done | 27 questions; live route/retrieval/citation/safety 100%; 1/21 deterministic fallback |
| Context isolation evaluation | Done | 13 offline scenarios + 5 live HTTP scenarios; 18/18 (PR #27) |
| Session storage split | Done | meta/messages/display keys, atomic multi-key CAS, metadata-only list, lazy legacy migration (PR #28) |
| Harmonic knowledge collection | Blocked | empty after migration; re-ingest pending |
| Document retrieval quality | Partial | 11/12, Recall@5 91.7%, MRR 0.819, nDCG@5 0.844; BBCA margin corpus gap remains (PR #29) |
| Historical valuation snapshots | Planned | provider field missing for some issuers |
| DCF intrinsic value | Done | deterministic FCFF, TTM/annualized FCF, explicit assumptions, bear/base/bull, bank guard, report/context/UI integration (PR #31); production check ANTM available, BBCA unavailable, TLKM TTM |
| Stockbit flow | Partial | access token valid; refresh token unavailable, so a re-login is needed when access expires |
| Unit/period verifier | Partial | prompt rules + tests; deterministic verifier not complete |
| Fine-tuning | Planned | no dataset/training |
| Multi-user auth/tenant isolation | Planned | single-owner |
| Ollama/pod durability | Planned | not systemd/auto-start |

---

## Phase 0 — Architecture and process reset

**Status:** Done for the current architecture, maintained going forward.

- [x] Full architecture spec.
- [x] Runtime architecture reference.
- [x] Master plan.
- [x] Slice specs/plans for completed work.
- [ ] ADRs for Context Engine, theory, local model (as needed).
- [ ] Keep status matrix current after each merged slice.

**Gate:** No slice starts without a spec section and a plan path.

---

## Phase 1 — Context Engine completion

**Status:** Partial.

### 1.1 Active-report ownership
- [x] Store the active report/report ID server-side after text `/api/analyze`.
- [x] `/api/qa` prefers the session report; client report is fallback only.
- [x] Add owner/session isolation tests for report access.
- [x] Keep backward compatibility during UI migration.
- [x] Unify the image/legacy analysis path with active-report ownership.
- [ ] Remove the client report payload after full UI migration.

### 1.2 Analysis cache scoping
- [x] Add `sessionId` to exact report cache keys.
- [x] Add Qdrant `sessionId` filter/payload/index.
- [x] Keep global cache for session-agnostic callers.
- [x] Add exact-key and Qdrant isolation tests.

### 1.3 Concurrency
- [x] Add CAS/version checks for session writes.
- [x] Make session creation insert-if-absent and idempotent.
- [x] Preserve concurrent messages when the active symbol is unchanged.
- [x] Retry bounded read-modify-write operations; fail closed with 409.
- [x] Add overlapping append, stale-write, insert-idempotence, and reset-retry tests.

### 1.4 UI migration
- [x] Adopt server-issued session IDs for new chats.
- [x] Make the server list and text history authoritative; localStorage is a rich-display cache.
- [ ] Reset copilot context on symbol switches.

### 1.5 Rich display persistence
- [x] Add bounded `displayMessages` to the server session.
- [x] Add owner-scoped GET/PUT display API with CAS.
- [x] Hydrate rich cards/images on load/switch.
- [x] Clear display on symbol changes.
- [x] Add sanitizer, API, store, client, and mapping tests.

### 1.6 Context isolation evaluation
- [x] Add 13 offline owner/session/cache/CAS/display scenarios.
- [x] Add 5 live HTTP owner/session/display/bulk-delete scenarios.
- [x] Add `npm run eval:context` with offline/live modes and reports.
- [x] Offline 13/13; live 5/5 against the webos pod at `127.0.0.1:3000` (PR #27).

### 1.7 Session storage split
- [x] Split meta, messages, and display into separate keys.
- [x] Add atomic multi-key CAS for session writes.
- [x] Return metadata-only summaries from `GET /api/sessions`.
- [x] Fetch transcript/display on demand in the UI.
- [x] Lower display caps to 512 KB and 2 images.
- [x] Lazy-migrate legacy single-key sessions.
- [x] Real API/Redis smoke: split keys, metadata-only list, legacy migration.
- [x] Playwright acceptance: clear `localStorage`, reload, transcript and rich card restore from the server.

**Gate:** No cross-session or cross-owner leakage in tests; no lost-update regression.

---

## Phase 2 — Theory knowledge completion

**Status:** Partial.

### 2.1 Pure theory QA
- [x] Theory answer service with citations/fallback.
- [x] No-symbol `/api/analyze` theory path.
- [x] Pure-theory `/api/qa` branch.
- [x] Issuer registry gating and acronym handling.
- [x] Fresh review and merge (PR #14).

### 2.2 Live theory index
- [x] Run theory ingestion against Qdrant (41 chunks).
- [x] Verify collection count, dimensions (4096), domain payloads/indexes.
- [x] Run live theory search/QA smoke tests.
- [x] Document index version and re-ingest procedure.

### 2.3 Mixed theory + issuer facts
- [x] Route `mixed` questions with explicit interpretation cues.
- [x] Combine structured facts with domain-filtered theory.
- [x] Preserve separate citations and numeric grounding; deterministic period/unit verifier remains a follow-up.
- [x] Add mixed evaluation (fixture 12/12; live 12/12 with 0 fallback).
- [x] Expose `report.theory` and mixed QA citations.

### 2.4 Theory evaluation
- [x] Fundamental golden set.
- [x] Technical/risk/market golden set.
- [x] Citation/safety/route/keyword metrics.
- [x] Fixture and live baseline (27/27; fallback rate recorded).
- [x] Guard questions for issuer/report/advice/out-of-domain.

### 2.5 Harmonic knowledge
- [ ] Re-ingest `telaah_harmonic_knowledge`.
- [ ] Verify pattern/rule retrieval.
- [ ] Keep detection/levels in quant modules.

**Gate:** Theory index live; pure/mixed tests; no issuer/price leakage.

---

## Phase 3 — Data and retrieval quality

**Status:** Partial.

### 3.1 Document retrieval
- [x] BBCA governance/segment coverage.
- [ ] BBCA margin coverage (corpus gap: full annual-report MD&A not exposed).
- [x] TLKM strategy/prospect documents.
- [x] BUMI news documents.
- [x] Chunking/heading evaluation (701 → 13 headings on the BBCA filing).
- [x] Heuristic rerank evaluation; 6/12 → 11/12, Recall@5 91.7%.
- [ ] Cross-encoder rerank (deferred).

### 3.2 Data freshness and normalization
- [ ] Historical valuation snapshot store.
- [ ] Unit/currency/period normalization tests.
- [ ] BUMI-style document conversion guard.
- [ ] Stockbit refresh/fallback.
- [ ] Provider-lag handling.

### 3.3 Verifier
- [ ] Deterministic unit/period/currency verifier.
- [ ] Technical-level verifier.
- [ ] Repair/fallback policy tests.

**Gate:** Document retrieval baseline improves or gaps are explicitly accepted; no unit/period conversions in outputs.

---

## Phase 4 — Fine-tuning

**Status:** Planned.

- [ ] Build dataset from verified eval failures/corrections.
- [ ] Anonymize and remove raw session data.
- [ ] Train QLoRA adapter (rented GPU or smaller model).
- [ ] Evaluate base vs tuned on grounding, citations, refusal, latency.
- [ ] Deploy adapter locally with rollback.
- [ ] Model card and dataset card.

**Gate:** Tuned model does not regress grounding/citation; deployment is reversible.

---

## Phase 5 — Portfolio packaging

**Status:** Planned.

- [ ] Architecture diagram and ADR set.
- [ ] Reproducible local stack/runbook.
- [ ] Eval table and ablations.
- [ ] Failure analysis.
- [ ] Demo script.
- [ ] Model/data cards.
- [ ] Honest tradeoff write-up.

**Gate:** A reviewer can reproduce the stack, run tests, and understand both wins and limits.

---

## Phase 6 — Operations hardening

**Status:** Planned.

- [ ] Ollama `systemd --user` unit.
- [ ] Pod auto-start/restart policy.
- [ ] Eval lock cleanup/robustness.
- [ ] Health for session store, theory/document indexes, model availability.
- [ ] Backup/restore verification.
- [ ] Scheduled ingestion/index refresh.

**Gate:** Reboot recovery and health checks pass.

---

## Agent Operating Rules

1. **Read the full spec and active slice plan before coding.**
2. **TDD:** write the failing test, run it, implement, run it, commit.
3. **One slice at a time:** do not expand into a deferred subsystem.
4. **Update the status matrix** when a slice merges.
5. **Fresh whole-branch review** before merge, unless explicitly waived.
6. **No completion claim** without fresh test/tsc/lint/build output.
7. **No local-storage/session shortcuts** that contradict the Context Engine contract.
8. **No theory answer** may include issuer facts, prices, or trading levels.
9. **No cross-session cache** reuse.
10. **If the spec and plan conflict**, stop, rule explicitly, update the spec/plan, then continue.

---

## Definition of Done for a Slice

- Spec section exists and is linked from the slice plan.
- Task plan has exact files/interfaces/tests.
- Tests written red→green.
- Focused tests pass.
- Full suite, typecheck, lint, and build pass.
- Fresh review completed; Critical/Important fixed or explicitly ruled.
- Docs/status updated.
- Branch merged with a PR or local merge.
- No new secrets or data leakage.

---

## Current Execution

Active branch: `feat/mixed-theory-facts`

Completed:
- theory QA merged (PR #14) and theory index live (PR #15);
- active-report ownership merged (PR #16);
- analysis exact cache and Qdrant report cache session-scoped (PR #17);
- session writes use Redis Lua CAS with bounded retries and 409 conflicts (PR #18);
- image final-report and cache-hit paths persist active reports (PR #19);
- `main` at `edea541` rebuilt and deployed on `webos`; health and theory/QA smoke tests passed;
- new UI chats use server-issued session IDs; copilot shares the active session (PR #21);
- server session index, `GET /api/sessions`, and UI history hydration implemented (PR #22);
- `main` at `2e2551d` redeployed on `webos`; live Playwright acceptance passed;
- bounded rich-display persistence with owner-scoped GET/PUT and UI hydration (PR #24);
- theory golden set + fixture/live evaluation; 27/27 live, 1/21 fallback (PR #26);
- context isolation eval: 13/13 offline + 5/5 live (PR #27);
- session storage split: meta/messages/display keys, atomic multi-key CAS, metadata-only list, on-demand UI hydration; live 5/5 (PR #28, merged);
- document retrieval quality: 6/12 → 11/12; heading/index/rerank fixes; 5,871 chunks; index rebuilt on `webos` with `--all --rebuild` (PR #29, merged);
- mixed theory + issuer facts: routing, separate citations, report theory context, fixture 12/12, live 12/12 with 0 fallback (PR #30, merged);
- DCF intrinsic value: deterministic FCFF engine, TTM FCF, explicit assumptions, scenario + sensitivity output, bank and missing-data guards, report/context/UI integration (PR #31, merged and deployed at `4dc1add`);
- 582 tests / 99 files, tsc clean, lint clean, build passing.

Remaining:
- binary image storage for large attachments;
- client report payload removal;
- deterministic unit/period/currency verifier;
- fine-tuning, harmonic re-ingest, BBCA MD&A corpus, cross-encoder, historical valuation snapshots;
- ops hardening (Ollama/pod auto-start, backup/restore, scheduled refresh);
- demo scope frozen in `docs/DEMO_READINESS.md`.
