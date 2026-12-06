# Mixed Theory + Issuer Facts Progress

**Last updated:** 2026-12-06  
**Branch:** `feat/mixed-theory-facts`  
**Status:** mixed routing, retrieval, cited answers, report context, and evaluation implemented; 10/12 live with 2 safe fallbacks.

## Source of truth

- Master plan: `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`
- Architecture: `docs/ARCHITECTURE.md`
- Full spec: `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`
- Reports: `docs/portfolio/evals/latest-mixed-fixture.*`, `latest-mixed-live.*`

## What changed

- [x] `routeMixedTheoryQuery` detects issuer + interpretation cues (`apa artinya`, `apakah`, `murah`, `valid`, `secara teori`, etc.).
- [x] Pure theory, pure facts, issuer narrative, advice, and out-of-domain guards stay on their existing paths.
- [x] Mixed QA retrieves domain-filtered theory separately from report facts.
- [x] `answerMixedQuestion` uses an explicit fact plane and theory plane.
- [x] Every issuer number must come from a fact source; every theory claim must cite a theory source.
- [x] Numeric grounding ignores citation IDs and checks generated numbers against fact sources only.
- [x] Advice/target-price language and unknown citations trigger a deterministic fallback.
- [x] Report synthesis accepts theory sources, keeps them in a separate context array, and exposes `report.theory`.
- [x] Theory corpus version is part of the report cache key for mixed prompts.
- [x] Golden set + fixture/live evaluator: `npm run eval:mixed`.

## Routing examples

| Question | Route |
|---|---|
| `Apa itu RSI?` | pure theory |
| `Berapa RSI BBCA?` | issuer fact |
| `RSI BBCA 61,9 apa artinya?` | mixed |
| `Apakah PER BBCA 18,5x murah?` | mixed |
| `Kenapa margin BBCA turun?` | issuer narrative (facts + docs) |
| `Saya harus beli BBCA sekarang?` | refusal |

## Evaluation

- Fixture: **12/12**, route/retrieval/fact/citation 100%, fallback 0.
- Live: **10/12** with local `qwen3.5:9b-q4_K_M`; 2 safe fallbacks. The DER answer cited an unknown theory id and the cashflow answer contained an ungrounded number, so both were replaced by the deterministic fallback. Live mode uses the live theory index and model; the fact plane is a deterministic fixture report so scoring isolates answer behavior.
- Questions: 9 mixed + 3 guards.
- Live report provenance includes git SHA, model, and theory collection.
- App route smoke: `POST /api/qa` for `RSI BBCA 61,9 apa artinya?` returned 200 with `ev_mixed_technical` + `theory_...` citations and `usedFallback: false`.

Live command on the host must override the container hostname:

```bash
LLM_BASE_URL=http://127.0.0.1:11434 npm run eval:mixed -- --live
```

## Verification

| Check | Result |
|---|---|
| `npm test` | 566 passing / 98 files |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors; existing warnings only |
| `npm run build` | succeeds |
| Mixed fixture | 12/12 |
| Mixed live | 10/12, 2 safe fallbacks |

## Remaining

1. Fresh review/PR.
2. Surface separate theory/fact citations in the rich UI (API already returns `theoryCitations`/`factCitations` and `report.theory`).
3. Add mixed questions to the full analysis evaluation.
4. Deterministic unit/period verifier remains a separate slice.
