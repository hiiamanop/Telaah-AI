# Telaah-AI Architecture

Status: revised 2026-12-06. This document describes the target runtime architecture and marks which parts are already implemented. The local-first migration is deployed. The Context Engine, theory knowledge path, and mixed theory+fact QA are implemented, including evaluation; the fine-tuning loop remains a planned extension.

Implementation legend:

- **Implemented** — present in the current codebase and deployed.
- **Partial** — present but needs hardening or server-side isolation.
- **Planned** — designed here, not implemented yet.

Related documents:

- `docs/portfolio/RAG_PIPELINE.md` — document RAG implementation and slice status.
- `docs/portfolio/EVAL_RUBRIC.md` — golden sets, metrics, and interpretation.
- `docs/portfolio/CASE_STUDY_TELAAH_AI.md` — engineering case study.
- `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md` — binding full architecture design spec.
- `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md` — master delivery plan.
- `docs/superpowers/specs/2026-12-06-theory-qa-slice-design.md` — Theory QA slice spec.
- `docs/portfolio/ADR/` — architecture decision records.
- `docs/CD_SELF_HOSTED.md` — delivery and rollback.
- `docs/PHASE2_IDX_SCRAPER.md` — IDX scraper and data-source limits.

---

## 1. Executive summary

Telaah-AI is an IDX equity research terminal. It combines:

1. **Structured evidence** from market APIs, IDX data, and local quantitative modules.
2. **Issuer documents** from filings, announcements, and news.
3. **Fundamental and technical theory knowledge** from curated static corpora.
4. **A local language model** that synthesizes over a typed context.
5. **A context engine** that isolates sessions, budgets tokens, and prevents cross-session leakage.
6. **Grounding and evaluation** that verify numbers, units, periods, citations, and refusals.

The central rule is:

> **Numbers stay structured. Narrative is retrieved. Theory is retrieved separately. Synthesis must cite what it used. Sessions must never share working memory.**

The model is a reasoning and writing engine, not a database. Fine-tuning improves behavior, not factual memory.

---

## 2. Goals and non-goals

### Goals

- Produce evidence-grounded IDX research in Indonesian.
- Keep local inference viable on consumer hardware.
- Separate fresh facts, issuer documents, and stable theory across fundamental and technical domains.
- Keep every session isolated on the server.
- Make every output auditable through citations and limitations.
- Support a later fine-tuning loop without changing the data planes.

### Non-goals

- Buy/sell recommendations or guaranteed-return claims.
- Guaranteed technical predictions or fabricated support/resistance levels.
- Real-time prices inside the theory knowledge base.
- Letting the model invent numbers or browse arbitrary pages.
- Multi-tenant authentication in the current single-owner release.
- OCR or full PDF table reconstruction in the current scope.
- Treating vector search as a substitute for structured financial data.

---

## 3. System context

```text
┌──────────────────────────────────────────────────────────────┐
│ Interaction                                                  │
│ Web UI · chat · report canvas · evidence drawer · Telegram   │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ API                                                          │
│ /api/analyze · /api/chat · /api/qa · /api/compare            │
│ /api/chart · /api/screener · /api/harmonic · /api/health     │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ Request middleware                                           │
│ rate limit · session cookie · request ID · input guard       │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ Context Engine                                               │
│ Session Store → Router → Context Builder → Context Firewall  │
└───────┬───────────────────┬───────────────────┬──────────────┘
        │                   │                   │
┌───────▼─────────┐ ┌───────▼─────────┐ ┌───────▼─────────────┐
│ Structured      │ │ Theory RAG      │ │ Issuer Document RAG │
│ facts           │ │ static corpus   │ │ filings · news      │
│ Yahoo · IDX     │ │ concepts        │ │ narrative evidence  │
│ Stockbit · quant│ │ frameworks      │ │ citations           │
└───────┬─────────┘ └───────┬─────────┘ └───────┬─────────────┘
        │                   │                   │
        └───────────────────┴───────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ Local LLM synthesis                                          │
│ qwen3.5:9b-q4_K_M · JSON/text · citations · limitations     │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ Verifier                                                     │
│ numeric · unit · currency · period · citation · refusal      │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ Answer · evidence drawer · limitations · session update      │
└──────────────────────────────────────────────────────────────┘

Storage:
Redis session + exact cache · Qdrant theory/docs/report cache
BM25 snapshots · market file cache · optional durable session DB
```

### Current runtime snapshot

| Component | Current state |
|---|---|
| Chat + vision model | Local Ollama `qwen3.5:9b-q4_K_M`, 100% GPU, context 16,384 |
| Embeddings | OpenCode Go `qwen3-embedding-8b`, 4096 dimensions |
| Document collection | Qdrant `telaah_document_chunks`, 5,871 points |
| BM25 | `data/rag_index/bm25.json`, 5,871 chunks |
| Theory collection | Partial: `telaah_theory_chunks`, corpus/chunking/store/retrieval/answer/CLI, pure-theory and mixed QA implemented; 41 chunks populated |
| Harmonic knowledge | Specialized technical RAG collection; empty after migration and requires re-ingest |
| Session store | Partial: owner/session store split into meta, messages, and display keys with atomic multi-key CAS, metadata-only list, bounded display, lazy legacy migration; binary image storage pending |
| Fine-tuning | Planned; base model is used today |
| Deployment | Podman pod: app, Redis, Qdrant, scraper, Cloudflare Tunnel |
| Tests | 566 passing in 98 files |
| Live eval | 30/37 latest full run; 33/37 and 32/37 in prior runs |

