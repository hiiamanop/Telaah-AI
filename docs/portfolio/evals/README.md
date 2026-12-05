# Evaluation Reports

Generated reports live here. Each live run writes:

- `baseline-<timestamp>.json` — raw scores and summary.
- `baseline-<timestamp>.md` — human-readable report.
- `latest.json` and `latest.md` — most recent run.

Run:

```bash
npm run eval                 # inventory only
npm run eval -- --live       # real pipeline; requires OPENROUTER_API_KEY
```

Do not run live evaluation in CI. It uses paid model calls and live market data.

## Baseline status

- Main analysis evaluation: no live baseline yet. It requires `OPENROUTER_API_KEY`.
- Document evaluation: fixture baseline recorded (`latest-documents-fixture.md`): 12/12 passed, Recall@5 100%, MRR 1.000, nDCG@5 1.000.
- Live document baseline: pending a real index build (`npm run rag:index -- --symbol=BBCA`, then `npm run eval:docs -- --live`).

## Reading the report

- **Retrieval coverage**: required evidence modules present.
- **Context coverage**: required fields present in the exact model context.
- **Numeric grounding**: answer numbers traceable to the context.
- **Citation coverage**: expected evidence ids cited.
- **Behavior checks**: required/forbidden terms, refusal, abstention.
- **Latency**: optional budget per question.

A low context coverage with high retrieval coverage points to the context contract. A low numeric grounding with high context coverage points to generation.
