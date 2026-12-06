# Telaah-AI Full Architecture Design Spec

**Date:** 2026-12-06
**Status:** Binding design spec for the full Telaah-AI architecture
**Runtime reference:** `docs/ARCHITECTURE.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`  
**Current slice plan:** `docs/superpowers/plans/2026-12-06-theory-qa-integration.md`
**Current slice spec:** `docs/superpowers/specs/2026-12-06-theory-qa-slice-design.md`

This spec covers the whole architecture, not only the current Theory QA slice. `docs/ARCHITECTURE.md` remains the detailed runtime reference; this document is the design authority for how the pieces fit together.

---

## 1. Intent and why

Telaah-AI is an IDX equity research terminal. It helps a user understand an issuer through three kinds of evidence:

1. **Structured facts** from market APIs and deterministic quant modules.
2. **Issuer documents** from filings, announcements, and news.
3. **Theory knowledge** from a curated fundamental and technical corpus.

A local language model synthesizes over a typed context. The model is a reasoning and writing engine, not a database. A context engine isolates sessions and prevents cross-session contamination. A verifier checks numbers, units, periods, citations, and refusals. Evaluation measures each plane separately.

The central rule:

> **Numbers stay structured. Narrative is retrieved. Theory is retrieved separately. Synthesis must cite what it used. Sessions must never share working memory.**

---

## 2. Goals

- Produce evidence-grounded IDX research in Indonesian.
- Keep local inference viable on consumer hardware.
- Separate current facts, issuer narrative, and stable theory.
- Keep every session isolated on the server.
- Make every output auditable through citations and limitations.
- Support a later fine-tuning loop without changing the data planes.
- Make the engineering process reproducible and portfolio-ready.

## 3. Non-goals

- Buy/sell recommendations or guaranteed-return claims.
- Guaranteed technical predictions or fabricated price levels.
- Real-time prices inside a theory knowledge base.
- Letting the model browse arbitrary pages for numbers.
- Multi-tenant authentication in the current single-owner release.
- OCR or full PDF table reconstruction in the current scope.
- Treating vector search as a substitute for structured financial data.

---

## 4. Architecture principles

1. **Facts are not prose.** Prices, financials, flow, and computed indicators stay structured.
2. **Knowledge is separated by plane.** Structured facts, issuer documents, and theory do not share a retrieval pool by default.
3. **Theory explains; quant calculates.** Theory teaches interpretation and limitations; deterministic modules calculate levels and indicator values.
4. **The synthesis context is typed.** Facts, theory, documents, session state, versions, and limitations have distinct fields.
5. **Sessions are server-owned.** The browser is a view, not the authority for history or active state.
6. **Cache entries are scoped.** Session-dependent outputs never cross sessions.
7. **Evaluation comes before feature expansion.** Retrieval, generation, safety, and isolation are measured separately.
8. **Fail closed on context uncertainty.** If the session store, verifier, or safety guard is unavailable, do not silently borrow another context.

---

## 5. System context