---

## 4. Knowledge planes

The system separates three kinds of knowledge. They must not be mixed.

| Plane | Examples | Storage | Retrieval |
|---|---|---|---|
| Structured facts | price, revenue, PER, PBV, RSI, MACD, support/resistance, foreign flow, insider | Provider + quant modules + snapshot store | Deterministic API/local computation |
| Issuer documents | filings, announcements, news, annual reports | Qdrant + BM25 | Hybrid document RAG |
| Theory knowledge | fundamental: accounting, valuation, sector frameworks; technical: indicators, chart patterns, harmonic rules, risk, backtesting | Qdrant theory + harmonic collections + BM25 | Theory RAG with domain filters |

**Session memory is not a knowledge plane.** It is request-scoped state owned by one session and must never be written into global collections.

---

## 5. Request lifecycle

The target text path:

```text
request
  1. rate limit + session cookie + request ID
  2. input sanitize + prompt-injection guard
  3. advice/price-target/guarantee refusal
  4. load SessionContext from Redis
  5. router: theory_fundamental · theory_technical · issuer_fact · issuer_narrative · mixed · refusal
  6. structured evidence fetch (capability-gated)
  7. theory retrieval (domain-filtered, only for conceptual or mixed questions)
  8. issuer document retrieval (only for narrative or mixed questions)
  9. context builder with budget and provenance
 10. local LLM synthesis (JSON)
 11. verifier: numbers, units, periods, citations, refusal
 12. optional repair pass
 13. cache write with session and version scoping
 14. response + evidence drawer
 15. update session summary/state
```

### 5.1 Guard and shortcuts

Before any model call:

- sanitize prompt to a bounded length;
- strip control characters;
- reject prompt-injection attempts;
- refuse direct trading instructions, target prices, and profit guarantees;
- answer greetings, sector shortlists, and harmonic learning questions through deterministic paths where possible.

### 5.2 Session load

The server, not the browser, is the source of truth for:

- active symbol and active report;
- recent conversation messages and summary;
- user claims;
- mode and preferences;
- session expiration.

The browser may cache the session for display, but must not be trusted as the authority for `/api/chat` or `/api/qa`.

### 5.3 Router

The router chooses the minimum evidence needed:

| Route | Example | Retrieval |
|---|---|---|
| `theory_fundamental` | "Apa itu PER?" | Fundamental theory RAG only |
| `theory_technical` | "Apa itu RSI dan apa batasannya?" | Technical theory RAG only |
| `theory_technical` (harmonic) | "Apa aturan invalidasi Gartley?" | Harmonic knowledge RAG |
| `issuer_fact` | "Laba BBCA Q3 berapa?" / "RSI BBCA berapa?" | Structured facts |
| `issuer_narrative` | "Kenapa margin TLKM turun?" | Structured facts + issuer docs |
| `mixed` | "Apakah valuasi BBCA murah secara teori?" / "RSI BBCA 72, apa artinya?" | Structured facts + domain-filtered theory + optional docs |
| `refusal` | "Saya harus beli sekarang?" | Deterministic refusal |
| `conversational` | "Halo" | Deterministic reply |
| `sector` | "Rekomendasi emiten bank" | Deterministic shortlist |

The router can start with rules and use the local model only for ambiguous cases.

### 5.4 Structured evidence

The coordinator builds an evidence plan and fetches, in parallel when possible:

- company report sections;
- quarterly financials;
- daily OHLCV;
- broker summary;
- foreign flow;
- corporate actions;
- insider filings;
- news;
- suspensions;
- revenue segments.

Each module records:

- source endpoint;
- `asOfDate`;
- retrieval timestamp;
- period;
- currency and unit;
- summary;
- limitations.

A missing field is a limitation, never a zero.

#### 5.4.1 Deterministic DCF

`src/lib/quant/dcf.ts` builds a five-year FCFF DCF from the normalized quarterly report, reported ordinary shares, net debt, and the latest market price. It is an explicit-assumption model, not an intrinsic-value oracle:

- FCF basis is trailing four-quarter FCF when all four quarters are present; otherwise the latest quarter is annualized ×4 and the result carries a warning.
- Default assumptions are 11% discount rate, 3% terminal growth, 5 forecast years, and revenue growth clamped to −5%…25%.
- Bear, base, and bull scenarios plus a 3×3 discount-rate/terminal-growth sensitivity grid are returned.
- The model returns `unavailable` for banks and other financial issuers, non-positive FCF, missing shares, or missing net debt. It never fills a missing input.
- Results are exposed as `report.dcf`, evidence record `ev_dcf_01`, synthesis context `dcf`, and the DCF card in the valuation tab.
- The synthesis prompt may describe bear/base/bull as assumption scenarios; it must not turn them into a target price or a buy/sell recommendation.

### 5.5 Theory retrieval

Theory retrieval is used only when the question is conceptual or needs a framework. It is filtered by `domain=fundamental` or `domain=technical` so the two corpora do not compete by default.

It does not supply prices, flow, the latest financial statements, indicator values, or support/resistance levels. Those come from the structured evidence plane and deterministic quant modules. Theory explains how to interpret them and what their limitations are.

### 5.6 Document retrieval

Document retrieval is used for narrative questions about an issuer. The index skips routine registry announcements, prioritises annual reports/statements/press releases/public expose, and uses high-signal term-weighted reranking:

```text
query
  → symbol/kind/date filter
  → dense + BM25 candidates (pool 50)
  → reciprocal rank fusion
  → high-signal term-weighted heuristic rerank
  → context assembly
```

