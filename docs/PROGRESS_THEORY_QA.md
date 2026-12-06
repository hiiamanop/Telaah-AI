# Theory QA Progress Tracker

**Last updated:** 2026-12-06  
**Branch:** `feat/theory-qa-integration`  
**Status:** Implementation and review fixes complete; integration pending.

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

### Verification

| Check | Result |
|---|---|
| `npm test` | 388 passing / 78 files |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors; existing warnings only |
| `npm run build` | succeeds |

### Integration

- [ ] Final branch commit/push.
- [ ] Pull request.
- [ ] Merge to `main`.

## Deferred

- Mixed theory + active issuer facts.
- Confirmed-symbol theory + report synthesis.
- Theory UI/evidence drawer.
- Theory golden-set evaluation.
- Populating `telaah_theory_chunks`.
- Persistent theory BM25.
- Theory answer cache.
- Full server-session UI migration.

## Next after merge

1. Populate `telaah_theory_chunks` on the server.
2. Verify 4096 dimensions, domain payloads, and chunk count.
3. Run live `theory-search` and `/api/qa` “Apa itu RSI?” smoke tests.
4. Move to Context Engine completion in the master plan.
