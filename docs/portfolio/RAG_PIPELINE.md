# Document RAG Pipeline

Status: slices 1-5 implemented (document retrieval plane v1).

## Why this exists

Telaah-AI already retrieves structured facts (prices, financials, flow) and synthesizes them with a typed context. It does **not** retrieve document evidence: filing narratives, tables, announcements, and news. Those are the missing unstructured sources.

The goal is not "embed everything." The goal is a trustworthy document plane:

```text
source document
  → normalize
  → structure-aware chunks + table records
  → metadata-rich hybrid index
  → filtered retrieval
  → rerank
  → citation-aware context
  → grounded synthesis
  → evaluation
```

## Target architecture

### Offline plane

```text
IDX filing / announcement / news
  → source adapter (fetch, raw snapshot, content hash)
  → parser (text + tables + page/section metadata)
  → normalizer (currency, units, period, symbol)
  → chunker (structure-aware, table-aware, parent-child)
  → indexer (dense + sparse/BM25 + metadata filters)
  → quality gates (parse rate, duplicate rate, coverage)
```

### Online plane

```text
query
  → route (structured facts vs document evidence vs static knowledge)
  → document query (rewrite + metadata filters)
  → hybrid candidate generation
  → fusion (RRF) + rerank
  → context assembly (dedupe, compress, cite)
  → synthesis with evidence ids
  → grounding verification
```

## Status

| Component | Status | Notes |
|---|---|---|
| Document types and chunk model | done | `src/lib/rag/types.ts` |
| Structure-aware chunking | done | headings, sections, overlap, parent text |
| Table-aware chunking | done | tables stay intact; split repeats the header |
| Metadata enrichment | done | symbol, kind, source, url, period, section, hashes |
| Chunker tests | done | 7 tests |
| IDX filing text extraction adapter | done | scraper endpoint plus TS adapter; text-only PDF extraction |
| Dense embedding index | done | Qdrant collection, payload indexes, metadata filters |
| Sparse/BM25 index | done | in-process index plus JSON snapshot |
| Hybrid fusion | done | reciprocal rank fusion |
| Reranking | done | heuristic lexical, phrase, recency, and section rerank |
| LLM/cross-encoder rerank | not started | optional second-stage reranker |
| Query routing to documents | done | narrative, news, filing, and intent routing |
| Document evaluation set | done | 12 questions, retrieval and citation metrics |
| Report cache invalidation | done | rag version in exact and semantic cache keys |
| UI citations | not started | evidence drawer integration |

## Cache invalidation

Report caches must not outlive the document index.

Implemented:

- `getDocumentIndexVersion()` in `src/lib/rag/service.ts` derives a version from the BM25 snapshot mtime and size, or from `RAG_INDEX_VERSION` when set.
- Document-routed prompts include the version in the exact cache key.
- The semantic cache payload stores `ragVersion`; document-routed searches add a `ragVersion` filter.
- Rebuilding the index changes the version, so old narrative reports miss both caches and are regenerated.
- Structured-only prompts keep their previous cache behavior.
- `/api/health` reports the document index version and chunk count.

Limitations:

- The version is derived from the sparse snapshot, not from a separate Qdrant collection version. The indexing CLI writes the snapshot after indexing, so the proxy is intentional.
- Old semantic cache points without `ragVersion` are ignored for document-routed prompts.

## Slice 5: document evaluation

Implemented:

- `document-types.ts` — question, expectation, sample, score, summary, and threshold types.
- `document-golden-set.ts` — 12 questions across risk, performance, strategy, corporate action, segment, cash flow, governance, equity, news, and filing.
- `document-metrics.ts`:
  - recall@k, MRR, and nDCG@k;
  - evidence coverage;
  - citation precision and recall;
  - numeric grounding when an answer is supplied;
  - keyword and abstention checks;
  - Markdown report rendering.
- `document-runner.ts` — ordered, concurrent, error-safe evaluation runner.
- `document-fixtures.ts` — deterministic fixture corpus and generator for harness validation.
- `scripts/eval-documents.ts` — `npm run eval:docs`, with `--fixtures` and `--live` modes.
- Generated reports are written to `docs/portfolio/evals/`.

Fixture baseline:

- 12/12 questions passed.
- Recall@5: 100%.
- MRR: 1.000.
- nDCG@5: 1.000.

This baseline validates the harness and the fixture corpus, not real IDX filings. The live baseline requires building the document index first.

Live evaluation:

```bash
npm run rag:index -- --symbol=BBCA
npm run eval:docs -- --live
```

