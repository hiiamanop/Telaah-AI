# Theory Knowledge MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a separate, citable theory knowledge base for fundamental and technical analysis, with domain-filtered retrieval and an ingestion/search CLI.

**Architecture:** Theory documents are curated, chunked with metadata, embedded into a dedicated Qdrant collection (`telaah_theory_chunks`), and retrieved with domain filters. Retrieval attempts dense search and falls back to lexical scoring when embeddings or Qdrant are unavailable. Theory text never contains current prices, indicator values, or issuer-specific facts; those remain in the structured evidence plane.

**Tech Stack:** TypeScript, Qdrant REST, the existing OpenAI-compatible embedding adapter, `node:crypto`, Vitest, `tsx`.

**Spec:** `docs/ARCHITECTURE.md` section 7.

## Global Constraints

- No new dependencies.
- Use the `@/*` import alias.
- Separate collection: `telaah_theory_chunks`.
- Domains: `fundamental`, `technical`, `risk`, `market`.
- No issuer symbols, current prices, flow, or news in the theory corpus.
- Theory citations use the `theory_` prefix.
- Qdrant/embedding failures must fall back to lexical retrieval, not throw.
- Tests must run offline with mocked fetch/embeddings.
- No synthesis/agent integration in this slice; routing integration is a follow-up.

## Review Focus

1. Theory documents must not contain current prices or issuer-specific facts.
2. A technical query must not accidentally retrieve issuer documents.
3. Domain filters must exclude the other domain when a single domain is requested.
4. Dense failure must still return useful lexical results.
5. Citation IDs must be stable and unique per theory chunk.
6. An empty collection/corpus must return an empty result, not throw.
7. Malformed Qdrant payloads must be ignored safely.

---

### Task 1: Theory contract, seed corpus, and chunking

**Files:**
- Create: `src/lib/theory/types.ts`
- Create: `src/lib/theory/corpus.ts`
- Create: `src/lib/theory/chunk.ts`
- Test: `src/lib/theory/__tests__/corpus.test.ts`
- Test: `src/lib/theory/__tests__/chunk.test.ts`

**Interfaces:**
- Produces:
  - `TheoryDomain = "fundamental" | "technical" | "risk" | "market"`
  - `TheoryDocument`
  - `TheoryChunk`
  - `TheorySearchHit`
  - `THEORY_DOCUMENTS`
  - `chunkTheoryDocument(doc: TheoryDocument): TheoryChunk[]`
  - `chunkTheoryCorpus(docs?: TheoryDocument[]): TheoryChunk[]`

- [ ] **Step 1: Write corpus validation tests**

Assert:

- at least 8 documents;
- unique IDs;
- valid domains;
- non-empty title, text, source, version;
- at least two fundamental and two technical documents;
- no document text contains `Rp`, `BBCA`, `IHSG`, or a year-like price pattern.

- [ ] **Step 2: Write chunking tests**

Assert:

- every document produces at least one chunk;
- chunk IDs are unique;
- every chunk has `domain`, `topic`, `title`, `section`, `source`, `version`, `contentHash`;
- chunk text is non-empty;
- chunk citation/evidence ID uses `theory_`;
- chunking is deterministic across calls.

- [ ] **Step 3: Run the tests to verify they fail**

Run:

```bash
npx vitest run src/lib/theory/__tests__/corpus.test.ts src/lib/theory/__tests__/chunk.test.ts
```

Expected: FAIL because the theory modules do not exist.

- [ ] **Step 4: Implement the types and seed corpus**

Create `src/lib/theory/types.ts` with:

```ts
export type TheoryDomain = "fundamental" | "technical" | "risk" | "market";

export interface TheoryDocument {
  id: string;
  domain: TheoryDomain;
  topic: string;
  title: string;
  text: string;
  source: string;
  sourceUrl?: string;
  version: string;
  language: "id" | "en";
  publishedAt?: string;
}

export interface TheoryChunk {
  id: string;
  evidenceId: string;
  documentId: string;
  domain: TheoryDomain;
  topic: string;
  title: string;
  section: string;
  text: string;
  source: string;
  sourceUrl?: string;
  version: string;
  language: "id" | "en";
  contentHash: string;
  ordinal: number;
}

export interface TheorySearchHit {
  chunk: TheoryChunk;
  score: number;
  lexicalScore?: number;
}
```

Create `src/lib/theory/corpus.ts` with at least these 10 curated documents:

