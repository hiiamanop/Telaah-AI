# Demo Readiness and Scope Freeze

**Date:** 2026-12-06  
**Status:** **GO** for the controlled demo; production is live at `4dc1add`.  
**Goal:** Production runs end-to-end for the demo. Finish only the features that protect the demo path; record everything else as post-demo work.

## Demo path (must work)

1. Open the terminal and start a new session.
2. Analyze a non-bank issuer (`ANTM`): profile, financials, technical, valuation. Open the **Rekan Sektor** tab for the DCF card.
3. Analyze a bank (`BBCA`): report still renders; the **Rekan Sektor** DCF card states why it is unavailable.
4. Ask a pure theory question (for example, "Apa itu PER?").
5. Ask a mixed theory + issuer fact question (for example, "RSI ANTM 52,5 apa artinya?").
6. Refresh the page: transcript and rich card restore from the server session.
7. Health endpoint reports app, Redis, Qdrant, scraper, and document count.

## Closed for this demo

- **DCF intrinsic value**: deterministic FCFF, TTM FCF or labeled quarterly annualization, explicit assumptions, bear/base/bull, 3×3 sensitivity, unavailable states. Merged in PR #31 and deployed.
- **Bank/financial guard**: sector, industry, and issuer-name detection; real-data check caught missing Yahoo sector metadata for BBCA.
- **Report integration**: `report.dcf`, `ev_dcf_01`, synthesis `context.dcf`, `DcfModule` card.
- **Core E2E already on `main`**: session store and CAS, active-report ownership, cache scoping, document RAG, theory QA, mixed theory+facts, context-isolation eval.
- **Demo documentation**: this scope freeze, DCF progress record, and the 15-slide evaluation deck at `docs/Telaah-Evaluation-Deck.pptx`.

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

## Production verification (2026-12-06)

| Check | Result |
|---|---|
| `GET /api/health` | `ok: true`, app/Redis/Qdrant/scraper ok, Stockbit degraded (known token limit), documents **5,871 chunks** |
| Local page | HTTP 200 |
| Public page `https://telaah.hiiamanop.my.id` | HTTP 200 |
| `POST /api/analyze` ANTM | HTTP 200; `dcf.status=available`, basis `annualized_quarter`, base **Rp 4,584.39**, `ev_dcf_01` present, `dataVersion=10` |
| `POST /api/analyze` BBCA | HTTP 200; `dcf.status=unavailable`, no scenarios, bank reason returned |
| `POST /api/analyze` TLKM | HTTP 200; `dcf.status=available`, basis `ttm`, quality `high`, base **Rp 4,453.15** |
| Mixed `/api/qa` (RSI ANTM 52,5) | HTTP 200; `usedFallback=false`; theory `theory_...` and fact `ev_tech_01` citations |
| Pure theory `/api/qa` ("Apa itu PER?") | HTTP 200; cited theory answer |
| Session create/list | HTTP 200; session listed with `activeSymbol=TLKM`, title `Analisis TLKM` |
| Rich display PUT/GET | HTTP 200; stock card restored with full report and DCF status |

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

**Go** — the checks above passed on `4dc1add`. The only degraded component is Stockbit, which is a known manual-token limitation and not on the critical demo path.  
**No-go** if health is degraded beyond Stockbit, Qdrant/document count is wrong, or `/api/analyze` cannot produce a report for a non-bank issuer.
