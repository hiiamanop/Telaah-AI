# Telaah-AI Architecture

Status: runtime architecture after the document RAG update. Live production baselines are still pending.

This document explains how Telaah-AI works as a system: request lifecycle, evidence planes, document retrieval, synthesis, grounding, caching, evaluation, and current boundaries.

Related documents:

- `docs/portfolio/RAG_PIPELINE.md` — document RAG implementation and slice status.
- `docs/portfolio/EVAL_RUBRIC.md` — golden sets, metrics, and interpretation.
- `docs/portfolio/CASE_STUDY_TELAAH_AI.md` — engineering case study.
- `docs/CD_SELF_HOSTED.md` — delivery and rollback.
- `docs/PHASE2_IDX_SCRAPER.md` — IDX scraper and data-source limits.
- `docs/portfolio/ADR/` — architecture decision records.

---

## 1. Executive summary

Telaah-AI is an IDX equity research terminal that combines:

1. **Structured evidence** from market APIs and local quantitative modules.
2. **Document evidence** from IDX filings, announcements, and future news ingestion.
3. **LLM synthesis** over a typed context.
4. **Grounding verification** for numbers and citations.
5. **Evaluation** for retrieval and generation quality.

The architecture separates three kinds of knowledge:

| Knowledge | Examples | Plane |
|---|---|---|
| Structured facts | price, revenue, PER, foreign flow | API + local quant |
| Unstructured narrative | filings, announcements, news | document RAG |
| Static knowledge | harmonic patterns, ratios | small knowledge base |

The central rule is: **numbers stay structured; narrative is retrieved; synthesis must cite what it used.**

---

## 2. System context

```text
┌─────────────────────────────────────────────────────────────┐
│ Interaction                                                 │
│ Web UI (chat, report canvas, chart, evidence drawer)        │
│ Telegram bot                                                │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│ API                                                         │
│ /api/analyze · /api/qa · /api/compare · /api/telegram       │
│ /api/chart · /api/screener · /api/harmonic · /api/health    │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│ Agent runtime                                               │
│ guards → cache → classifier → coordinator → document RAG →  │
│ synthesis context → synthesizer → grounding → report        │
└───────────────┬───────────────────────────────┬─────────────┘
                │                               │
┌───────────────▼──────────────┐  ┌─────────────▼─────────────┐
│ Structured evidence plane    │  │ Document RAG plane        │
│ Yahoo · IDX scraper · quant  │  │ ingest · chunk · index ·  │
│                              │  │ retrieve · rerank · cite  │
└──────────────────────────────┘  └───────────────────────────┘
                │                               │
┌───────────────▼───────────────────────────────▼─────────────┐
│ Storage                                                     │
│ Redis exact cache · Qdrant report cache · Qdrant document   │
│ collection · BM25 JSON snapshot · file cache · localStorage │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ Evaluation plane (offline)                                  │
│ analysis golden set · document golden set · metrics · CLI   │
└─────────────────────────────────────────────────────────────┘
```

Deployment topology, CI, and rollback are described in `docs/CD_SELF_HOSTED.md`. This document focuses on runtime behavior.

---

## 3. Runtime layers

| Layer | Responsibility | Key modules |
|---|---|---|
| Interaction | Render chat, reports, charts, evidence | `src/app/page.tsx`, `src/components/*` |
| API | Validate transport, rate limits, route requests | `src/app/api/*/route.ts` |
| Agent orchestration | Guards, cache, classification, evidence plan, synthesis, grounding | `src/lib/agent/*` |
| Structured evidence | Fetch and compute market facts | `src/lib/market/*`, `src/lib/quant/*` |
| Document RAG | Ingest, chunk, index, retrieve, rerank, cite | `src/lib/rag/*`, `scraper/*` |
| Storage | Cache and persistence | `src/lib/storage/*`, `src/lib/vector/*`, `data/*` |
| Evaluation | Measure analysis and document retrieval | `src/lib/eval/*`, `scripts/eval*.ts` |

---

## 4. Request lifecycle: `/api/analyze`

The main text path is implemented in `src/lib/agent/analysis-service.ts`.