1. `fundamental-financial-statements` — income statement, balance sheet, cash flow, accruals, working capital, earnings quality.
2. `fundamental-ratios` — margins, ROE/ROA, DER, liquidity, interpretation caveats.
3. `fundamental-valuation` — PER, PBV, EV/EBITDA, DCF, when each multiple misleads.
4. `fundamental-banks` — NIM, NPL, CAR, CASA, loan growth, why bank ratios differ.
5. `technical-trend-structure` — trend, higher highs/lows, support/resistance, timeframes, confirmation.
6. `technical-indicators` — SMA/EMA, RSI, MACD, ATR, Bollinger Bands, lagging nature.
7. `technical-volume-liquidity` — volume confirmation, relative volume, liquidity, false breakouts.
8. `risk-position-sizing` — risk per position, invalidation, risk/reward, drawdown, no guarantees.
9. `risk-backtesting` — look-ahead bias, sample size, costs, slippage, overfitting, walk-forward.
10. `market-idx-microstructure` — ARA/ARB, tick size, lot, trading hours, liquidity, IDX sources.

Each document must be original prose, cite its source, and contain no current market data.

- [ ] **Step 5: Implement chunking**

Use `splitSections` from `src/lib/rag/chunk.ts` to split each theory document. Hash content with SHA-256. Use:

```text
chunk id: theory_<documentId>_<ordinal>_<hash8>
evidence id: theory_<hash12>
```

- [ ] **Step 6: Run the tests to verify they pass**

Run:

```bash
npx vitest run src/lib/theory/__tests__/corpus.test.ts src/lib/theory/__tests__/chunk.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/theory/types.ts src/lib/theory/corpus.ts src/lib/theory/chunk.ts src/lib/theory/__tests__/corpus.test.ts src/lib/theory/__tests__/chunk.test.ts
git commit -m "feat: add theory corpus and chunking"
```

---

### Task 2: Qdrant theory store

**Files:**
- Create: `src/lib/theory/store.ts`
- Test: `src/lib/theory/__tests__/store.test.ts`

**Interfaces:**
- Consumes: `TheoryChunk`, `TheorySearchHit`, `TheoryDomain`.
- Produces:
  - `THEORY_COLLECTION = "telaah_theory_chunks"`
  - `TheoryStore` interface with `upsert`, `search`
  - `QdrantTheoryStore`
  - `theoryVectorSize()`

- [ ] **Step 1: Write store tests with a mocked fetch**

Assert:

- collection creation uses the configured embedding dimension;
- payload indexes are created for `domain`, `topic`, `version`, `language`;
- upsert sends one point per chunk with domain/topic/version payload;
- search applies a `domain` filter and maps payloads to chunks;
- malformed payloads are ignored;
- Qdrant errors return an empty list.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/theory/__tests__/store.test.ts`

Expected: FAIL because `store.ts` does not exist.

- [ ] **Step 3: Implement `QdrantTheoryStore`**

Reuse the patterns from `src/lib/vector/harmonic-knowledge.ts`:

- `QDRANT_URL` base;
- collection `telaah_theory_chunks`;
- vector size from `EMBEDDING_DIMENSIONS` or 1536 fallback;
- deterministic UUID point IDs from chunk IDs;
- payload with `chunkId`, `documentId`, `domain`, `topic`, `title`, `section`, `text`, `source`, `sourceUrl`, `version`, `language`, `contentHash`;
- search with `limit`, `score_threshold: 0.2`, and optional `domain`/`topic` filters;
- return `TheorySearchHit[]` only for valid payloads.

- [ ] **Step 4: Run the store tests to verify they pass**

Run: `npx vitest run src/lib/theory/__tests__/store.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/theory/store.ts src/lib/theory/__tests__/store.test.ts
git commit -m "feat: add qdrant theory store"
```

---

### Task 3: Domain routing and retrieval

**Files:**
- Create: `src/lib/theory/retrieval.ts`
- Test: `src/lib/theory/__tests__/retrieval.test.ts`

**Interfaces:**
- Consumes: `THEORY_DOCUMENTS`, `TheoryChunk`, `TheoryStore`, `getEmbedding`.
- Produces:
  - `inferTheoryDomains(question: string): TheoryDomain[]`
  - `routeTheoryQuery(question: string): { useTheory: boolean; domains: TheoryDomain[]; reason: string }`
  - `searchTheoryLexically(question: string, chunks?: TheoryChunk[], limit?: number): TheorySearchHit[]`
  - `retrieveTheoryKnowledge(question: string, options?: { limit?: number; store?: TheoryStore; embed?: EmbeddingFn }): Promise<TheorySearchHit[]>`

- [ ] **Step 1: Write routing tests**

Assert:

- "Apa itu RSI?" → `theory`, technical.
- "Apa itu PER?" → `theory`, fundamental.
- "Bagaimana menentukan stop loss?" → `theory`, risk.
- "Apa itu ARA/ARB?" → `theory`, market.
- "RSI BBCA berapa?" → not theory (issuer fact).
- "Harga BBCA sekarang?" → not theory.
- "Jelaskan valuasi dan RSI" → mixed domains fundamental + technical.

- [ ] **Step 2: Write retrieval tests**

Use a fake store/embedding or the lexical fallback:

- technical query returns a technical chunk;
- fundamental query returns a fundamental chunk;
- domain filter excludes the other domain;
- dense failure falls back to lexical results;
- empty corpus returns `[]`;
- results are deduplicated and limited.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/lib/theory/__tests__/retrieval.test.ts`

