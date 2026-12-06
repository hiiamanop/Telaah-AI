# Demo Readiness and Scope Freeze

**Date:** 2026-12-06  
**Goal:** Production runs end-to-end for the demo. Finish only the features that protect the demo path; record everything else as post-demo work.

## Demo path (must work)

1. Open the terminal and start a new session.
2. Analyze a non-bank issuer (`ANTM`): profile, financials, technical, valuation, DCF card.
3. Analyze a bank (`BBCA`): report still renders; DCF card states why it is unavailable.
4. Ask a pure theory question (for example, "Apa itu PER?").
5. Ask a mixed theory + issuer fact question (for example, "RSI ANTM 61,9 apa artinya?").
6. Refresh the page: transcript and rich card restore from the server session.
7. Health endpoint reports app, Redis, Qdrant, scraper, and document count.

## Closed for this demo

- **DCF intrinsic value**: deterministic FCFF, TTM FCF or labeled quarterly annualization, explicit assumptions, bear/base/bull, 3×3 sensitivity, unavailable states.
- **Bank/financial guard**: sector, industry, and issuer-name detection; real-data check caught missing Yahoo sector metadata for BBCA.
- **Report integration**: `report.dcf`, `ev_dcf_01`, synthesis `context.dcf`, `DcfModule` card.
- **Core E2E already on `main`**: session store and CAS, active-report ownership, cache scoping, document RAG, theory QA, mixed theory+facts, context-isolation eval.
- **Demo documentation**: this scope freeze and DCF progress record.

## Deferred backlog (post-demo)

| Item | Why deferred | Priority |
|---|---|---|
| Fine-tuning / QLoRA | Needs a clean dataset, GPU, and base-vs-tuned evaluation | Later |
| Multi-user auth and tenant isolation | Current design is single-owner; not needed for a controlled demo | Later |
| Harmonic knowledge re-ingest | Collection is empty; needs source documents | After demo |
| BBCA MD&A corpus gap / cross-encoder | External corpus coverage; reranking is already 11/12 | After demo |
| Deterministic unit/period/currency verifier | Prompt rules and tests exist; full verifier is a quality project | High, after demo |
| Historical valuation snapshots | Provider field missing for some issuers | Medium |
| Binary image/object storage | Inline caps work for the demo; large attachments need storage | Medium |
| Client report payload removal / full UI migration | Current active-report ownership works; cleanup is not demo-blocking | Medium |
| Copilot context reset on symbol switch | Edge case; can be handled by starting a new chat in the demo | Low |
| Separate theory/fact citation UI | API returns separate citations; UI polish is post-demo | Medium |
| Stockbit refresh/fallback | Access token has no refresh token; manual renewal only | Blocked |
| Ops hardening (systemd, pod auto-start, backup/restore) | Pod is up for the demo; durability is post-demo | High, after demo |
| DCF WACC/mid-year/lease adjustments | Current fixed-assumption model is explicit and safe | Later |

## Known limitations to state honestly

- DCF is an assumption scenario, not a target price or recommendation.
- A missing quarter downgrades FCF to quarterly ×4; the warning is visible.
- DCF is unavailable for banks/financials by design.
- BBCA document retrieval still has a margin/MD&A corpus gap.
- Stockbit flow depends on a manual token refresh.
- Fine-tuning has not been done; the demo uses the base local model.

## Acceptance commands

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```

Production smoke on the host:

```bash
curl -sS http://127.0.0.1:3000/api/health
curl -sS -X POST http://127.0.0.1:3000/api/analyze \
  -H 'content-type: application/json' \
  -d '{"prompt":"Analisis ANTM","mode":"quick"}'
```

Check the response for `report.dcf.status`, `report.dcf.scenarios.base`, `report.evidenceRecords[].id = ev_dcf_01`, and HTTP 200.

## Go / no-go

**Go** if the checks above pass and the terminal loads with a fresh session.  
**No-go** if health is degraded beyond Stockbit, Qdrant/document count is wrong, or `/api/analyze` cannot produce a report for a non-bank issuer.