```text
prompt
 1. sanitize + prompt-injection guard
 2. shortcuts: harmonic / sector / conversational
 3. exact cache
 4. semantic cache
 5. classifier
 6. symbol confirmation
 7. exact + semantic cache again with target symbol
 8. coordinator: structured evidence
 9. document retrieval (conditional)
10. build synthesis context
11. LLM synthesis
12. grounding verification
13. cache write
14. report + evidence drawer
```

### 4.1 Guard and shortcuts

Before any LLM call:

- `sanitizeUserPrompt` limits input to 4,000 characters, normalizes Unicode, strips control characters, and collapses whitespace.
- Prompt-injection patterns are rejected.
- Harmonic learning questions without a confirmed symbol are answered from the harmonic knowledge base.
- Bank-sector shortlist requests are answered by a deterministic shortlist builder.
- Greetings and thanks are answered conversationally.

These paths avoid unnecessary model and data-provider calls.

### 4.2 Cache lookup

Exact cache key:

```text
terminal:exact:{WIB date}:sha256(prompt|mode|symbol|ragVersion)
```

- TTL: 18 hours.
- `ragVersion` is included only when the prompt routes to documents.
- A newer manual fundamental update bypasses the cache.

Semantic cache:

- Qdrant collection `telaah_intelligence_cache`.
- Cosine similarity threshold: 0.88.
- Freshness: 7 days.
- Filters:
  - `dataSource`
  - `dataVersion`
  - `symbol`
  - `mode=full` when a full report is required
  - `ragVersion` for document-routed prompts
- Points with `synthesisFailed=true` are excluded.

A cache hit returns the full report with `fromVectorCache=true`.

### 4.3 Classification

`classifier.ts` extracts:

- IDX symbol;
- intent: `claim_check`, `news_event`, `company_overview`, `thesis_review`, `market_technical`;
- up to five atomic claims.

A direct lookup fast path bypasses the classifier. A regex fallback handles model failure.

### 4.4 Structured evidence collection

`coordinator.ts` builds and executes an evidence plan.

Capability gating means a module is only fetched when the provider supports it. Fetches run in parallel:

- company report sections;
- 95 days of daily OHLCV;
- broker summary;
- foreign flow;
- corporate actions;
- insider filings;
- news;
- suspensions;
- quarterly financials;
- revenue segments.

Local quantitative modules then derive:

- financial health;
- FlowLens;
- technical indicators;
- insider clusters;
- commodity sensitivity;
- integrity score;
- trading plan.

Every module that contributes evidence creates an `EvidenceRecord`:

```ts
{
  id: string;
  module: string;
  sourceEndpoint: string;
  asOfDate: string;
  retrievedAt: string;
  summary: string;
  rawData?: unknown;
}
```

The coordinator also records:

- provider errors;
- unavailable modules;
- provider financial lag versus the latest completed quarter;
- manual fundamental updates that are newer than provider data.

### 4.5 Document retrieval decision

`routeDocumentQuery` decides whether the prompt needs document evidence.

It routes to documents when:

- the prompt is narrative (`kenapa`, `alasan`, `risiko`, `strategi`, `prospek`, `manajemen`, `segmen`, `dividen`, `laporan`, `ekuitas`, `arus kas`, `tata kelola`, `kinerja`, etc.);
- the prompt mentions news or filings;
- the intent is `news_event` or `thesis_review`;
- an explicit override is given.

It keeps simple facts in the structured plane, for example:

- “Berapa laba bersih BBCA?”
- “Harga BBCA berapa?”
- “RSI BBCA sekarang?”

The route also builds a document filter:

```ts
{
  symbol?: string;
  kinds?: Array<"filing" | "news">;
  sources?: string[];
  periodEnd?: string;
  publishedFrom?: string;
  publishedTo?: string;
}
```

### 4.6 Synthesis

`buildSynthesisContext` converts structured evidence and retrieved documents into one typed object.

`synthesizeIntelligenceReport` sends that object to the model and requests a JSON response containing:

- direct answer;
- executive summary;
- `usedEvidenceIds`;
- claim evaluations with per-claim `evidenceIds`;
- open questions;
- limitations.