Expected: FAIL because `retrieval.ts` does not exist.

- [ ] **Step 4: Implement routing and retrieval**

Routing rules:

- conceptual markers: `apa itu`, `pengertian`, `definisi`, `jelaskan`, `cara`, `bagaimana`, `kenapa`, `mengapa`, `aturan`, `framework`;
- issuer-fact markers: `berapa`, `harga`, `sekarang`, `hari ini`, ticker 4 letters;
- domain keyword maps for fundamental, technical, risk, market;
- default to fundamental when conceptual but no domain keyword.

Retrieval:

1. infer domains;
2. attempt dense search per domain with `getEmbedding` and `store.search`;
3. if all dense searches fail/empty, use lexical scoring;
4. deduplicate by chunk ID, sort by score, limit to 5.

Lexical scoring uses the existing `tokenize` from `src/lib/rag/sparse.ts` plus title/section bonuses.

- [ ] **Step 5: Run the retrieval tests to verify they pass**

Run: `npx vitest run src/lib/theory/__tests__/retrieval.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/theory/retrieval.ts src/lib/theory/__tests__/retrieval.test.ts
git commit -m "feat: add theory routing and retrieval"
```

---

### Task 4: Ingestion and search CLI

**Files:**
- Create: `scripts/theory-index.ts`
- Create: `scripts/theory-search.ts`
- Test: no new unit test; verify with `tsx --help` / dry run

**Interfaces:**
- Consumes: `chunkTheoryCorpus`, `getEmbedding`, `QdrantTheoryStore`, `retrieveTheoryKnowledge`.
- Produces:
  - `npm`-style CLI `npx tsx scripts/theory-index.ts`
  - `npx tsx scripts/theory-search.ts --query="Apa itu RSI?"`

- [ ] **Step 1: Implement the index script**

Load `.env`, chunk the corpus, embed in batches, upsert to Qdrant, print `indexed` and `skipped`. If Qdrant is unavailable, print an error and exit non-zero.

- [ ] **Step 2: Implement the search script**

Load `.env`, parse `--query` and optional `--domain`, call `retrieveTheoryKnowledge`, print rank/domain/title/section/score/evidence ID.

- [ ] **Step 3: Verify the scripts**

Run:

```bash
npx tsx scripts/theory-index.ts --help
npx tsx scripts/theory-search.ts --help
```

Expected: usage text, no network calls.

- [ ] **Step 4: Commit**

```bash
git add scripts/theory-index.ts scripts/theory-search.ts
git commit -m "feat: add theory ingestion and search cli"
```

---

### Task 5: Documentation and verification

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/PROGRESS_LOCAL_MODEL_MIGRATION.md` only if it contains a theory status line

- [ ] **Step 1: Update architecture status**

Mark the theory collection/ingestion/retrieval as partial or implemented for this slice; keep synthesis integration and theory eval planned.

- [ ] **Step 2: Run the full checks**

```bash
npx vitest run src/lib/theory/__tests__
npx tsc --noEmit
npm run lint
npm test
npm run build
```

Expected: all pass.

- [ ] **Step 3: Commit**

```bash
git add docs/ARCHITECTURE.md docs/PROGRESS_LOCAL_MODEL_MIGRATION.md
git commit -m "docs: document theory knowledge foundation"
```

---

## Execution Handoff

This plan delivers the theory RAG data plane and retrieval foundation. It intentionally does not yet:

- route theory questions in `/api/analyze` or `/api/qa`;
- synthesize theory answers through the local model;
- add a theory UI;
- add a theory golden set;
- persist a BM25 theory index (lexical fallback is in-process for this slice).

Those become the theory integration slice.