Limitations:

- The fixture corpus is small and synthetic by design.
- Live evaluation measures retrieval; answer-level faithfulness requires a generator that returns an answer and citations.
- The document citation UI is still not built.

## Slice 4: retrieval, rerank, context, and citations

Implemented:

- `retrieval.ts`:
  - `routeDocumentQuery` decides whether a prompt needs document evidence. Narrative, news, filing, and intent signals route to documents; simple structured facts stay in the API plane.
  - `rerankDocumentHits` reorders hybrid candidates using lexical overlap, phrase match, recency, section terms, and title terms. It is deterministic and does not need another model call.
  - `assembleDocumentContext` deduplicates document sections, enforces document and character budgets, and assigns stable `doc_*` evidence ids.
  - `retrieveDocuments` combines search, rerank, and assembly.
- `service.ts`:
  - lazy singleton `DocumentIndex` that loads the BM25 snapshot from `data/rag_index/bm25.json`;
  - `retrieveDocumentEvidence` runs routing and retrieval and returns the route decision.
- `analysis-service.ts`:
  - narrative analysis now retrieves document evidence before synthesis;
  - if the route needs documents but the index has none, the report records that limitation.
- `synthesizer.ts`:
  - the synthesis context now includes `documents[]` with `evidenceId`, title, section, page, source URL, publish date, text, parent text, and score;
  - the prompt instructs the model to cite document evidence ids;
  - grounding validation includes document evidence ids.
- `scripts/rag-search.ts`:
  - `npm run rag:search -- --symbol=BBCA --query="risiko likuiditas"` for manual inspection.

Current behavior:

- Only narrative questions pay the retrieval cost.
- Dense and BM25 hits are fused with RRF, then reranked.
- The final context is capped at 5 documents and 6000 characters by default.
- A document citation looks like `doc_ab12cd34ef56` and resolves to the title, section, page, and source URL in the context.

Limitations:

- Reranking is heuristic; there is no cross-encoder or LLM reranker yet.
- The report cache can serve an older report after new documents are indexed.
- The image-analysis path still uses the legacy pipeline and does not retrieve documents.
- Retrieved document citations are not yet rendered in the UI evidence drawer.

## Slice 3: hybrid index

Implemented in `src/lib/rag/`:

- `dense.ts` — Qdrant collection `telaah_document_chunks` with 1536-dimension cosine vectors, deterministic point ids, payload indexes, upsert, search, and delete by document hash.
- `sparse.ts` — BM25 index with:
  - Indonesian/English tokenization that keeps tickers, numbers, and percentages;
  - metadata filtering before scoring;
  - document removal;
  - JSON snapshot/restore.
- `filters.ts` — shared metadata filter for symbol, kind, source, period end, and published date range.
- `hybrid.ts` — reciprocal rank fusion of dense and sparse candidates, with per-result dense/sparse scores and ranks.
- `document-index.ts` — orchestrates embedding, dense upsert, and sparse indexing; escalates to sparse-only when embeddings fail.
- `scripts/rag-index.ts` — `npm run rag:index -- --symbol=BBCA` builds the index from IDX announcements.

Current behavior:

- Dense search applies Qdrant filters for symbol, kind, source, period, and published date.
- Sparse search applies the same logical filter before scoring.
- If the embedding call fails, the search still returns BM25 results.
- The sparse snapshot is written to `data/rag_index/bm25.json` and is git-ignored.

Limitations:

- The Qdrant search path has unit tests but has not been run against a live Qdrant instance in this session.
- BM25 is a local snapshot, not a distributed index.
- There is no cross-encoder or LLM reranker yet.
- Index building depends on the scraper, OpenRouter embeddings, and Qdrant being available.

## Slice 2: IDX filing adapter

Implemented:

- `GET /v1/idx/announcement-document/{symbol}?announcement_id=...` in the FastAPI scraper.
- The scraper looks up the announcement, validates that the attachment is an IDX URL, downloads the PDF, and extracts text page by page with `pypdf`.
- `scraper/filing_document.py` normalizes pages, metadata, source URL, and the `unparsed` flag.
- `src/lib/rag/idx-filings.ts` maps the scraper payload into `SourceDocument`:
  - symbol normalization;
  - document kind detection (filing, announcement, news);
  - date normalization;
  - page preservation;
  - metadata propagation.
- `ScraperClient` gained `getAnnouncements` and `getAnnouncementDocument`.
- Scanned or unparseable PDFs are marked `unparsed`; no text is invented.