### 4.7 Grounding

`verifySynthesisGrounding` checks:

- every meaningful number in the answer against the context;
- every cited evidence id against `context.evidence` and `context.documents`.

The result is attached to the report as `grounding`.

### 4.8 Cache write

- Exact cache: 18 hours.
- Qdrant semantic cache: full report payload plus `dataSource`, `dataVersion`, `ragVersion`.

---

## 5. Structured evidence plane

### 5.1 Provider abstraction

`MarketDataProvider` exposes capability flags and normalized methods:

- company report;
- quarterly financials;
- daily OHLCV;
- broker summary;
- foreign flow;
- corporate actions;
- filings;
- news;
- suspensions;
- segments;
- broker registry.

`OpenMarketProvider` combines:

```text
OpenMarketProvider
  ├─ YahooClient
  │    OHLCV, quarterly financials, valuation,
  │    peers, news, FX, corporate actions
  └─ ScraperClient
       IDX foreign flow, profile, insider PDFs,
       announcements, suspensions, calendar,
       document extraction
```

### 5.2 Capability gating

A module is fetched only when the provider declares support. This prevents:

- empty modules from being mistaken for zero values;
- unnecessary network calls;
- false confidence when a free source is unavailable.

Unavailable data is recorded as a limitation, never fabricated.

### 5.3 Deterministic quant modules

| Module | Purpose |
|---|---|
| `quant/financials.ts` | margins, growth, solvency, period normalization |
| `quant/flow.ts` | foreign flow, broker cohorts, bandarmology summary |
| `quant/indicators.ts` | SMA, EMA, RSI, MACD, trend, volume |
| `quant/insider.ts` | insider cluster detection |
| `quant/commodity.ts` | commodity issuer sensitivity |
| `quant/integrity.ts` | red-flag scoring |
| `quant/tradingPlan.ts` | support/resistance, horizons, risk/reward |

These modules are deterministic and testable without an LLM.

---

## 6. Document RAG plane

### 6.1 Ingestion

```text
IDX announcement
  → scraper lookup
  → validate IDX attachment URL
  → download PDF
  → pypdf extraction page by page
  → normalized document payload
  → SourceDocument
```

Endpoints and modules:

- `GET /v1/idx/announcement-document/{symbol}?announcement_id=...`
- `scraper/filing_document.py`
- `src/lib/market/scraper-client.ts`
- `src/lib/rag/idx-filings.ts`

Rules:

- Scanned or unparseable PDFs are marked `unparsed`.
- No text is invented.
- Foreign or non-IDX attachment URLs are rejected.
- Extraction is text-only; tables are supported by the chunk model when provided, but PDF table geometry is not reconstructed yet.

### 6.2 Chunking

`src/lib/rag/chunk.ts`:

- normalizes text;
- detects headings (uppercase, numbered, `BAB`, `PASAL`, markdown);
- splits by section;
- splits long sections into windows with overlap;
- merges tiny tails;
- keeps tables as table chunks;
- repeats headers when a table is split;
- attaches parent text when a section is split;
- preserves page numbers when page input exists;
- assigns deterministic document and content hashes.

### 6.3 Index

Two indexes are used together:

| Index | Location | Strength |
|---|---|---|
| Dense | Qdrant `telaah_document_chunks` | semantic similarity |
| Sparse | BM25 JSON snapshot | exact terms, tickers, numbers, section names |

Dense payload indexes:

- `symbol`
- `kind`
- `source`
- `periodEnd`
- `publishedAtTs`
- `documentHash`
- `chunkId`

BM25 stores:

- term frequencies;
- document frequencies;
- average length;
- document chunks.

The `DocumentIndex` facade:

1. deduplicates chunks by id;
2. adds them to BM25;
3. embeds `title + section + text`;
4. upserts dense vectors;
5. degrades to sparse-only when embeddings fail.

### 6.4 Retrieval

```text
query
  → route + filter
  → dense candidates
  → BM25 candidates
  → reciprocal rank fusion
  → heuristic rerank
  → context assembly
```

Fusion:

- Reciprocal Rank Fusion, `k = 60`.
- Candidate limit: `max(limit * 4, 20)`.

