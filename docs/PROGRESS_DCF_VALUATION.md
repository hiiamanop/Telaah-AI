# DCF Intrinsic Value Progress

**Last updated:** 2026-12-06  
**Branch:** `feat/dcf-valuation`  
**Status:** merged in PR #31 and deployed on `webos` at `4dc1add`. Deterministic FCFF DCF is integrated into reports, synthesis context, and the valuation UI. Banks/financials and insufficient-data cases return `unavailable`; no intrinsic value is fabricated.

## Source of truth

- Engine: `src/lib/quant/dcf.ts`
- Tests: `src/lib/quant/__tests__/dcf.test.ts`
- UI: `src/components/DcfModule.tsx`
- Report type: `src/lib/agent/types.ts` (`dcf?: DcfResult`, `REPORT_DATA_VERSION` 10)
- Coordinator: `src/lib/agent/coordinator.ts` (`ev_dcf_01`)
- Synthesis context: `src/lib/agent/synthesis-context.ts` (`context.dcf`)
- Runtime reference: `docs/ARCHITECTURE.md` §5.4.1
- Master plan: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## Method

Five-year FCFF DCF with explicit assumptions:

| Input | Default / rule |
|---|---|
| FCF | TTM sum when the last four quarters have FCF; otherwise latest quarter × 4 with a visible warning |
| Growth | Revenue YoY, clamped to −5%…25%; missing growth uses 5% with a warning |
| Discount rate | 11% |
| Terminal growth | 3% |
| Forecast horizon | 5 years |
| Shares | Reported ordinary shares, then provider listing shares, then market cap ÷ price (flagged as an estimate) |
| Net debt | Total debt − cash; missing either input returns `unavailable` |
| Scenarios | Bear (−5pp growth, +2pp discount, −1pp terminal), base, bull (+5pp growth, −1pp discount, +0.5pp terminal) |
| Sensitivity | 3×3 grid around base discount/terminal assumptions |

## Guards

- Bank/financial issuers are rejected by sector, industry, or issuer name. The issuer-name check matters because the open-market snapshot can omit sector/industry; the IDX company-name map supplies "Bank Central Asia Tbk" for BBCA. This was caught in real-data acceptance.
- Non-positive FCF, missing shares, missing net debt, and missing price are handled explicitly. Missing price removes upside; it does not invent a price.
- Output is framed as assumption scenarios, never a target price or buy/sell recommendation.
- The synthesis prompt may cite `ev_dcf_01` and must state the FCF basis, growth, discount rate, and terminal growth when discussing DCF.

## Acceptance

Real open-market evidence collection (Yahoo provider, no fixture):

| Symbol | Result | Evidence |
|---|---|---|
| ANTM | `available` | 5 quarterly periods; latest FCF Rp 2.20T; shares 24.03B; net cash; base Rp 4,584.39/share, bear Rp 2,860.24, bull Rp 6,795.21; data quality `medium` because the four-quarter FCF history was incomplete |
| BBCA | `unavailable` | DCF guard fired from issuer name despite missing provider sector: "DCF tidak cocok untuk bank/jasa keuangan" |

### Production acceptance (2026-12-06)

Deployed at `4dc1add` on `webos`:

- `/api/health`: app/Redis/Qdrant/scraper ok, Stockbit degraded (known token limitation), documents 5,871 chunks.
- `POST /api/analyze` ANTM: HTTP 200, `report.dcf.status = available`, `ev_dcf_01` present, `dataVersion = 10`.
- `POST /api/analyze` BBCA: HTTP 200, `report.dcf.status = unavailable` with the bank reason and no scenarios.
- `POST /api/analyze` TLKM: HTTP 200, `report.dcf.status = available`, `fcfBasis = ttm`, data quality `high`.
- Mixed `/api/qa` "RSI ANTM 52,5 apa artinya?": HTTP 200, `usedFallback = false`, theory citation `theory_...`, fact citation `ev_tech_01`.
- Pure theory `/api/qa` "Apa itu PER?": HTTP 200 with cited theory answer.
- Session create/list, active symbol, and rich-display PUT/GET returned the report including `dcf`.

## Verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm test` | 582 passing / 99 files |
| `npm run lint` | 0 errors (existing warnings only) |
| `npm run build` | passes |
| DCF unit tests | 16 cases |

## Limits

- A single missing quarter downgrades FCF to quarterly × 4; this is labeled and should be treated as a rough estimate.
- Net debt is a simple debt-minus-cash calculation; leases, minority interests, and pension liabilities are not adjusted.
- The discount rate is a fixed explicit assumption, not a computed WACC.
- Terminal value dominates the result; the sensitivity grid exists to make that visible.
- The engine has no mid-year convention, no working-capital normalization, and no segment-level DCF.