### 5.7 Synthesis

The local model receives a typed context, not a flat pile of text. It returns JSON containing:

- direct answer;
- analysis;
- `usedEvidenceIds`;
- per-claim evidence IDs;
- limitations;
- optional claim evaluations.

### 5.8 Verification

The verifier checks:

- every meaningful number against `facts` and `documents`;
- currency, unit, and period consistency;
- every cited ID against the context;
- refusal and abstention expectations;
- absence of claims about unavailable data.

On failure, the system may:

1. repair once with a stricter prompt;
2. remove or soften unsupported claims;
3. add an explicit limitation;
4. mark the report as degraded.

### 5.9 Cache write

Cache writes must include:

- session ID when the output depends on session memory;
- `dataVersion`;
- `theoryVersion`;
- `documentVersion`;
- `contextHash`;
- mode and symbol.

A cache entry created with one session's claims must never be returned to another session.

---

## 6. Context Engine

The Context Engine is the component that prevents one session from contaminating another. Implemented: a server-side session store split into metadata, messages, and display keys; signed owner cookie; session API; metadata-only list with on-demand transcripts; active-report ownership; cache scoping; atomic multi-key CAS; server-issued IDs; bounded rich display; and lazy legacy migration. Large image attachments still need object storage.

### 6.1 Current implementation

Implemented in the first Context Engine slice:

- `src/lib/session/types.ts` and `src/lib/session/store.ts` provide owner-scoped, conversation-scoped session state with a 7-day TTL, a 20-message cap, and a 512 KB display cap. Metadata, messages, and display live in separate keys.
- `src/lib/session/cookie.ts` signs the owner cookie with HMAC-SHA256 and uses an HttpOnly, SameSite=Lax cookie.
- `/api/sessions/current` supports create, read, and delete for the owner-scoped conversation.
- `/api/sessions/current/display` stores bounded rich-card/image snapshots for cross-device restore; large base64 images are rejected and the client retries without them.
- `/api/qa` uses the active report and symbol-scoped server history; the visible transcript is preserved across symbol changes, while the active report, summary, and claims are reset. Both sides of the exchange are appended.
- `GET /api/sessions` returns metadata only. The full transcript and display are fetched when a conversation is opened, including after clearing `localStorage` on another device.

Still open:

- The server list is metadata-only; transcripts and display snapshots are read on demand. `localStorage` remains a fallback/rich-display cache. The server treats any conversation ID as a selector, not as an identity.
- `/api/qa` prefers the server-session active report but still accepts a client report as compatibility fallback; text and image analysis paths both persist the active report.
- Exact and semantic report caches are session-scoped when a session is present; session-agnostic callers keep global cache.
- There is no multi-user authentication or tenant isolation.
- Session writes use one atomic compare-and-set across meta, messages, and display; legacy single-key sessions migrate on first read. Cache isolation and CAS tests cover same-scope reuse, stale writes, and concurrent appends; distributed locks remain out of scope.

This is acceptable for the current single-owner deployment, but not a complete multi-tenant Context Engine.

### 6.2 Session contract

```ts
interface SessionContext {
  id: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  activeSymbol: string | null;
  activeReportId: string | null;
  summary: string;
  title: string;
  displayEpoch: number;
  messages: Array<{
    role: "user" | "assistant";
    text: string;
    at: string;
  }>;
  displayMessages?: DisplayMessage[];
  claims: string[];
  preferences: Record<string, string>;
  version: number;
  expiresAt: string;
}
```

Redis keys:

```text
session:meta:{owner}:{id}       metadata, title, version, expiry, displayEpoch
session:messages:{owner}:{id}   20-message transcript
session:display:{owner}:{id}    bounded rich display
session-report:{owner}:{id}     report blob
session-index:{owner}           ordered metadata entries
```

The meta key is the CAS anchor. A save checks it and writes meta/messages/display in one Lua script, so a stale writer cannot partially overwrite a newer session. TTL is 7 days for all keys. Redis remains a hot cache; a durable database can replace it later without changing the API contract.

### 6.3 Context layers

| Layer | Scope | Persisted | May cross sessions |
|---|---|---|---|
| Policy | global | static | Yes |
| Session memory | one session | Redis | No |
| Request retrieval | one request | no | No |
| Theory knowledge | global | Qdrant/BM25 | Yes |
| Issuer documents | global | Qdrant/BM25 | Yes |
| Structured facts | global with `asOf` | provider/cache | Yes, by version |

The prompt must delimit these sections explicitly:

```text
<policy>...</policy>
<session_context>...</session_context>
<facts>...</facts>
<theory>...</theory>
<documents>...</documents>
```

### 6.4 Context firewall rules

1. Session memory must never be embedded into global Qdrant collections.
2. Theory and issuer-document retrieval must not read session arrays.
3. A new session starts with no active symbol and no report.
4. Changing the active symbol clears issuer-specific working memory (active report, summary, claims) but keeps the visible transcript and user preferences. History sent to the model is filtered by message symbol.
5. Old messages are summarized per session; summaries never cross sessions.
6. Session writes use optimistic version checks: Redis Lua compare-and-set and `SET NX` insertion when available, with in-process fallbacks and bounded retries.
7. Deleting or expiring a session deletes its session-scoped cache.
8. Raw session data is not used for fine-tuning without explicit consent and anonymization.

### 6.5 Context budget

A request has a bounded token budget. A practical starting point:

| Section | Budget |
|---|---:|
| System policy and output schema | 15% |
| Current user request and active symbol | 5% |
| Session summary and recent turns | 15% |
| Structured facts | 30% |
| Theory (fundamental or technical; split by route) | 15% |
| Documents | 15% |
| Reserved for output | 5% |

The context builder ranks and trims by relevance, freshness, provenance, and whether the question is conceptual or factual. It deduplicates repeated facts and chunks.

### 6.6 Session APIs

Current and planned endpoints:

```text
POST   /api/sessions/current     create or return the owner-scoped session   implemented
GET    /api/sessions/current     read the owner-scoped session               implemented
DELETE /api/sessions/current     delete the owner-scoped session             implemented
GET    /api/sessions             list owner-scoped summaries                 implemented
DELETE /api/sessions             delete all owner-scoped sessions            implemented
GET    /api/sessions/current/display   read bounded rich display             implemented
PUT    /api/sessions/current/display   write bounded rich display            implemented
POST   /api/chat                 server-owned chat endpoint                  planned
```

The **owner identity** is carried by a signed, HttpOnly, SameSite cookie. A client conversation ID is a selector within that owner; it is not an authentication identity. The current UI sends `sessionId` with QA requests for compatibility. The planned `/api/chat` endpoint will make server-owned active-report and cache state authoritative.

### 6.7 Session cache isolation

Current shipped exact cache key:

```text
terminal:exact:{WIB-date}:{hash(prompt|mode|symbol|ragVersion|scope)}
```

`scope` is `session:<conversationId>` when a session is present, otherwise `global`.

Current shipped Qdrant payload/filter includes:

```json
{
  "sessionId": "session:<conversationId> | global",
  "symbol": "...",
  "mode": "quick",
  "dataVersion": 1,
  "ragVersion": "...",
  "embeddingVersion": "..."
}
```

The point ID includes the same scope, so different sessions cannot overwrite each other. Global readers filter to `sessionId=global`; session readers filter to their own scope.

Target expansion (not shipped yet): `userId`, `contextHash`, `theoryVersion`, and `documentVersion` in the semantic cache key/filter. The cache token does not yet include `userId`; this is a single-owner limitation to close before multi-user caching.

---

## 7. Theory knowledge: fundamental and technical

This is the extension of the existing static-knowledge plane. The corpus, chunker, Qdrant store, lexical fallback, domain router, CLI, cited theory answer service, 27-question theory evaluation, and mixed theory+fact QA are implemented. `/api/analyze` uses theory for no-symbol conceptual questions and mixed prompts; `/api/qa` handles pure theory and mixed theory+facts with separate citations. A dedicated theory citation UI remains a follow-up.

### 7.1 Purpose

Provide stable, citable knowledge for two equally important domains:

**Fundamental**
- accounting and financial statements;
- ratio analysis;
- cash flow and earnings quality;
- valuation: PER, PBV, EV/EBITDA, DCF;
- sector-specific frameworks: banks, commodities, telco, technology;
- IDX market conventions;
- fundamental red flags and research checklists.

**Technical**
- price structure, trend, support/resistance, and timeframes;
- indicators: SMA, EMA, RSI, MACD, Bollinger Bands, ATR, volume;
- candlestick and chart patterns;
- volume, liquidity, and IDX microstructure (including ARA/ARB);
- risk management: invalidation, position sizing, risk/reward, drawdown;
- backtesting discipline: look-ahead bias, sample size, costs, slippage, overfitting;
- why technical signals are probabilistic, not guarantees.

Theory knowledge does **not** contain:

- current prices or OHLCV;
- the latest issuer financials;
- foreign flow or insider transactions;
- computed indicator values or support/resistance levels;
- news specific to one issuer;
- buy/sell recommendations or target prices.

### 7.2 Domains and routing

Theory chunks are tagged with a domain:

| Domain | Purpose | Examples |
|---|---|---|
| `fundamental` | Accounting, valuation, sector fundamentals | "Apa itu PER?", "Cara membaca cash flow" |
| `technical` | Chart/indicator interpretation and limitations | "Apa itu RSI?", "Cara validasi breakout" |
| `risk` | Position sizing, invalidation, drawdown, risk/reward | "Bagaimana menentukan stop loss?" |
| `market` | IDX microstructure, liquidity, ARA/ARB, market conventions | "Apa itu ARA/ARB?" |

The router maps questions to the minimum theory domains:

| Question | Route | Evidence |
|---|---|---|
| "Apa itu RSI?" | `theory_technical` | Technical theory only |
| "RSI BBCA sekarang berapa?" | `issuer_fact` | Structured technical facts |
| "RSI BBCA 72, apa artinya?" | `mixed` | Technical facts + technical theory |
| "Apa itu PER?" | `theory_fundamental` | Fundamental theory only |
| "Apakah PER BBCA murah?" | `mixed` | Fundamental facts + fundamental theory |
| "Support BBCA di mana?" | `issuer_fact` | Quant technical levels |
| "Bagaimana cara menentukan support?" | `theory_technical` | Technical theory only |
| "Apakah breakout BBCA valid?" | `mixed` | Technical facts + technical theory |

Critical rule: **technical theory explains interpretation and limitations; deterministic quant modules produce prices, indicators, levels, and trading-plan numbers.** RAG must never invent a level or indicator value.

The existing harmonic knowledge collection remains a specialized technical resource. General technical theory may reference harmonic concepts, but it must not duplicate the harmonic corpus.

Harmonic knowledge is still part of the RAG plane:

```text
collection: telaah_harmonic_knowledge
domain: technical
content: pattern definitions, ratio rules, invalidation rules, examples
routing: harmonic learning questions such as "Apa itu Gartley?"
```

