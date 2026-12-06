# Evaluation Reports

Generated reports live here. Each live run writes timestamped files plus the `latest-*` pair:

- `baseline-*` — analysis evaluation.
- `documents-*` — document retrieval; `theory-*` and `context-*` follow the same pattern.
- `latest-*` is the only committed copy; timestamped files are gitignored.

Run:

```bash
npm run eval                     # analysis inventory
npm run eval -- --live           # analysis pipeline against live data
npm run eval:docs -- --live      # document retrieval
npm run eval:theory -- --live    # theory routing/retrieval/answers (local Ollama)
npm run eval:mixed -- --fixtures
npm run eval:mixed -- --live
npm run eval:context -- --offline
npm run eval:context -- --live --base-url=http://127.0.0.1:3000
```

Do not run live analysis/document evaluation in CI. It uses live market data; theory uses the local model. Live context evaluation mutates temporary sessions and consumes the `sessions` rate limit: a full run makes about 22 guarded writes (`sessions` limit is 30/min). The client retries a 429 after `Retry-After` (up to 90s), so a rerun within the same minute can take up to a minute.

## Baseline status

- Analysis evaluation: live baseline varies 30–33/37 across runs.
- Document evaluation: fixture 12/12; live retrieval 11/12, Recall@5 91.7%, MRR 0.819, nDCG@5 0.844 (`latest-documents-live.md`).
- Theory evaluation: 27/27 live; 1/21 deterministic fallback (`latest-theory-live.md`).
- Mixed theory + facts: 12/12 fixture; 10/12 live with 2 safe fallbacks (`latest-mixed-fixture.md`, `latest-mixed-live.md`).
- Context isolation: 13/13 offline; 5/5 live (`latest-context-offline.md`, `latest-context-live.md`).

## Reading the report

- **Retrieval coverage**: required evidence modules present.
- **Context coverage**: required fields present in the exact model context.
- **Numeric grounding**: answer numbers traceable to the context.
- **Citation coverage**: expected evidence ids cited.
- **Behavior checks**: required/forbidden terms, refusal, abstention.
- **Latency**: optional budget per question.

A low context coverage with high retrieval coverage points to the context contract. A low numeric grounding with high context coverage points to generation.