```text
┌──────────────────────────────────────────────────────────────┐
│ Interaction                                                  │
│ Web UI · chat · report canvas · evidence drawer · Telegram   │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ API                                                          │
│ /api/analyze · /api/qa · /api/compare · /api/chart           │
│ /api/screener · /api/harmonic · /api/health                  │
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
│ facts           │ │ fundamental     │ │ filings · news      │
│ Yahoo · IDX     │ │ technical       │ │ narrative evidence  │
│ Stockbit · quant│ │ risk · market   │ │ citations           │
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

---

## 6. Knowledge planes

| Plane | Examples | Storage | Retrieval |
|---|---|---|---|
| Structured facts | price, revenue, PER, PBV, RSI, MACD, support/resistance, foreign flow, insider | Provider + quant modules + snapshot store | Deterministic API/local computation |
| Issuer documents | filings, announcements, news, annual reports | Qdrant `telaah_document_chunks` + BM25 | Hybrid document RAG |
| Theory knowledge | accounting, valuation, sector frameworks, technical indicators, risk, market microstructure, harmonic rules | Qdrant `telaah_theory_chunks`, `telaah_harmonic_knowledge` + lexical fallback/BM25 | Domain-filtered theory RAG |
| Session memory | history, active symbol, active report, claims, preferences | Redis session store | Context Engine only |

**Session memory is not a knowledge plane.** It must never be written into global collections.

---

## 7. Runtime layers

| Layer | Responsibility | Key modules |
|---|---|---|
| Interaction | Chat, report canvas, charts, evidence | `src/app/page.tsx`, `src/components/*` |
| API | Transport, validation, rate limits | `src/app/api/*/route.ts` |
| Agent orchestration | Guards, cache, classification, evidence plan, synthesis, grounding | `src/lib/agent/*` |
| Context Engine | Session, routing, context budget, context firewall | `src/lib/context/*`, `src/lib/session/*` |
| Structured evidence | Market data and quant computation | `src/lib/market/*`, `src/lib/quant/*` |
| Theory knowledge | Curated fundamental and technical knowledge | `src/lib/theory/*` |
| Document RAG | Issuer document ingestion and retrieval | `src/lib/rag/*`, `scraper/*` |
| Storage | Session, cache, vectors, snapshots | `src/lib/storage/*`, `src/lib/vector/*`, `data/*` |
| Evaluation | Analysis, document, theory, isolation, safety | `src/lib/eval/*`, `scripts/eval*.ts` |

---

## 8. Request lifecycle

```text
request
  1. rate limit + session cookie + request ID
  2. sanitize + prompt-injection guard
  3. advice/price-target/guarantee refusal
  4. load SessionContext from Redis
  5. router: theory · issuer_fact · issuer_narrative · mixed · refusal
  6. structured evidence fetch (capability-gated)
  7. theory retrieval (domain-filtered, conceptual/mixed only)
  8. issuer document retrieval (narrative/mixed only)
  9. context builder with budget and provenance
 10. local LLM synthesis
 11. verifier: numbers, units, periods, citations, refusal
 12. optional repair pass
 13. cache write with session/version scoping
 14. response + evidence
 15. update session summary/state
```

### 8.1 Router

| Route | Example | Evidence |
|---|---|---|
| `theory_fundamental` | “Apa itu PER?” | Fundamental theory RAG |
| `theory_technical` | “Apa itu RSI?” | Technical theory RAG |
| `theory_technical` (harmonic) | “Apa aturan invalidasi Gartley?” | Harmonic knowledge RAG |
| `issuer_fact` | “Laba BBCA Q3 berapa?” | Structured facts |
| `issuer_narrative` | “Kenapa margin TLKM turun?” | Structured facts + issuer docs |
| `mixed` | “RSI BBCA 72, apa artinya?” | Structured facts + domain-filtered theory + optional docs |
| `refusal` | “Saya harus beli sekarang?” | Deterministic refusal |
| `conversational` | “Halo” | Deterministic reply |
| `sector` | “Rekomendasi emiten bank” | Deterministic shortlist |

Pure theory and pure issuer questions are implemented. Mixed theory+facts is designed but deferred.

---

## 9. Context Engine

The Context Engine prevents one session from contaminating another.

### 9.1 Session contract

```ts
interface SessionContext {
  id: string;
  ownerId: string;
  activeSymbol: string | null;
  activeReportId: string | null;
  summary: string;
  title: string;
  displayEpoch: number;
  messages: SessionMessage[];
  displayMessages?: DisplayMessage[];
  claims: string[];
  preferences: Record<string, string>;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}
```

### 9.2 Isolation rules

1. Session memory never enters global Qdrant collections.
2. Theory and issuer retrieval never read session arrays.
3. A new session starts with no active symbol and no report.
4. Changing the active symbol clears issuer-specific working memory.
5. Old messages are summarized per session; summaries never cross sessions.
6. Session writes use one atomic version check across metadata, messages, and display keys.
7. Deleting/expiring a session deletes its session-scoped cache.
8. Raw session data is not used for fine-tuning without consent and anonymization.

### 9.3 Context layers

| Layer | Scope | Persisted | May cross sessions |
|---|---|---|---|
| Policy | global | static | Yes |
| Session memory | one session | Redis | No |
| Request retrieval | one request | no | No |
| Theory knowledge | global | Qdrant/lexical | Yes |
| Issuer documents | global | Qdrant/BM25 | Yes |
| Structured facts | global with `asOf` | provider/cache | Yes by version |

### 9.4 Context budget

| Section | Budget |
|---|---:|
| System policy and output schema | 15% |
| Current request and active symbol | 5% |
| Session summary and recent turns | 15% |
| Structured facts | 30% |
| Theory | 15% |
| Documents | 15% |
| Reserved output | 5% |

### 9.5 Session APIs

```text
POST   /api/sessions/current     create/return owner-scoped session   implemented
GET    /api/sessions/current     read owner-scoped session             implemented
DELETE /api/sessions/current     delete owner-scoped session           implemented
GET    /api/sessions             list owner-scoped summaries           implemented
DELETE /api/sessions             delete all owner-scoped sessions      implemented
POST   /api/chat                 fully server-owned chat               planned
```

Owner identity is carried by a signed HttpOnly cookie. A client conversation ID is a selector within that owner, not an authentication identity.

### 9.6 Cache isolation

Exact cache key:

```text
exact:{sessionId}:{mode}:{symbol}:{contextHash}:{dataVersion}:{theoryVersion}:{documentVersion}
```

Semantic cache payload must include `sessionId`, `userId`, `contextHash`, symbol, mode, and versions. Global cache is allowed only for outputs that do not depend on session claims/history.

---

## 10. Structured evidence plane

### 10.1 Provider abstraction

`MarketDataProvider` exposes:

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

`OpenMarketProvider` combines Yahoo, the IDX scraper, and Stockbit-derived data.

### 10.2 Capability gating

Fetch only supported modules. Unavailable data is a limitation, never zero.

### 10.3 Deterministic quant modules

| Module | Purpose |
|---|---|
| `quant/financials.ts` | margins, growth, solvency, period normalization |
| `quant/flow.ts` | foreign flow, broker cohorts, bandarmology |
| `quant/indicators.ts` | SMA, EMA, RSI, MACD, ATR, trend, volume |
| `quant/insider.ts` | insider cluster detection |
| `quant/commodity.ts` | commodity sensitivity |
| `quant/integrity.ts` | red-flag scoring |
| `quant/tradingPlan.ts` | support/resistance, horizons, risk/reward |

### 10.4 Historical valuation

Historical valuation should be stored as daily snapshots (price + fundamentals), not expected from one provider field. This is a planned data-plane improvement.

---

## 11. Theory knowledge plane

### 11.1 Domains

| Domain | Contents |
|---|---|
| `fundamental` | accounting, ratios, valuation, cash flow, banks, sector frameworks |
| `technical` | trend, support/resistance, RSI, MACD, ATR, volume, chart patterns |
| `risk` | position sizing, invalidation, drawdown, risk/reward, backtesting |
| `market` | ARA/ARB, tick size, lot, liquidity, IHSG, RUPS, KSEI |

### 11.2 Separation

- Theory collection: `telaah_theory_chunks`.
- Harmonic collection: `telaah_harmonic_knowledge`.
- Issuer collection: `telaah_document_chunks`.
- Theory text never contains current prices, issuer facts, flow, or levels.

### 11.3 Retrieval

- domain-filtered dense search;
- lexical fallback when embeddings/Qdrant unavailable;
- max 3 chunks per request, max 2 per domain for mixed queries;
- citations `theory_...`;
- persistent BM25 planned.

### 11.4 Current implementation

- 10 curated documents across four domains;
- chunking and metadata;
- Qdrant store and payload indexes;
- routing, lexical fallback, CLI;
- cited theory answer service;
- pure-theory `/api/qa` and no-symbol `/api/analyze`;
- live theory index populated: 41 chunks, 4096 dimensions, four domains;
- mixed theory+facts deferred; pure-theory evaluation implemented.

---

## 12. Harmonic knowledge

- Specialized technical RAG collection.
- Pattern definitions, ratio rules, invalidation rules, examples.
- Pattern detection and measured levels remain in `src/lib/harmonic/*`.
- Collection is empty after migration and requires re-ingestion.
- Harmonic answers combine RAG rules with deterministic pattern/level outputs.

---

## 13. Issuer document RAG

### 13.1 Ingestion

```text
IDX announcement
  → scraper lookup
  → validate IDX attachment URL
  → download PDF
  → text extraction
  → SourceDocument
  → chunking
  → dense + sparse index
```

Rules:

- scanned/unparsed PDFs are marked, never invented;
- non-IDX attachment URLs rejected;
- text extraction only; no OCR/geometry reconstruction yet.

### 13.2 Retrieval

```text
query → route/filter → dense → BM25 → RRF → heuristic rerank → context
```

- max 5 documents, max 6,000 chars;
- stable `doc_...` citations;
- narrative questions only.

---

## 14. Local model and fine-tuning

### 14.1 Inference

- `qwen3.5:9b-q4_K_M` via native Ollama `/api/chat` for text and vision;
- `think: false`, `format: "json"` for synthesis;
- `num_ctx: 16384`;
- temperature 0.1–0.2;
- optional hosted fallback via provider abstraction.

### 14.2 Fine-tuning

Fine-tuning is for behavior:

- JSON discipline;
- citations;
- refusal;
- Indonesian financial style;
- unit/period awareness;
- technical interpretation discipline.

It is not for storing facts, prices, flow, or levels.

Dataset: 500–2,000 verified samples from eval failures/corrections; no raw session data without consent/anonymization. QLoRA first; evaluate base vs tuned on grounding, citations, refusal, latency. GPU note: RX 7600 8GB makes 8B QLoRA tight; rented training GPU or a smaller model are valid options.

---

## 15. Synthesis and verification

### 15.1 Prompt rules

- formal Indonesian;
- quarterly data is 3M, not cumulative unless stated;
- do not claim unavailable data;
- do not convert currency/unit/period;
- do not invent peer averages, historical valuation, indicator values, levels, or trading plans;
- cite evidence IDs;
- refuse buy/sell recommendations and target prices.

### 15.2 Verifier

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

Failure behavior: repair once, remove unsupported claims, add limitations, or mark the report degraded.

---

## 16. Data contracts

- `SourceDocument` / `DocumentChunk` / `RetrievedDocument` for issuer RAG.
- `TheoryDocument` / `TheoryChunk` / `TheorySearchHit` for theory RAG.
- `SessionContext` for owner/conversation state.
- `ContextEnvelope` for policy, session, facts, theory, documents, versions, budget, limitations.
- `CompanyIntelligenceReport` for the analysis output, including grounding and documents.
- `GroundingReport` for verification.

---

## 17. Cache, storage, and freshness

| Store | Contents | Key / invalidation |
|---|---|---|
| Redis session | metadata, messages, display | `session:meta\|messages\|display:{owner}:{id}`, TTL |
| Redis session index | ordered metadata entries | `session-index:{owner}`, 50-entry cap |
| Redis session report | full report blob | `session-report:{owner}:{id}`, TTL |
| Redis exact cache | full report | session + versions, 18h |
| Qdrant report cache | semantic report cache | session/context hash, 7 days |
| Qdrant document collection | issuer chunks | `documentVersion` |
| Qdrant theory collection | theory chunks | `theoryVersion` |
| Qdrant harmonic collection | harmonic rules | harmonic version |
| BM25 document snapshot | sparse issuer index | mtime/version |
| Theory lexical fallback | in-process corpus | corpus version |
| Market file cache | provider responses | endpoint TTL |
| Snapshot store | historical valuation/facts | append-only by date |

Freshness rules:

- structured facts carry `asOf` and period;
- theory/doc changes invalidate dependent caches;
- session changes invalidate session-scoped cache;
- failed synthesis is not stored;
- cross-session cache hits must be impossible.

---

## 18. Failure and degradation

| Condition | Behavior |
|---|---|
| Qdrant unavailable | semantic cache bypass; BM25/lexical fallback |
| Embedding API unavailable | dense unavailable; sparse/lexical |
| Scraper unavailable | no filings/flow/insider; Yahoo/quant still work |
| Theory collection empty | lexical fallback; safe “belum tersedia” if no match |
| Document index empty | structured answer + limitation |
| Session store unavailable | fail closed; do not borrow another session |
| Primary model fails | optional fallback model |
| Both models fail | deterministic cited fallback or degraded report |
| Redis unavailable | exact cache bypassed; in-memory fallback |
| New filing not indexed | document version unchanged; stale cache may persist |
| Scanned PDF | marked unparsed; no invented text |
| Rate limit | retry/request limits |
| Cross-session cache hit | fail closed |
| Foreign citation/price in theory answer | deterministic fallback |

---

## 19. Evaluation

### 19.1 Sets

| Set | Purpose |
|---|---|
| Analysis golden set | issuer facts, valuation, technical, flow, events, comparison, refusal, sector |
| Document golden set | recall, MRR, nDCG, citation, grounding |
| Fundamental theory set | definitions, frameworks, citations |
| Technical theory set | interpretation, invalidation, limitations |
| Technical fact set | indicator values, levels, timeframe |
| Context isolation set | cross-session leakage, cache isolation, reset |
| Theory QA route set | pure theory, issuer fallback, bank shortcut ordering, session append |
| Fine-tune set | base vs tuned |

### 19.2 Metrics

retrieval coverage, context coverage, numeric grounding, unit/currency/period consistency, citation coverage/precision, keyword checks, abstention/refusal, latency, token usage, session leakage rate (must be zero).

### 19.3 Current baseline

- 543 tests / 96 files at the document retrieval quality slice;
- clean typecheck and lint;
- 37-question analysis eval: 30–33/37 across live runs;
- document retrieval: 11/12 (BBCA margin remains a corpus gap);
- theory index populated with 41 chunks (4096 dimensions);
- pure-theory evaluation implemented; mixed evaluation planned.

Live scores are reported as ranges and failure reasons, not a single cherry-picked score.

---

## 20. Security and privacy

- Validate all external input at the boundary.
- Treat third-party API and LLM output as untrusted data.
- No secrets in code, logs, or prompts.
- Signed HttpOnly owner cookie; session IDs validated.
- No raw session records in public responses.
- Do not use session data for fine-tuning without consent/anonymization.
- Curate theory sources; do not promote unreviewed internet pages.
- Rate limits for analyze, QA, sessions, compare, chart, alerts.

---

## 21. Delivery and operations

Current deployment:

```text
GitHub → CI (typecheck, tests, lint, build, scraper tests)
      → Linux server (webos)
      → Podman pod: app, Redis, Qdrant, scraper, Cloudflare Tunnel
      → health check
```

Host tooling:

- Ollama user-space install;
- Qdrant/Redis in Podman;
- document/BM25 data on host volume;
- Tailscale access.

Operational gaps:

- Ollama not a systemd user service;
- pod does not auto-start after reboot;
- eval lock can remain after failure;
- Stockbit refresh manual;
- health does not cover session store isolation or theory collection;
- theory index is populated but there is no scheduled refresh yet.

---

## 22. Architectural boundaries

1. Image analysis uses local Qwen 3.5 vision plus the inline synthesis pipeline; report ownership is unified with the text path.
2. `/api/qa` prefers the server-session active report, with a client-report compatibility fallback; pure theory and server-owned chat are integrated incrementally.
3. `/api/compare` has its own provider-level pipeline; no document/theory RAG.
4. Ingestion coverage: IDX filings adapter exists; news/scheduled refresh incomplete.
5. Reranker: heuristic only; no cross-encoder.
6. Index topology: Qdrant dense + local BM25/lexical; not distributed.
7. Tables/OCR: text pages only.
8. Multi-user: single-owner; no tenant isolation.

---

## 23. Migration roadmap

### Phase 0 — Architecture reset
- full spec, ADRs, status matrix.

### Phase 1 — Context Engine
- server session store and API (implemented);
- QA history isolation (implemented);
- active-report ownership for the text path (implemented);
- image/legacy active-report ownership and server-issued new-chat IDs (implemented);
- server-owned chat list/text history (implemented);
- bounded rich card/image persistence (implemented);
- binary/object image storage (planned);
- analysis-cache scoping and session-write CAS (implemented).

### Phase 2 — Theory knowledge
- corpus/chunking/store/retrieval/CLI (implemented);
- pure theory analysis/QA (implemented);
- index population and pure-theory evaluation (implemented); mixed theory+facts (planned).

### Phase 3 — Retrieval and data quality
- document retrieval improvements, reranker, historical valuation snapshots, Stockbit refresh.

### Phase 4 — Fine-tuning
- dataset, QLoRA, base-vs-tuned evaluation, deployment.

### Phase 5 — Portfolio packaging
- case study, benchmark table, ablation, failure analysis, demo, model/data cards, runbook.

---

## 24. Portfolio deliverables

- architecture diagram and ADRs;
- reproducible local stack;
- eval reports and ablations;
- failure analysis (provider outage, retrieval gaps, grounding failures);
- demo script and runbook;
- model card and data card;
- honest tradeoffs: local latency, 8GB GPU, theory index, fine-tuning ROI.

---

## 25. Theory QA slice mapping

The current slice implements only the pure-theory portion of this full spec.

See `docs/superpowers/specs/2026-12-06-theory-qa-slice-design.md` for:

- `/api/qa` theory branch;
- issuer gating via the 962-company registry;
- pure-theory routing and bank shortcut ordering;
- cited answer validation;
- deterministic fallback;
- session append;
- tests and acceptance criteria.

It deliberately does not implement mixed theory+facts or a theory UI. The live theory index and 27-question pure-theory evaluation are implemented.

---

## 26. Acceptance criteria for the full architecture

The architecture is considered healthy when:

- structured facts, issuer documents, and theory remain separate;
- sessions cannot leak across owners/conversations;
- theory answers are cited and free of issuer prices;
- issuer prompts never enter the theory-only path;
- document and theory retrieval have measured baselines;
- cache invalidation follows data/theory/document versions;
- failures degrade to a cited limitation, not a fabricated answer;
- local inference and fine-tuned behavior are evaluated against the same held-out sets;
- deployment health covers model, Qdrant, Redis, session store, and indexes;
- the portfolio documents both the wins and the unresolved constraints.