Limitations:

- Text extraction only; tables are not reconstructed from PDF geometry yet.
- No OCR for scanned filings.
- Announcement lookup is bounded by the requested day window.
- PDF fetch still depends on the scraper's stealth path when Cloudflare blocks direct access.

## Slice 1: chunk model

Implemented in `src/lib/rag/`:

- `SourceDocument`: normalized document input with symbol, kind, source, URL, dates, text, and optional tables.
- `DocumentTable`: headers, rows, page, title.
- `DocumentChunk`: chunk text plus document id, section, ordinal, table id, parent id and parent text.
- `ChunkMetadata`: symbol, kind, title, source, URL, published date, period end, section, chunk index, chunk type, document hash, content hash, page, table id.

Chunking rules:

- Normalize line endings and whitespace.
- Detect headings with markdown, uppercase, numbered, `BAB`/`PASAL`, and short `:` lines.
- Split long sections into windows with overlap.
- Merge tiny tails into the previous chunk when possible.
- Keep tables out of narrative windows; emit table chunks as Markdown.
- When a table is too large, split by rows and repeat the header.
- When a section or table is split, attach `parentId` and `parentText` for context assembly.
- Use deterministic hashes for chunk ids and content hashes.

## Acceptance criteria for the next slices

### Cache invalidation

Report caches must not outlive the document index.

Implemented:

- `getDocumentIndexVersion()` in `src/lib/rag/service.ts` derives a version from the BM25 snapshot mtime and size, or from `RAG_INDEX_VERSION` when set.
- Document-routed prompts include the version in the exact cache key.
- The semantic cache payload stores `ragVersion`; document-routed searches add a `ragVersion` filter.
- Rebuilding the index changes the version, so old narrative reports miss both caches and are regenerated.
- Structured-only prompts keep their previous cache behavior.
- `/api/health` reports the document index version and chunk count.

Limitations:

- The version is derived from the sparse snapshot, not from a separate Qdrant collection version. The indexing CLI writes the snapshot after indexing, so the proxy is intentional.
- Old semantic cache points without `ragVersion` are ignored for document-routed prompts.

## Slice 5: document evaluation

Implemented:

- `document-types.ts` — question, expectation, sample, score, summary, and threshold types.
- `document-golden-set.ts` — 12 questions across risk, performance, strategy, corporate action, segment, cash flow, governance, equity, news, and filing.
- `document-metrics.ts`:
  - recall@k, MRR, and nDCG@k;
  - evidence coverage;
  - citation precision and recall;
  - numeric grounding when an answer is supplied;
  - keyword and abstention checks;
  - Markdown report rendering.
- `document-runner.ts` — ordered, concurrent, error-safe evaluation runner.
- `document-fixtures.ts` — deterministic fixture corpus and generator for harness validation.
- `scripts/eval-documents.ts` — `npm run eval:docs`, with `--fixtures` and `--live` modes.
- Generated reports are written to `docs/portfolio/evals/`.

Fixture baseline:

- 12/12 questions passed.
- Recall@5: 100%.
- MRR: 1.000.
- nDCG@5: 1.000.

This baseline validates the harness and the fixture corpus, not real IDX filings. The live baseline requires building the document index first.

Live evaluation:

```bash
npm run rag:index -- --symbol=BBCA
npm run eval:docs -- --live
```

Limitations:

- The fixture corpus is small and synthetic by design.
- Live evaluation measures retrieval; answer-level faithfulness requires a generator that returns an answer and citations.
- The document citation UI is still not built.

## Slice 4: retrieval, rerank, context, and citations

Implemented:

- `retrieval.ts`:
  - `routeDocumentQuery` decides whether a prompt needs document evidence. Narrative, news, filing, and intent signals route to documents; simple structured facts stay in the API plane.
  - `rerankDocumentHits` reorders hybrid candidates using lexical overlap, phrase match, recency, section terms, and title terms. It is deterministic and does not need another model call.
  - `assembleDocumentContext` deduplicates document sections, enforces document and character budgets, and assigns stable `doc_*` evidence ids.
  - `retrieveDocuments` combines search, rerank, and assembly.
- `service.ts`:
  - lazy singleton `DocumentIndex` that loads the BM25 snapshot from `data/rag_index/bm25.json`;
  - `retrieveDocumentEvidence` runs routing and retrieval and returns the route decision.
- `analysis-service.ts`:
  - narrative analysis now retrieves document evidence before synthesis;
  - if the route needs documents but the index has none, the report records that limitation.
