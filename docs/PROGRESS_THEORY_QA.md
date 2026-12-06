# Theory QA Progress Tracker

**Last updated:** 2026-12-06  
**Branch:** `main` (merged PR #14)  
**Status:** Theory QA slice merged; live theory index populated; live smoke tests passed.

## Source of truth

- Full architecture spec: `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`
- Master delivery plan: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`
- Theory QA slice spec: `docs/superpowers/specs/2026-12-06-theory-qa-slice-design.md`
- Theory QA implementation plan: `docs/superpowers/plans/2026-12-06-theory-qa-integration.md`
- Runtime reference: `docs/ARCHITECTURE.md`

## Scope

Pure theory questions with an active report are answered from theory RAG with citations. Issuer-specific, report-relative, mixed theory+fact, image, and non-theory prompts keep the existing report path.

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
| Health | app/qdrant/scraper/redis/documents ok; Stockbit down |

The live answer currently uses the deterministic cited fallback in both API paths. This is the expected fail-safe behavior when model output validation rejects the generated text; retrieval and citation plumbing are live.

### Verification

| Check | Result |
|---|---|
| `npm test` | 388 passing / 78 files |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors; existing warnings only |
| `npm run build` | succeeds |

## Deferred

- Mixed theory + active issuer facts.
- Confirmed-symbol theory + report synthesis.
- Theory UI/evidence drawer.
- Theory golden-set evaluation.
- Persistent theory BM25.
- Theory answer cache.
- Full server-session UI migration.

## Next

1. Complete Context Engine: active-report ownership, cache scoping, concurrency CAS.
2. Add mixed theory + issuer-fact routing.
3. Add theory golden sets and isolation eval.
4. Improve document retrieval and data freshness.
5. Fine-tuning and portfolio packaging.