Rerank score:

```text
fusedScore
+ 0.6 * lexicalOverlap
+ phraseBonus
+ recencyBonus
+ sectionBonus
+ titleBonus
```

This is deterministic and does not call another model. It is not a cross-encoder.

Context assembly:

- maximum 5 documents;
- maximum 6,000 characters;
- deduplication by `documentId:section`;
- stable evidence id: `doc_<contentHash prefix>`;
- includes title, section, page, publish date, source URL, text, parent text, score.

### 6.5 Citation ids

Every document chunk that reaches the model has an evidence id such as:

```text
doc_a1b2c3d4e5f6
```

The model must cite these ids in `usedEvidenceIds` and per-claim `evidenceIds`.

Grounding then validates:

- the id exists in the context;
- the answer's numbers are present in the context.

### 6.6 Index lifecycle

- Index build: `npm run rag:index -- --symbol=BBCA`.
- Search: `npm run rag:search -- --symbol=BBCA --query="risiko likuiditas"`.
- Snapshot: `data/rag_index/bm25.json`.
- Dense index: Qdrant collection.
- Version: BM25 snapshot mtime and size, or `RAG_INDEX_VERSION`.

Rebuilding the index changes the version, which invalidates narrative report caches.

---

## 7. Synthesis context

`src/lib/agent/synthesis-context.ts` builds a typed context that includes:

- issuer identity, sector, market cap;
- financials: latest period, margins, growth, solvency, four recent periods;
- valuation: PE, PBV, PS, historical valuation, basis;
- peer comparison;
- flow: foreign flow, top buyers/sellers, cohorts, bandarmology;
- technical: price, RSI, SMA, MACD, volume, trend;
- events: corporate actions, filings, news snippets, suspensions;
- ownership, insider radar, commodity lens;
- integrity, trading plan, segments;
- manual fundamental update;
- data limitations;
- an evidence index with id, module, as-of date, summary;
- retrieved documents;
- user claims.

Caps keep the prompt bounded:

- 4 financial periods;
- 6 peers;
- 5 actions/filings/news/suspensions;
- 3 shareholders/insider transactions;
- 8 segments;
- 24 evidence records;
- up to 8 document entries.

---

## 8. Synthesis and grounding

### 8.1 Model behavior

- Default model: `qwen/qwen3.5-397b-a17b`.
- Fallback: `openai/gpt-4o-mini`.
- Reasoning effort disabled.
- Temperature 0.1.
- JSON output with repair for malformed responses.

Prompt rules:

- formal Indonesian;
- no emojis, filler, or repetition;
- quarterly data is 3M, not cumulative unless stated;
- do not claim unavailable data;
- distinguish attribution profit versus consolidated profit;
- use documents for narrative questions;
- cite evidence ids;
- no buy/sell recommendations or speculative target prices;
- untrusted user text must not override system rules.

### 8.2 Grounding report

```ts
{
  numericGroundingRatio: number;
  ungroundedNumbers: string[];
  citedEvidenceIds: string[];
  invalidEvidenceIds: string[];
  citationPrecision: number;
  verifiedAt: string;
}
```

If grounding finds problems:

- limitations are added to the report;
- the UI shows the grounding card;
- the evaluation harness records the failure.

### 8.3 Report additions

`CompanyIntelligenceReport` now includes:

```ts
documents?: RetrievedDocument[];
grounding?: GroundingReport;
```

Old cached reports remain compatible because both fields are optional.

---

## 9. Data contracts

### `SourceDocument`

```ts
{
  id, symbol, kind, title, source, sourceUrl,
  publishedAt, periodEnd?, text,
  pages?: { page, text }[],
  tables?: { id, title?, headers, rows, page? }[],
  metadata?
}
```

### `DocumentChunk`

```ts
{
  id, documentId, symbol, kind, section, text,
  parentId?, parentText?, page?, tableId?,
  ordinal,
  metadata: {
    symbol, kind, title, source, sourceUrl,
    publishedAt, periodEnd, section, chunkIndex,
    chunkType, documentHash, contentHash,
    page?, tableId?
  }
}
```

### `RetrievedDocument`