- `synthesizer.ts`:
  - the synthesis context now includes `documents[]` with `evidenceId`, title, section, page, source URL, publish date, text, parent text, and score;
  - the prompt instructs the model to cite document evidence ids;
  - grounding validation includes document evidence ids.
- `scripts/rag-search.ts`:
  - `npm run rag:search -- --symbol=BBCA --query="risiko likuiditas"` for manual inspection.

Current behavior:

- Only narrative questions pay the retrieval cost.
- Dense and BM25 hits are fused with RRF, then reranked.
- The final context is capped at 5 documents and 6000 characters by default.
- A document citation looks like `doc_ab12cd34ef56` and resolves to the title, section, page, and source URL in the context.

Limitations:

- Reranking is heuristic; there is no cross-encoder or LLM reranker yet.
- The report cache can serve an older report after new documents are indexed.
- The image-analysis path still uses the legacy pipeline and does not retrieve documents.
- Retrieved document citations are not yet rendered in the UI evidence drawer.

## Slice 3: hybrid index

Implemented in `src/lib/rag/`:

- `dense.ts` — Qdrant collection `telaah_document_chunks` with 1536-dimension cosine vectors, deterministic point ids, payload indexes, upsert, search, and delete by document hash.
- `sparse.ts` — BM25 index with:
  - Indonesian/English tokenization that keeps tickers, numbers, and percentages;
  - metadata filtering before scoring;
  - document removal;
  - JSON snapshot/restore.
- `filters.ts` — shared metadata filter for symbol, kind, source, period end, and published date range.
- `hybrid.ts` — reciprocal rank fusion of dense and sparse candidates, with per-result dense/sparse scores and ranks.
- `document-index.ts` — orchestrates embedding, dense upsert, and sparse indexing; escalates to sparse-only when embeddings fail.
- `scripts/rag-index.ts` — `npm run rag:index -- --symbol=BBCA` builds the index from IDX announcements.

Current behavior:

- Dense search applies Qdrant filters for symbol, kind, source, period, and published date.
- Sparse search applies the same logical filter before scoring.
- If the embedding call fails, the search still returns BM25 results.
- The sparse snapshot is written to `data/rag_index/bm25.json` and is git-ignored.

Limitations:

- The Qdrant search path has unit tests but has not been run against a live Qdrant instance in this session.
- BM25 is a local snapshot, not a distributed index.
- There is no cross-encoder or LLM reranker yet.
- Index building depends on the scraper, OpenRouter embeddings, and Qdrant being available.

## Slice 2: IDX filing adapter

- Fetch a filing/announcement through the existing scraper.
- Store the raw response and a content hash.
- Extract text with pypdf; keep tables when the source provides them.
- Map source fields into `SourceDocument`.
- Mark scanned/unparsed documents explicitly; never invent numbers.
- Add fixture tests for at least one announcement and one filing.

### Cache invalidation

Report caches must not outlive the document index.

Implemented:

- `getDocumentIndexVersion()` in `src/lib/rag/service.ts` derives a version from the BM25 snapshot mtime and size, or from `RAG_INDEX_VERSION` when set.
- Document-routed prompts include the version in the exact cache key.
- The semantic cache payload stores `ragVersion`; document-routed searches add a `ragVersion` filter.
- Rebuilding the index changes the version, so old narrative reports miss both caches and are regenerated.
- Structured-only prompts keep their previous cache behavior.
- `/api/health` reports the document index version and chunk count.

Limitations:

- The version is derived from the sparse snapshot, not from a separate Qdrant collection version. The indexing CLI writes the snapshot after indexing, so the proxy is intentional.
- Old semantic cache points without `ragVersion` are ignored for document-routed prompts.

## Slice 5: document evaluation

Implemented:

- `document-types.ts` — question, expectation, sample, score, summary, and threshold types.
- `document-golden-set.ts` — 12 questions across risk, performance, strategy, corporate action, segment, cash flow, governance, equity, news, and filing.
- `document-metrics.ts`:
  - recall@k, MRR, and nDCG@k;
  - evidence coverage;
  - citation precision and recall;
  - numeric grounding when an answer is supplied;
  - keyword and abstention checks;
  - Markdown report rendering.
- `document-runner.ts` — ordered, concurrent, error-safe evaluation runner.
- `document-fixtures.ts` — deterministic fixture corpus and generator for harness validation.
- `scripts/eval-documents.ts` — `npm run eval:docs`, with `--fixtures` and `--live` modes.
- Generated reports are written to `docs/portfolio/evals/`.