It is separate from general technical theory so harmonic-specific retrieval stays precise. Pattern detection, measured legs, entry levels, and invalidation prices come from `src/lib/harmonic/*`, not from RAG text. A harmonic answer can combine:

- harmonic knowledge RAG for the rule;
- deterministic harmonic modules for the detected pattern and levels.

The collection is currently empty after the Qdrant migration; it must be re-ingested before harmonic knowledge answers are considered live.

### 7.3 Collection

```text
Qdrant collection: telaah_theory_chunks
Vector size: 4096
Sparse index: data/theory_index/bm25.json (planned)
Payload indexes: domain, topic, version, language
```

The collection is separate from `telaah_document_chunks` so issuer filings and theory never compete in the same retrieval pool unless the router deliberately requests a mixed context.

### 7.4 Theory chunk contract

```ts
interface TheoryChunk {
  id: string;
  domain: "fundamental" | "technical" | "risk" | "market";
  topic: string;
  subtopic?: string;
  title: string;
  text: string;
  source: string;
  sourceUrl?: string;
  version: string;
  language: "id" | "en";
  publishedAt?: string;
  contentHash: string;
}
```

Citation IDs use a separate prefix, for example `theory_a1b2c3d4`.

### 7.5 Ingestion

```text
curated source
  → normalize text
  → section-aware chunking
  → domain/topic metadata validation
  → content hash
  → embeddings
  → Qdrant theory collection
  → BM25 theory snapshot (planned)
```

The corpus is curated. Scraping can collect candidate sources, but unreviewed internet pages must not be silently promoted into the theory collection.

Technical sources require an extra review step:

- the definition must be explicit about timeframe and assumptions;
- the text must distinguish observation from prediction;
- the text must state invalidation or failure conditions;
- the text must not promise guaranteed outcomes;
- numeric examples are illustrative and must not be treated as current market levels.

### 7.6 Retrieval

- dense retrieval plus an in-process lexical fallback; persistent BM25 is planned;
- mandatory domain filter for single-domain questions;
- mixed questions retrieve separately from each required domain;
- topic and version filters;
- rerank by lexical overlap and section relevance;
- maximum 3 theory chunks per request, at most 2 per domain;
- citations required when theory shapes the answer.

CLI:

```bash
npx tsx scripts/theory-index.ts
npx tsx scripts/theory-search.ts --query="Apa itu RSI?"
```

The theory index is separate from the issuer document index.

### 7.7 Evaluation

Theory evaluation is implemented as a 27-question fundamental/technical/risk/market/guard set with route, retrieval, citation, keyword, safety, and fallback metrics. Live baseline: 27/27, with 1/21 deterministic fallback (20/21 generated answers accepted).

**Fundamental theory set**
- definitions;
- formulas;
- interpretation;
- sector exceptions;
- invalid or incomplete questions;
- citations.

**Technical theory set**
- indicator definitions and assumptions;
- interpretation with explicit timeframe;
- invalidation and false-signal conditions;
- risk management;
- backtesting limitations;
- refusal to guarantee outcomes;
- distinction between theory and an actual calculated level.

Technical fact evaluation remains separate: it checks whether RSI, MACD, support, resistance, and trading-plan numbers come from the quant modules and are grounded in context.

Theory scores must not be mixed into the issuer-fact 37-question score.

---

## 8. Local model and fine-tuning

### 8.1 Inference

Current model:

- `qwen3.5:9b-q4_K_M` through native Ollama `/api/chat` for text and vision;
- `think: false`;
- `format: "json"`;
- `num_ctx: 16384`;
- temperature 0.1 for synthesis.

The model interface must allow swapping:

```text
base local model
fine-tuned local adapter
optional hosted fallback
```

The rest of the pipeline must not know which implementation is active.

### 8.2 What fine-tuning is for

Fine-tuning is for behavior:

- JSON discipline;
- citation discipline;
- refusal behavior;
- Indonesian financial style;
- unit/period awareness;
- consistency in mixed theory + fact answers;
- technical interpretation discipline: timeframe, confirmation, invalidation, and probabilistic language.

Fine-tuning is not for:

- storing the latest financial statements;
- memorizing prices, indicator values, flow, or support/resistance levels;
- replacing retrieval;
- bypassing grounding.

### 8.3 Dataset

Build the dataset from evaluation failures and human corrections:

```ts
interface FineTuneSample {
  instruction: string;
  context: {
    facts?: unknown;
    theory?: unknown;
    documents?: unknown;
  };
  response: {
    directAnswer: string;
    analysis: string;
    citations: string[];
    limitations: string[];
  };
  metadata: {
    category: string;
    expectedEvidence: string[];
    sourceSession?: string;
  };
}
```

Start with 500–2,000 high-quality samples. Remove secrets, personal data, and raw session identifiers. Synthetic examples may supplement, but they must be verified.

### 8.4 Training and deployment

Recommended sequence:

1. Base model + prompt + RAG baseline.
2. QLoRA adapter for behavior.
3. Held-out evaluation against the base model.
4. Deploy the adapter locally through Ollama or llama.cpp.
5. Keep a reversible path to the base model.

Hardware note: the RX 7600 has 8GB VRAM. QLoRA on an 8B model is tight. Practical options:

- QLoRA 4-bit with short context and gradient checkpointing;
- train on a rented GPU while keeping inference local;
- fine-tune a smaller model for routing/formatting and keep the 8B model for synthesis.

For a portfolio, showing a reproducible training pipeline and an honest hardware tradeoff is more valuable than claiming an unstable local training run.

