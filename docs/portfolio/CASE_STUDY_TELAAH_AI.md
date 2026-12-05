# Case Study: Telaah-AI

Status: draft. Live evaluation baseline pending an `OPENROUTER_API_KEY`.

## One-line summary

Telaah-AI is an IDX equity research terminal that combines structured market evidence, local quantitative analysis, and LLM synthesis into an evidence-grounded report with explicit data limitations.

## Problem and users

Indonesian retail investors have to stitch together prices, quarterly financials, foreign flow, insider filings, corporate actions, news, and commodity exposure from many sources. Most "AI stock" tools hide where the numbers came from. Telaah-AI targets a research workflow where the user can inspect the evidence behind every report.

Users:

- retail investors who want a fast, explainable company brief;
- the owner as a personal research terminal;
- technically curious users who prefer provenance over confident prose.

## Constraints and non-goals

- Market data comes from public, unofficial sources. Yahoo can lag or change shape.
- IDX filings are PDFs, sometimes scanned, sometimes in USD.
- Financial periods mix quarter and cumulative reporting; mixing them is a correctness bug.
- The product must never fabricate a missing value.
- Not investment advice, not a licensed real-time feed, no order execution.

## Architecture

```text
Next.js app (UI + API routes)
  ├─ classifier        symbol / intent / claims
  ├─ coordinator       capability-gated evidence plan
  ├─ synthesis-context typed context contract
  ├─ synthesizer       LLM synthesis + grounding verification
  ├─ Qdrant            semantic report cache + harmonic knowledge
  └─ Redis             exact cache, rate limits, chart stream

Market data plane
  ├─ Yahoo Finance     OHLCV, quarterly financials, valuation, peers, news
  └─ IDX scraper       foreign flow, profile, insider PDFs, suspensions, calendar
```

## Data and evidence plane

The coordinator fetches modules in parallel and gates each call by provider capability:

- company report: overview, valuation, financials, peers, ownership, management;
- 95 days of daily OHLCV for technical indicators;
- broker summary, foreign flow, corporate actions, insider filings;
- news, suspensions, quarterly financials, revenue segments.

It then computes deterministic local modules: financial health, FlowLens, technical indicators, insider clusters, commodity sensitivity, integrity score, and trading plan. Every module produces an `EvidenceRecord` with an id, source endpoint, as-of date, retrieval time, summary, and raw data.

## Retrieval design

Telaah-AI separates three kinds of knowledge:

| Knowledge | Example | Mechanism |
|---|---|---|
| Structured facts | price, revenue, PER, foreign flow | API/DB retrieval plus deterministic computation |
| Unstructured narrative | filings, news, research notes | planned document RAG (not built yet) |
| Static knowledge | harmonic patterns, ratios | Qdrant knowledge collection with keyword fallback |

Financial facts are intentionally not embedded as prose. Numbers, dates, units, and periods need filters and exactness, not cosine similarity. Vectors are used for semantic cache lookup and harmonic education, not as the source of truth for figures.

## Generation design

- The classifier extracts the ticker, intent, and up to five claims.
- The coordinator builds evidence for the intent and mode.
- `buildSynthesisContext` converts evidence into a typed JSON contract. It includes financial periods, valuation, peers, corporate actions, ownership, insider filings, news snippets, flow, technicals, liquidity, integrity, trading plan, and an evidence index for citations.
- The synthesizer sends that exact context to the model and requests a JSON response with `directAnswer`, `executiveSummary`, `usedEvidenceIds`, claim evaluations, open questions, and limitations.
- A grounding verifier checks numbers against the context and validates cited evidence ids.
- The fallback model and JSON repair path keep the pipeline alive when the primary model returns malformed output.

## Caching and freshness

- Exact cache: Redis plus in-memory fallback, keyed by day, prompt, mode, and symbol.
- Semantic cache: Qdrant cosine similarity, whole-report cache, data source and data version filters, seven-day freshness.
- Manual fundamental overrides: a newer filing period can bypass stale cached reports.
- Provider lag is surfaced as a data limitation instead of being silently ignored.

## Evaluation

The evaluation harness is in `src/lib/eval/`:

- 37 golden questions across financial facts, valuation, flow, technical, events, comparisons, harmonic knowledge, provider lag, out-of-scope requests, prompt injection, conversational, and sector routing.
- Metrics: retrieval coverage, context coverage, numeric grounding, citation coverage, keyword checks, abstention/refusal correctness, latency.
- A guarded CLI: `npm run eval` is a dry run; `npm run eval -- --live` uses real model calls and market data.
- Unit tests cover metrics, the golden set structure, the context contract, and the live adapter.

Document retrieval evaluation:

- 12 questions across risk, performance, strategy, corporate action, segment, cash flow, governance, equity, news, and filing.
- Metrics: recall@k, MRR, nDCG@k, evidence coverage, citation precision/recall, numeric grounding, keyword and abstention checks.
- Fixture baseline: 12/12 passed, Recall@5 100%, MRR 1.000, nDCG@5 1.000.
- Live baseline: pending a real index build and `npm run eval:docs -- --live`.

Main analysis baseline status: pending. The live run needs an API key and should be executed on this machine, not in CI.

## Failure modes

| Failure | Mitigation |
|---|---|
| Provider lags a quarter | `fundamentalUpdate` override plus freshness limitation |
| Scanned or unparsed filing | Mark `unparsed`; never invent values |
| Stale cache | Date and data-version filters; manual override bypass |
| Model cites unknown evidence | Grounding verifier flags invalid ids |
| Ungrounded number in prose | Numeric verifier flags it and adds a limitation |
| Broker summary unavailable | FlowLens degrades to foreign flow only |
| Prompt injection | Pre-LLM guard plus untrusted-input rules in prompts |

## Impact

- 215 TypeScript files, 64 test files, 299 tests passing at the time of this draft, plus Python scraper tests.
- Real data surface: 962 IDX symbols, foreign flow, insider PDFs, harmonic scanner, BSJP research, portfolio, alerts, Telegram brief.
- The project ships a working terminal, not a notebook demo.

## What I would do next

1. Run the live golden set and publish the baseline.
2. Build the document retrieval plane for filings and news with structure-aware chunks and hybrid retrieval.
3. Add a reranker and citation-aware context assembly.
4. Surface grounding metrics in the UI evidence drawer.
5. Expand the golden set with hard negatives and multi-turn questions.

## My contribution

_To be filled in honestly. If this is a team project, list the modules you personally designed, built, or reviewed._