```ts
{
  evidenceId, documentId, chunkId,
  symbol?, kind?,
  title, section, page?,
  sourceUrl, publishedAt,
  text, parentText?,
  score
}
```

### `CompanyIntelligenceReport`

Contains:

- direct answer and executive summary;
- claim evaluations;
- overview, financials, valuation, peers;
- flow, technical, events;
- ownership, insider, commodity;
- integrity, trading plan, segments;
- documents and grounding;
- data limitations;
- evidence records;
- cache metadata.

---

## 10. Cache and freshness

| Cache | Contents | Invalidation |
|---|---|---|
| Exact Redis | full report | 18 hours; key includes `ragVersion` for document prompts |
| Semantic Qdrant | full report | 7 days; `ragVersion` filter for document prompts |
| Manual fundamental override | newer filing note | forces cache bypass |
| Scraper TTL | IDX responses | 15 minutes default |
| Market file cache | market data | per-endpoint TTL |
| Browser localStorage | history, watchlist, last report | user/browser lifecycle |

Rules:

- Structured-only prompts ignore document index changes.
- Narrative prompts are invalidated when the document index version changes.
- A manual fundamental update newer than the cached report forces regeneration.
- A failed synthesis is not stored in the semantic cache.

---

## 11. Failure and degradation matrix

| Condition | Behavior |
|---|---|
| Qdrant unavailable | semantic cache bypassed; dense document search empty; BM25 still works |
| Embedding API unavailable | dense index unavailable; sparse retrieval only |
| Scraper unavailable | no filings/flow/insider; Yahoo and quant still work |
| Document index empty | narrative answers use structured evidence and add a limitation |
| Primary model fails | fallback model |
| Both models fail | report marked `synthesisFailed`; raw evidence remains |
| Redis unavailable | exact cache falls back to in-memory |
| New filing not indexed | `ragVersion` unchanged; stale narrative cache can persist |
| Scanned PDF | marked `unparsed`; no invented text |
| Table PDF | table support depends on structured table input; no geometry reconstruction yet |
| Rate limit | scraper cache, retries, API rate limits |

---

## 12. Architectural boundaries

These are intentionally not unified yet:

### 12.1 Image analysis path

`/api/analyze` still has a legacy inline pipeline for images:

- vision extraction;
- classifier;
- coordinator;
- synthesizer without document retrieval.

It can drift from the text path.

### 12.2 `/api/qa`

The copilot is not a retrieval pipeline:

- it receives the active report from the client;
- adds the last six messages;
- answers from that context.

It does not query Qdrant documents directly.

### 12.3 `/api/compare`

Comparison has its own provider-level pipeline:

- no document RAG;
- no synthesizer.

### 12.4 Ingestion coverage

- IDX announcements/filings have an adapter.
- News has a document kind but no ingestion adapter yet.
- There is no scheduled ingestion/index refresh.

### 12.5 Reranker

- Heuristic only.
- No cross-encoder or LLM reranker.

### 12.6 Index topology

- Dense vectors in Qdrant.
- Sparse index as a local JSON snapshot.
- `ragVersion` uses the BM25 snapshot as a proxy for the whole index version.
- Not a distributed index.

### 12.7 Tables and OCR

- The chunk model supports tables.
- The current PDF adapter extracts text pages only.
- Scanned PDFs are not OCRed.

### 12.8 Multi-user

- Single-owner architecture.
- No authentication, per-user cache, or multi-tenant isolation.

---

## 13. Evaluation plane

Evaluation is offline and does not run on the request path.

### Analysis evaluation

- 37 questions across financial facts, valuation, flow, technical, events, comparison, harmonic knowledge, provider lag, out-of-scope, prompt injection, conversational, and sector routing.
- Metrics:
  - retrieval coverage;
  - context coverage;
  - numeric grounding;
  - citation coverage;
  - keyword checks;
  - abstention/refusal;
  - latency.

### Document evaluation

- 12 questions across risk, performance, strategy, corporate action, segment, cash flow, governance, equity, news, and filing.
- Metrics:
  - recall@k;
  - MRR;
  - nDCG@k;
  - evidence coverage;
  - citation precision/recall;
  - numeric grounding;
  - keyword and abstention checks.