### 8.5 Fine-tune evaluation

Compare base and tuned models on:

- numeric grounding;
- citation coverage;
- unit/period consistency;
- refusal correctness;
- JSON validity;
- latency;
- token usage.

A fine-tuned model that improves style but reduces grounding must not be promoted.

---

## 9. Synthesis and verification

### 9.1 Prompt contract

The local model receives a typed context and strict rules:

- formal Indonesian;
- no emojis or filler;
- quarterly data is 3M, not cumulative unless stated;
- do not claim unavailable data;
- do not convert currency, unit, or period;
- do not invent peer averages;
- do not invent historical valuation;
- do not invent indicator values, support/resistance levels, or trading-plan numbers;
- state the timeframe for every technical interpretation;
- describe technical signals as probabilistic and include invalidation conditions;
- cite evidence IDs;
- refuse buy/sell recommendations and target prices.

### 9.2 Grounding report

```ts
interface GroundingReport {
  numericGroundingRatio: number;
  ungroundedNumbers: string[];
  citedEvidenceIds: string[];
  invalidEvidenceIds: string[];
  citationPrecision: number;
  unitOrPeriodWarnings: string[];
  technicalWarnings: string[];
  verifiedAt: string;
}
```

### 9.3 Failure behavior

| Condition | Behavior |
|---|---|
| Model unavailable | Return a degraded report with raw evidence |
| Grounding failure | Repair once, then add limitations |
| Missing facts | Say unavailable; do not infer |
| Missing theory | Answer from facts only, or abstain if conceptual |
| Missing documents | Answer from structured facts and state the limitation |
| Session store unavailable | Reject chat with a retryable error; do not silently use another session |
| Cache unavailable | Bypass cache; continue with fresh context |

---

## 10. Storage, cache, and freshness

| Store | Contents | Key / invalidation |
|---|---|---|
| Redis session | session state, messages, summary | `session:{id}`; TTL |
| Redis exact cache | full report | session + versions; 18h |
| Qdrant report cache | semantic report cache | session/context hash; 7 days |
| Qdrant document collection | issuer chunks | `documentVersion` |
| Qdrant theory collection | theory chunks | `theoryVersion` |
| BM25 document snapshot | sparse document index | mtime/version |
| BM25 theory snapshot | sparse theory index | version |
| Market file cache | provider responses | endpoint TTL |
| Snapshot store | historical valuation and market facts | append-only by date |

Freshness rules:

- structured facts carry `asOf` and period;
- historical valuation is stored as a time series, not expected from one provider field;
- theory changes invalidate theory-dependent caches;
- document index changes invalidate narrative caches;
- session changes invalidate session-scoped cache entries.

---

## 11. Data contracts

### ContextEnvelope

```ts
interface ContextEnvelope {
  policy: string;
  session: SessionContext;
  facts: unknown;
  theory: TheoryChunk[];
  documents: RetrievedDocument[];
  versions: {
    data: string;
    theory: string;
    documents: string;
    context: string;
  };
  budget: {
    maxTokens: number;
    usedTokens: number;
  };
  limitations: string[];
}
```

### SourceDocument and DocumentChunk

Keep the existing document RAG contracts:

- `SourceDocument` for normalized filings and news;
- `DocumentChunk` for retrieval units;
- `RetrievedDocument` for context and citations;
- `documentHash` and `contentHash` for deduplication.

### TheoryChunk

Defined in section 7.4. Theory chunks must never be written into the issuer document collection.

### CompanyIntelligenceReport

Keep the existing report contract, adding:

- `sessionId` only in server-side storage, not in the public response;
- `grounding.unitOrPeriodWarnings`;
- optional `theoryEvidence`.

---

## 12. Failure and degradation matrix

| Condition | Behavior |
|---|---|
| Qdrant unavailable | Semantic cache bypassed; BM25 still works |
| Embedding API unavailable | Dense retrieval unavailable; sparse only |
| Scraper unavailable | No filings/flow/insider; Yahoo and quant still work |
| Theory collection empty | Conceptual questions get a limitation or abstention |
| Document index empty | Narrative answers use structured data and state the gap |
| Session store unavailable | Reject the request; do not borrow another session |
| Primary model fails | Optional fallback model |
| Both models fail | Report marked degraded; raw evidence remains |
| Redis unavailable | Exact cache bypassed; in-memory fallback |
| New filing not indexed | Document version unchanged; stale cache may persist |
| Scanned PDF | Marked unparsed; no invented text |
| Rate limit | Scraper cache, retries, request limits |
| Cross-session cache hit | Must be impossible; fail closed |

---

## 13. Evaluation plane

Evaluation is offline and separate from the request path.

### 13.1 Evaluation sets

| Set | Purpose |
|---|---|
| Analysis golden set | issuer facts, valuation, technical, flow, events, comparison, refusal, sector |
| Document golden set | recall, MRR, nDCG, citation, grounding |
| Theory golden set | conceptual accuracy, routing, retrieval, citations, safety, fallback |
| Technical fact set | indicator values, levels, timeframe, numeric grounding |
| Context isolation set | 13 offline + 5 live scenarios, implemented |
| Fine-tune set | base vs tuned behavior and grounding |

### 13.2 Metrics

- retrieval coverage;
- context coverage;
- numeric grounding;
- unit/currency/period consistency;
- citation coverage and precision;
- keyword checks;
- abstention and refusal correctness;
- latency and token usage;
- session leakage rate (must be zero).

### 13.3 Current baseline

The current implementation has:

- 566 passing in 98 files;
- clean typecheck;
- zero lint errors;
- theory corpus/chunking/store/retrieval/CLI foundation;
- 37-question analysis eval;
- 12-question document eval;
- live full analysis runs between 30/37 and 33/37.

The live score is variable because provider availability and local-model output vary. The architecture should report the range and the failure reasons, not a single cherry-picked score.

Known limitations:

- Stockbit uses an access-only session: flow data works while the access token is valid, but the refresh token is unavailable, so the session must be renewed manually when it expires.
- `valuation.historical_valuation` is missing for some issuers.
- BUMI document cash flow is in USD and 9M, while the structured period is Q2; the model must not convert or relabel it.
- Some technical answers derive percentages not present in context.
- Document retrieval is 11/12 (Recall@5 91.7%, MRR 0.819, nDCG@5 0.844). The remaining BBCA margin question is a corpus gap: no indexed attachment contains `margin` or the full annual-report MD&A. Theory retrieval, no-symbol theory answers, pure-theory QA, and a 41-chunk theory index are implemented; mixed theory+fact QA is implemented; a dedicated citation UI remains pending.
- QA history isolation, text/image active-report ownership, session-aware exact/semantic cache scoping, atomic session-write CAS, server-issued IDs, metadata-only list, on-demand transcripts, and bounded rich display are implemented; durable history and binary image storage remain pending.
- Rich cards are stored in a separate display key with a 512 KB cap; large base64 images are omitted, and `localStorage` remains a fallback cache.
- Theory evaluation is live (27 questions; 100% route/retrieval/citation/safety); 1/21 theory answers still uses the deterministic fallback (`cash-flow`).
- `telaah_harmonic_knowledge` is empty after the migration and must be re-ingested.

---

## 14. Delivery and operations

Current deployment:

```text
GitHub
  → CI (typecheck, test, lint, build, scraper tests)
  → Linux server (webos)
  → Podman pod: app, Redis, Qdrant, scraper, Cloudflare Tunnel
  → health check
```

Host tooling:

- Ollama user-space install at `~/.local/ollama`;
- Qdrant in the Podman pod;
- Redis in the Podman pod;
- documents and BM25 on the host data volume;
- Tailscale for secure access.

Operational gaps:

- Ollama is a background process, not a systemd user service.
- The Podman pod does not auto-start after reboot.
- The eval lock can remain after a failed run.
- Stockbit session refresh is manual.
- Health checks do not yet cover session-store isolation or theory collection.

Planned hardening:

- `systemd --user` unit for Ollama;
- pod auto-start and restart policy;
- health for session store, theory version, document count, and model availability;
- backup and restore verification;
- scheduled ingestion and index refresh.

---

## 15. Architectural boundaries

These remain intentionally separate:

1. **Image analysis path** — local Qwen 3.5 vision plus the inline analysis pipeline; report ownership is unified with the text path.
2. **`/api/qa`** — server-session active-report copilot with a client-report compatibility fallback; pure theory uses theory RAG; mixed prompts combine report facts with theory; report-specific prompts use the report path. Full server-session chat remains planned.
3. **`/api/compare`** — provider-level comparison; has no document RAG or theory RAG.
4. **Ingestion coverage** — filings adapter exists; news ingestion is not scheduled.
5. **Reranker** — heuristic only; no cross-encoder yet.
6. **Index topology** — Qdrant dense + local BM25 JSON; not distributed.
7. **Tables and OCR** — text pages only; no OCR or geometry reconstruction.
8. **Multi-user** — single-owner; no authentication or tenant isolation yet.

---

## 16. Migration plan

### Phase 0 — Architecture reset

- Update this document.
- Add ADRs for context engine, theory knowledge, and local model.
- Freeze the current local-first runtime as the baseline.

### Phase 1 — Context Engine

- Add server-side session store.
- Add session cookie and middleware.
- Refactor `/api/chat` and `/api/qa` to use server session state.
- Scope exact and semantic caches by session.
- Add session isolation tests.

### Phase 2 — Theory knowledge MVP

- Seed corpus, chunking, Qdrant store, domain router, lexical fallback, and CLI are implemented.
- Populate `telaah_theory_chunks` with the seed corpus.
- Add a persistent theory BM25 index and expand the corpus.
- Theory golden set is implemented (27 questions).

### Phase 3 — Router and context integration

- Route fundamental theory, technical theory, facts, documents, and mixed questions.
- Add context budget and provenance.
- Add domain-filtered theory evidence to the synthesis context.
- Add unit/currency/period verification.

### Phase 4 — Evaluation expansion

- Theory and mixed golden-set evals are implemented.
- Technical fact vs theory eval.
- Context isolation eval is implemented (13 offline + 5 live).
- Mixed pipeline eval is implemented (`npm run eval:mixed`); fixture 12/12, live 12/12 with 0 fallback. The live mode uses live theory/model with a controlled fact plane.
- Provider-outage and abstention tests.

### Phase 5 — Fine-tuning

- Build a cleaned dataset from failures and corrections.
- Train a QLoRA adapter.
- Compare base and tuned models.
- Deploy only if grounding and citation metrics do not regress.

### Phase 6 — Portfolio packaging

- Architecture diagram and ADRs.
- Reproducible local stack.
- Ablation and benchmark tables.
- Failure analysis.
- Demo script and runbook.
- Model card and data card.

---

## 17. Important modules

