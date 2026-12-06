# Evaluation Reports

Generated reports live here. Each live run writes:

- `baseline-<timestamp>.json` — raw scores and summary.
- `baseline-<timestamp>.md` — human-readable report.
- `latest.json` and `latest.md` — most recent run.

Run:

```bash
npm run eval                     # analysis inventory
npm run eval -- --live           # analysis pipeline against live data
npm run eval:docs -- --live      # document retrieval
npm run eval:theory -- --live    # theory routing/retrieval/answers (local Ollama)
npm run eval:context -- --offline
npm run eval:context -- --live --base-url=http://127.0.0.1:3000
```

Do not run live analysis/document evaluation in CI. It uses live market data; theory uses the local model. Live context evaluation mutates temporary sessions and consumes the `sessions` rate limit, so run it against a disposable or non-production owner.

## Baseline status

- Analysis evaluation: live baseline varies 30–33/37 across runs.
- Document evaluation: fixture 12/12; live retrieval baseline 6/12 (`latest-documents-live.md`).
- Theory evaluation: 27/27 live; 1/21 deterministic fallback (`latest-theory-live.md`).
- Context isolation: 12/12 offline; 5/5 live (`latest-context-offline.md`, `latest-context-live.md`).

## Reading the report

- **Retrieval coverage**: required evidence modules present.
- **Context coverage**: required fields present in the exact model context.
- **Numeric grounding**: answer numbers traceable to the context.
- **Citation coverage**: expected evidence ids cited.
- **Behavior checks**: required/forbidden terms, refusal, abstention.
- **Latency**: optional budget per question.

A low context coverage with high retrieval coverage points to the context contract. A low numeric grounding with high context coverage points to generation.