Fixture baseline:

- 12/12 questions passed.
- Recall@5: 100%.
- MRR: 1.000.
- nDCG@5: 1.000.

This baseline validates the harness and the fixture corpus, not real IDX filings. The live baseline requires building the document index first.

Live evaluation:

```bash
npm run rag:index -- --symbol=BBCA
npm run eval:docs -- --live
```

Limitations:

- The fixture corpus is small and synthetic by design.
- Live evaluation measures retrieval; answer-level faithfulness requires a generator that returns an answer and citations.
- The document citation UI is still not built.

## Slice 4: retrieval, rerank, context, and citations

Implemented:

- `retrieval.ts`:
  - `routeDocumentQuery` decides whether a prompt needs document evidence. Narrative, news, filing, and intent signals route to documents; simple structured facts stay in the API plane.
  - `rerankDocumentHits` reorders hybrid candidates using lexical overlap, phrase match, recency, section terms, and title terms. It is deterministic and does not need another model call.
  - `assembleDocumentContext` deduplicates document sections, enforces document and character budgets, and assigns stable `doc_*` evidence ids.
  - `retrieveDocuments` combines search, rerank, and assembly.
- `service.ts`:
  - lazy singleton `DocumentIndex` that loads the BM25 snapshot from `data/rag_index/bm25.json`;
  - `retrieveDocumentEvidence` runs routing and retrieval and returns the route decision.
- `analysis-service.ts`:
  - narrative analysis now retrieves document evidence before synthesis;
  - if the route needs documents but the index has none, the report records that limitation.
- `synthesizer.ts`:
  - the synthesis context now includes `documents[]` with `evidenceId`, title, section, page, source URL, publish date, text, parent text, and score;
  - the prompt instructs the model to cite document evidence ids;
  - grounding validation includes document evidence ids.
- `scripts/rag-search.ts`:
  - `npm run rag:search -- --symbol=BBCA --query="risiko likuiditas"` for manual inspection.

Current behavior:

- Only narrative questions pay the retrieval cost.
- Dense and BM25 hits are fused with RRF, then reranked.
- The final context is capped at 5 documents and 6000 characters by default.
- A document citation looks like `doc_ab12cd34ef56` and resolves to the title, section, page, and source URL in the context.

Limitations:

- Reranking is heuristic; there is no cross-encoder or LLM reranker yet.
- The report cache can serve an older report after new documents are indexed.
- The image-analysis path still uses the legacy pipeline and does not retrieve documents.
- Retrieved document citations are not yet rendered in the UI evidence drawer.

## Slice 3: hybrid index

- Create a versioned Qdrant document collection.
- Store dense vectors and sparse terms.
- Filter by symbol, document kind, period, source, and published date.
- Support deletion/upsert by document hash.
- Add index tests with fake embeddings.

### Slice 4: retrieval and context

- Route questions that need filing narrative away from the structured-only path.
- Generate candidates from dense and sparse indexes.
- Fuse with RRF and rerank the top candidates.
- Assemble a context with document id, section, page, source URL, and chunk text.
- Pass evidence ids to the synthesizer and grounding verifier.
- Return citations to the UI.

### Slice 5: evaluation

Add document questions to the golden set:

- "Apa alasan manajemen atas penurunan margin?"
- "Berapa beban bunga dan bagaimana perubahannya?"
- "Apa risiko utama yang disebut di filing terbaru?"

Metrics:

- retrieval recall@k over expected filing/section/page;
- citation accuracy;
- faithfulness of narrative answers;
- coverage of tables and scanned documents;
- latency and index size.

## Design decisions

- Tables are records, not prose. Numeric facts should remain queryable.
- Metadata is mandatory. Filters often beat embeddings for symbol and period constraints.
- Dense-only retrieval is not enough. Use hybrid retrieval and reranking.
- Chunking is a contract. Changing it requires reindexing and an evaluation run.
- The structured plane remains the source of truth for prices and financial figures.

## Integration point

The synthesizer already accepts a typed context and an evidence index. The document plane should add a `documents` section to that context:

```json
{
  "documents": [
    {
      "evidenceId": "doc_filing_01",
      "title": "Laporan Keuangan 9M 2026",
      "section": "Analisis Segmen",
      "page": 12,
      "sourceUrl": "...",
      "text": "..."
    }
  ]
}
```

Grounding then checks that the answer's numbers and citations point to these document evidence ids.