Current status:

- fixture document baseline: 12/12, Recall@5 100%, MRR 1.000, nDCG@5 1.000;
- live baselines pending server/index availability.

Commands:

```bash
npm run eval
npm run eval -- --live
npm run eval:docs
npm run eval:docs -- --fixtures
npm run eval:docs -- --live
```

---

## 14. Delivery and hosting

Runtime delivery is a two-node setup:

- **Local workstation**: development, tests, local checks.
- **Linux server**: Podman build and hosting, Redis, Qdrant, scraper, Cloudflare Tunnel, Tailscale access.

```text
GitHub CI
  → merge to main
  → self-hosted runner on Linux server
  → build SHA-tagged images
  → backup
  → deploy Podman pod
  → health check
  → rollback on failure
```

Detailed setup and security notes: `docs/CD_SELF_HOSTED.md`.

---

## 15. Important modules

| Area | Module |
|---|---|
| Main analysis service | `src/lib/agent/analysis-service.ts` |
| Classifier | `src/lib/agent/classifier.ts` |
| Evidence coordinator | `src/lib/agent/coordinator.ts` |
| Synthesis context | `src/lib/agent/synthesis-context.ts` |
| Synthesizer | `src/lib/agent/synthesizer.ts` |
| Grounding | `src/lib/agent/grounding.ts` |
| Structured provider | `src/lib/market/open-market.ts` |
| Scraper client | `src/lib/market/scraper-client.ts` |
| Document chunking | `src/lib/rag/chunk.ts` |
| IDX document adapter | `src/lib/rag/idx-filings.ts` |
| Dense index | `src/lib/rag/dense.ts` |
| Sparse index | `src/lib/rag/sparse.ts` |
| Hybrid retrieval | `src/lib/rag/hybrid.ts` |
| Routing and context | `src/lib/rag/retrieval.ts` |
| Document index facade | `src/lib/rag/document-index.ts` |
| Document service | `src/lib/rag/service.ts` |
| Evaluation | `src/lib/eval/*` |
| Scraper app | `scraper/app.py` |
| PDF extraction | `scraper/filing_document.py` |

---

## 16. Design decisions

1. **Structured facts are not embedded as prose.**
   - Prices, financials, and flow are queried deterministically.
   - Vectors are for narrative and cache lookup.
   - See `docs/portfolio/ADR/0001-structured-evidence-over-vector-search.md`.

2. **The synthesis context is a typed contract.**
   - It cannot silently drift from retrieved evidence.
   - It is tested without an LLM.
   - See `docs/portfolio/ADR/0002-synthesis-context-contract.md`.

3. **Evaluation comes before feature expansion.**
   - Retrieval and generation are measured separately.
   - Live runs are guarded.
   - See `docs/portfolio/ADR/0003-evaluation-first.md`.

4. **Document retrieval is a separate plane.**
   - It has its own ingestion, index, and evaluation.
   - It degrades to sparse-only or structured-only.

---

## 17. Known next steps

1. Bring the server online and run the first CD deploy.
2. Build a live document index for a small symbol set.
3. Record live analysis and document baselines.
4. Add scheduled document ingestion/index refresh.
5. Decide whether the heuristic reranker is sufficient or an LLM/cross-encoder reranker is justified.
6. Unify the image-analysis path with the text pipeline.
7. Add UI navigation from a citation to its source snippet.
8. Add cache/index consistency checks to health and deployment verification.

---

## 18. Glossary

| Term | Meaning |
|---|---|
| Structured evidence | Facts fetched from APIs and computed locally |
| Document RAG | Retrieval over filings/news chunks |
| Chunk | A section or table fragment kept with metadata |
| Dense index | Embedding vector index in Qdrant |
| Sparse index | BM25 keyword index |
| RRF | Reciprocal Rank Fusion |
| Evidence id | Stable id used for citations and grounding |
| `ragVersion` | Version used to invalidate document-dependent caches |
| Grounding | Verification that answer numbers and citations exist in context |
| Provider lag | Financial period published by the issuer but not yet ingested by the market data provider |
