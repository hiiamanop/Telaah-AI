# AI Engineer Portfolio Workspace

This directory contains the portfolio evidence for the Telaah-AI work.

## Artifacts

| Artifact | Purpose |
|---|---|
| `../AI_ENGINEER_PORTFOLIO.md` | As-is audit, to-be portfolio design, and an eight-week plan |
| `CASE_STUDY_TELAAH_AI.md` | Flagship engineering case study (draft, live baseline pending) |
| `RAG_PIPELINE.md` | Document RAG target architecture and current slice status |
| `EVAL_RUBRIC.md` | Golden set design, metrics, thresholds, and interpretation |
| `PUBLIC_RELEASE_CHECKLIST.md` | What to sanitize before publishing the repo |
| `ADR/` | Architecture decision records |
| `POSTMORTEMS/` | Failure analysis and verified fixes |
| `evals/` | Generated evaluation reports (`latest.md`, `latest.json`) |

## Code artifacts

- `src/lib/eval/` — golden set, metrics, runner, live adapter.
- `src/lib/rag/` — document chunking, IDX adapter, dense/BM25 hybrid index, retrieval and citations.
- `scripts/rag-index.ts` — guarded document indexing CLI.
- `scripts/rag-search.ts` — manual document retrieval CLI.
- `scripts/eval-documents.ts` — document retrieval evaluation CLI.
- `src/lib/agent/synthesis-context.ts` — typed context contract.
- `src/lib/agent/grounding.ts` — numeric and citation verification.
- `scripts/eval.ts` — guarded evaluation CLI.

## Current status

- Golden set: 37 questions across 12 categories.
- Unit tests: 64 files, 299 tests passing (plus 3 Python filing tests).
- Evaluation dry run: working.
- Document evaluation: fixture baseline 12/12, Recall@5 100%, MRR 1.000, nDCG@5 1.000.
- Live evaluation: pending `OPENROUTER_API_KEY`, a document index build, and a paid run.
- Comparison route: explicitly not wired into the live evaluator yet.
- Document RAG: slices 1-5 done plus cache invalidation (chunk model, IDX extraction, hybrid index, retrieval/rerank/context/citations, document evaluation). Live document baseline pending an index build.

## How to verify

```bash
npm test
npx tsc --noEmit
npm run eval
npm run eval -- --live   # requires OPENROUTER_API_KEY
```

## Next steps

1. Run the live baselines and publish them.
2. Expand the golden sets with hard negatives and multi-turn cases.
3. Evaluate an LLM or cross-encoder reranker.
4. Sanitize the public repository before publishing.