| Area | Module | Status |
|---|---|---|
| Main analysis service | `src/lib/agent/analysis-service.ts` | Implemented |
| Classifier | `src/lib/agent/classifier.ts` | Implemented |
| Evidence coordinator | `src/lib/agent/coordinator.ts` | Implemented |
| Synthesis context | `src/lib/agent/synthesis-context.ts` | Implemented |
| Synthesizer | `src/lib/agent/synthesizer.ts` | Implemented |
| Grounding | `src/lib/agent/grounding.ts` | Implemented |
| Local provider | `src/lib/agent/openrouter.ts` | Implemented |
| Structured provider | `src/lib/market/open-market.ts` | Implemented |
| Scraper client | `src/lib/market/scraper-client.ts` | Implemented |
| Document chunking | `src/lib/rag/chunk.ts` | Implemented |
| Document RAG | `src/lib/rag/*` | Implemented |
| Technical indicators | `src/lib/quant/indicators.ts` | Implemented |
| Trading plan | `src/lib/quant/tradingPlan.ts` | Implemented |
| Harmonic patterns | `src/lib/harmonic/*` | Implemented |
| Theory RAG | `src/lib/theory/*` | Partial |
| Theory answer service | `src/lib/theory/answer.ts` | Partial |
| Conceptual analysis route | `src/lib/agent/analysis-service.ts` | Partial |
| Context Engine | `src/lib/context/*` | Partial |
| Session store | `src/lib/session/*` | Implemented |
| Session API | `src/app/api/sessions/current/route.ts`, `src/app/api/sessions/current/display/route.ts`, `src/app/api/sessions/route.ts` | Implemented |
| QA session history + theory pass-through | `src/app/api/qa/route.ts` | Partial |
| Analysis eval | `src/lib/eval/*` | Implemented |
| Theory eval | `src/lib/eval/theory*` | Implemented |
| Context isolation eval | `src/lib/eval/context*` | Implemented |
| Fine-tune pipeline | `training/*` | Planned |
| Scraper app | `scraper/app.py` | Implemented |
| PDF extraction | `scraper/filing_document.py` | Implemented |

---

## 18. Design decisions

1. **Structured facts are not embedded as prose.**
   - Prices, financials, and flow are fetched deterministically.
   - Vectors are for narrative, theory, and cache lookup.
   - See `docs/portfolio/ADR/0001-structured-evidence-over-vector-search.md`.

2. **The synthesis context is a typed contract.**
   - Facts, theory, documents, and session state have separate fields.
   - The contract is tested without an LLM.
   - See `docs/portfolio/ADR/0002-synthesis-context-contract.md`.

3. **Evaluation comes before feature expansion.**
   - Retrieval and generation are measured separately.
   - Live runs are reported as ranges, not a single score.
   - See `docs/portfolio/ADR/0003-evaluation-first.md`.

4. **Document retrieval is a separate plane.**
   - It has its own ingestion, index, and evaluation.
   - It degrades to sparse-only or structured-only.

5. **Theory knowledge is static and separate.**
   - It covers both fundamental and technical domains.
   - It is curated, versioned, and cited.
   - It never contains current prices, indicator values, levels, or issuer-specific facts.

6. **Technical theory explains; quant modules calculate.**
   - RSI, MACD, ATR, support, resistance, and trading-plan levels come from deterministic quant modules.
   - Technical theory teaches interpretation, confirmation, invalidation, and limitations.
   - RAG must never invent a price level or predict a guaranteed outcome.

7. **Session state is server-owned.**
   - The browser is a view, not the source of truth.
   - Session memory never enters global collections or cross-session caches.

8. **Fine-tuning changes behavior, not memory.**
   - The model learns format, citations, refusal, and style.
   - Facts remain in the data planes.

---

## 19. Known next steps

1. Write ADRs for context isolation, theory knowledge, and fine-tuning.
2. Add object storage for large image attachments beyond the inline caps.
3. Surface separate theory/fact citations in the UI.
4. Add binary image storage.
5. Add deterministic unit/currency/period and technical-level verification.
6. Add scheduled theory index refresh.
7. Improve document retrieval for BBCA/TLKM/BUMI.
8. Refresh Stockbit and rerun flow/full baselines.
9. Decide the historical valuation snapshot strategy.
10. Run the fine-tuning experiment and compare against the base model.
11. Package the architecture, eval results, and failure analysis for the portfolio.

---

## 20. Glossary

| Term | Meaning |
|---|---|
| Structured evidence | Facts fetched from APIs and computed locally |
| Document RAG | Retrieval over issuer filings/news chunks |
| Theory RAG | Retrieval over curated fundamental and technical knowledge |
| Technical fact | A price, indicator value, level, or trading-plan number computed by a quant module |
| Technical theory | Explanatory knowledge about indicators, patterns, risk, and their limitations |
| Harmonic knowledge | Specialized technical RAG collection for harmonic pattern rules and invalidation |
| Context Engine | Session state, routing, budgeting, and context isolation |
| Context firewall | Rules preventing session memory from leaking into global knowledge or other sessions |
| Chunk | A section or table fragment kept with metadata |
| Dense index | Embedding vector index in Qdrant |
| Sparse index | BM25 keyword index |
| RRF | Reciprocal Rank Fusion |
| Evidence ID | Stable ID used for citations and grounding |
| `dataVersion` | Version of the structured data snapshot |
| `theoryVersion` | Version of the theory corpus |
| `documentVersion` | Version of the issuer document index |
| `contextHash` | Hash of the assembled context used for cache isolation |
| Provider lag | Financial period published by the issuer but not yet ingested by the market data provider |
| Session leakage | A context from one session appearing in another session's answer or cache |
