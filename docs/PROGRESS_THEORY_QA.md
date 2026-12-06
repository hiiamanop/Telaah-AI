# Theory QA Progress Tracker

**Last updated:** 2026-12-06  
**Branch:** `feat/mixed-theory-facts`  
**Status:** Theory QA merged and indexed; theory golden-set evaluation implemented; mixed theory+facts is implemented (see `docs/PROGRESS_MIXED_QA.md`).

## Source of truth

- Full architecture spec: `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`
- Master delivery plan: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`
- Theory QA slice spec: `docs/superpowers/specs/2026-12-06-theory-qa-slice-design.md`
- Theory QA implementation plan: `docs/superpowers/plans/2026-12-06-theory-qa-integration.md`
- Theory evaluation spec: `docs/superpowers/specs/2026-12-06-theory-evaluation-design.md`
- Theory evaluation plan: `docs/superpowers/plans/2026-12-06-theory-evaluation.md`
- Runtime reference: `docs/ARCHITECTURE.md`

## Scope

Pure theory questions with an active report are answered from theory RAG with citations. Pure theory uses theory RAG; mixed prompts combine report facts with theory in a separate context; issuer-specific, image, and non-theory prompts keep the report path.

## Progress

### Specification and planning

- [x] Full architecture spec created and linked.
- [x] Master delivery plan created and linked.
- [x] Theory QA slice spec created and linked.
- [x] Theory QA slice plan created and linked.
- [x] Plan references the full spec, slice spec, and master plan.

### Implementation

- [x] Theory answer service with citations and deterministic fallback.
- [x] No-symbol theory path in `/api/analyze`.
- [x] Pure-theory `/api/qa` branch.
- [x] Issuer registry + company-name gating.
- [x] Report-relative question guard.
- [x] Common-word/ticker collision guard (`laba`, `data`, etc.).
- [x] Advice/target-price guard in `/api/qa`.
- [x] All-bracket citation validation.
- [x] Session append exactly once.
- [x] Bank concept ordering before bank shortlist.
- [x] Image requests skip theory.

### Review fixes

| Finding | Severity | Status |
|---|---|---|
| Report-relative prompts routed to theory | Critical | Fixed |
| Common Indonesian words treated as tickers | Critical | Fixed |
| Advice guard missing in `/api/qa` | Important | Fixed |
| Foreign citation validation bypass | Important | Fixed |
| Test coverage for collisions/report context/advice | Important | Added |

### Integration

- [x] Final branch commit/push.
- [x] Pull request: #14.
- [x] Merge to `main`.
- [x] App image rebuilt from `main` and deployed.
- [x] `SESSION_SECRET` added on the server with `.env` backup.
- [x] Latest deploy at `main` `edea541` (PR #19); theory smoke passed after rebuild.

### Live theory index

- [x] Run `scripts/theory-index.ts` against Qdrant.
- [x] Collection `telaah_theory_chunks`: 41 points.
- [x] Vector size: 4096, Cosine.
- [x] Payload indexes: `language`, `domain`, `version`, `topic`.
- [x] Domain distribution: fundamental 17, technical 12, risk 8, market 4.
- [x] No chunks skipped.

### Live retrieval

| Query | Top result | Domain | Score |
|---|---|---|---|
| Apa itu RSI? | Indikator teknikal — RSI | technical | 0.724 |
| Apa itu PER? | Kerangka valuasi — PER | fundamental | 0.727 |
| Bagaimana menentukan stop loss? | Risiko per posisi | risk | 0.624 |
| Apa itu ARA/ARB? | ARA dan ARB | market | 0.699 |

### Live API smoke tests

| Endpoint | Result |
|---|---|
| `/api/analyze` “Apa itu RSI?” | 200; cited theory answer; no ticker request |
| `/api/qa` “Apa itu RSI?” with active report | 200; cited answer; `sessionId` returned |
| Health | app/qdrant/scraper/redis/documents ok; Stockbit access-only |

Generated theory answers are accepted on 20/21 live questions; rejected outputs fall back to the deterministic cited summary. Retrieval, citations, and the model path are live.

### Theory evaluation

- Golden set: 27 questions (fundamental 9, technical 6, risk 4, market 2, guard 6).
- Fixture mode: 27/27; lexical retrieval + deterministic fallback.
- Live mode (Qdrant + qwen3:8b via host Ollama): 27/27.
- Route/retrieval/citation/keyword/safety: 100% each.
- Deterministic fallback: 1/21 theory answers (4.8%); 20/21 generated answers accepted.
- Fallback case: `theory-cash-flow` (`validation_failed`).
- Live metadata records mode, model, collection, retrieval mode, and git SHA.
- Baseline artifacts: `docs/portfolio/evals/latest-theory-fixture.*`, `docs/portfolio/evals/latest-theory-live.*`.

### Verification

| Check | Result |
|---|---|
| `npm test` | 566 passing / 98 files |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors; existing warnings only |
| `npm run build` | succeeds |

## Deferred

- Confirmed-symbol theory + report synthesis.
- Theory UI/evidence drawer.
- Persistent theory BM25.
- Theory answer cache.
- Harmonic theory evaluation.

## Next

1. Surface separate mixed citations in the UI.
2. Add context-isolation evaluation.
3. Improve document retrieval and data freshness.
4. Fine-tuning and portfolio packaging.
