# Theory QA Slice Design Spec

**Date:** 2026-12-06
**Status:** Slice spec under the full architecture spec
**Parent full spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`
**Runtime reference:** `docs/ARCHITECTURE.md`
**Implementation plan:** `docs/superpowers/plans/2026-12-06-theory-qa-integration.md`

---

## 1. Purpose

Add a theory-only answer path to `/api/qa` so a user with an active issuer report can ask a conceptual question such as “Apa itu RSI?” and receive a cited theory answer instead of a report-specific synthesis.

This spec covers the complete Theory QA slice and its relationship to the full Telaah-AI architecture:

- local model inference;
- theory RAG as the static-knowledge plane;
- structured facts as a separate plane;
- issuer documents as a separate plane;
- server-owned session/context isolation;
- citation and numeric verification;
- refusal and safety guardrails;
- cache/versioning boundaries;
- evaluation and operational failure modes.

The slice is deliberately narrow: only **pure theory** questions are answered by theory RAG. Mixed theory+issuer questions and report-specific questions continue through the existing report path.

---

## 2. Goals

1. A pure theory question with an active report is answered from the theory corpus, not from the report model prompt.
2. Every theory answer includes citations to retrieved theory chunks.
3. Issuer-specific questions never enter the theory-only path.
4. Session history records the theory exchange exactly once.
5. The bank-sector shortcut does not hijack conceptual banking questions.
6. Image requests and confirmed-symbol report analysis keep their existing behavior.
7. The theory path fails closed: model failure or unsafe output returns a deterministic cited summary, never an uncited answer.
8. The behavior is covered by offline tests and documented against the architecture.

## 3. Non-goals

- Mixing theory and current issuer facts in one synthesized answer.
- Answering “RSI BBCA 72, apa artinya?” from both theory and the active report.
- A new theory UI, evidence drawer, or source modal.
- Theory golden-set evaluation and live scoring.
- Populating the theory Qdrant index.
- Fine-tuning the local model for theory style.
- Using theory to provide prices, trading levels, or buy/sell recommendations.

These remain follow-up slices.

---

## 4. Architecture alignment

The parent architecture separates three knowledge planes. Theory QA must preserve that separation.

| Plane | Role in Theory QA | Source |
|---|---|---|
| Structured facts | Not used for pure theory answers | Yahoo, IDX, Stockbit, quant modules |
| Issuer documents | Not used for pure theory answers | `telaah_document_chunks` |
| Theory knowledge | Only evidence for the pure theory answer | `telaah_theory_chunks` + lexical fallback |
| Session memory | Owner/conversation history and active symbol | Redis session store |
| Local model | Synthesizes from theory sources only | Ollama `qwen3:8b` |
| Verifier | Rejects foreign citations, issuer mentions, and `Rp` price patterns | `validateGeneratedAnswer` |
| Evaluation | Offline unit/route tests; theory golden set deferred | Vitest |

Core invariant:

> **Theory answers are conceptual and cited. Current facts remain in the structured plane. Sessions remain owner/conversation scoped.**

---

## 5. Request lifecycle for `/api/qa` theory

```text
POST /api/qa
  1. rate limit
  2. sanitize question
  3. validate report envelope (active report still required by this endpoint)
  4. prompt-injection guard
  5. load owner/session
  6. symbol change reset, or set active symbol
  7. seed client history only when the server session is empty
  8. if no images:
       theory route check
       if pure theory:
         retrieve theory
         synthesize/fallback
         validate citations/prices/issuers
         append user + assistant to session
         set owner cookie
         return answer + citations + sessionId
  9. bank shortlist shortcut (for non-theory sector requests)
 10. image/vision path, if images
 11. existing report-grounded QA path
 12. append exchange once
 13. set owner cookie
```

The theory branch must run after session load so the exchange is recorded in the correct owner/conversation. It must run before the bank shortlist shortcut so “Apa itu rasio perbankan?” is treated as theory.

### 5.1 Guards

Run before any theory retrieval or model call:

- sanitize prompt (length, Unicode, control characters);
- reject prompt injection;
- reject direct buy/sell advice, target prices, and profit guarantees;
- validate `sessionId`;
- require the active report envelope for `/api/qa`;
- skip theory when images are attached.

### 5.2 Session behavior

- Owner identity: signed HttpOnly cookie.
- Conversation identity: validated `sessionId` within the owner.
- On active-symbol change: reset issuer-specific messages/summary/claims.
- Seed client history only when the server session is empty.
- Theory branch appends exactly one user message and one assistant message.
- Do not write session memory into global Qdrant collections.
- Do not expose another owner’s session.
- Session store failure must fail closed; do not silently use another session.

### 5.3 Theory routing

`answerTheoryQuestion` is called only for image-free questions. It must reject:

- issuer tickers, case-insensitive, from the IDX symbol registry;
- normalized company names from the IDX company registry;
- fact requests such as price/current value questions;
- report-relative questions (`peer`, `kuartal`, `terakhir`, `yoy`, `q1–q4`, “kenapa margin turun”, “bagaimana margin kuartal terakhir”);
- generic non-theory questions with no theory domain signal;
- prompt-injection and advice requests (handled earlier in `/api/qa`).

Ticker collision rule: lowercase four-letter common words that also exist as IDX symbols (`laba`, `data`, `buka`, `mega`, `bank`, and similar) are not issuer references. Uppercase tokens and unambiguous lowercase tickers remain issuer references. Definitional questions such as “Apa itu laba bersih?” and “Apa itu harga wajar?” stay theory.

It may accept:

- conceptual questions (`apa itu`, `pengertian`, `definisi`, `jelaskan`, `cara`, `bagaimana`, `kenapa`, `mengapa`, `aturan`, `framework`);
- market acronyms such as IHSG, RUPS, KSEI;
- theory acronyms such as RSI, MACD, CASA, VWAP, ATR, PER, PBV;
- conceptual fundamental/technical/risk/market questions.

Mixed questions that mention an issuer are deliberately out of scope and continue through the report path.

### 5.4 Bank shortcut ordering

The existing `detectSectorRequest` shortcut returns a deterministic bank shortlist. It must not run before theory for conceptual bank questions.

- “Apa itu rasio perbankan?” → theory.
- “Rekomendasi emiten bank” → bank shortlist.
- “Apa itu CAR bank?” → theory.
- “Bank apa yang bagus?” → bank shortlist.

---

## 6. Theory retrieval

### 6.1 Source plane

Only theory chunks from `telaah_theory_chunks` or the in-process lexical fallback over the curated corpus may be used.

Never retrieve:

- `telaah_document_chunks`;
- issuer filings/news;
- current price/flow/insider data;
- report cache entries.

### 6.2 Retrieval order

1. infer theory domains;
2. dense search per domain (when Qdrant/embeddings are available);
3. lexical fallback over the curated corpus when dense retrieval is unavailable or empty;
4. deduplicate by chunk ID;
5. enforce domain scope;
6. cap results at 3 chunks per request and 2 per domain for mixed-domain questions;
7. sort by score.

### 6.3 Domain rules

| Domain | Examples |
|---|---|
| `fundamental` | PER, PBV, valuation, cash flow, ratios, banks |
| `technical` | RSI, MACD, trend, support/resistance, VWAP |
| `risk` | stop loss, position sizing, invalidation, drawdown, backtesting |
| `market` | ARA/ARB, tick size, lot, liquidity, IHSG, RUPS, KSEI |

A single-domain query must not return chunks from another domain. Lexical fallback must apply the same filter.

### 6.4 Citation contract

Each chunk has:

```ts
interface TheoryChunk {
  id: string;
  evidenceId: string; // theory_...
  documentId: string;
  domain: "fundamental" | "technical" | "risk" | "market";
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
```

Only retrieved `evidenceId` values may appear as citations.

---

## 7. Answer synthesis and validation

### 7.1 Local model

Use the existing local model dispatcher. The theory prompt must:

- use formal Indonesian;
- answer only from provided theory sources;
- cite every major claim as `[theory_...]`;
- not mention current prices, tickers, flow, or trading levels;
- not recommend buying/selling or provide target prices;
- state limitations when sources are insufficient.

### 7.2 Deterministic fallback

If the model throws, returns empty text, returns foreign citations, mentions an issuer, or contains an `Rp` price pattern:

- return a deterministic summary of the top two retrieved chunks;
- include their `theory_...` citations and human-readable titles/sources;
- mark `usedFallback: true`;
- do not expose the unsafe generated text.

### 7.3 Empty retrieval

If no theory chunks are retrieved:

- return a fixed message that theory is not available;
- do not call the model;
- do not ask for a ticker for a conceptual question;
- return no citations.

### 7.4 Citation validation

- Extract all bracket citations from the generated answer.
- Require every citation token to be present in the retrieved citation set, including hyphenated/foreign `theory_...` tokens and `doc_...` tokens.
- Append missing retrieved citations with title and source.
- Reject issuer mentions and price patterns.
- Fallback on validation failure.
- `usedFallback` means model failure or unsafe output, not merely “citations were appended.”

### 7.5 Response contract

```ts
interface TheoryQaResponse {
  success: true;
  answer: string;
  citations: string[];
  sessionId: string;
  theory?: {
    usedFallback: boolean;
    hitCount: number;
  };
}
```

The current slice may omit `theory` metadata; it must include `answer`, `citations`, and `sessionId`.

---

## 8. Context and session engineering

### 8.1 Isolation

- Theory QA uses the owner/session pair used by `/api/qa`.
- It must not read client history as authority when the server session already has messages.
- It must append exactly once.
- A different owner or conversation must not see the exchange.
- Theory chunks and citations are global knowledge, not session memory.

### 8.2 Context budget

Theory QA sends only:

- system policy;
- the current question;
- up to 3 retrieved theory chunks;
- citation instructions.

It does not send:

- the full active report;
- issuer documents;
- price/flow data;
- other session histories.

This keeps the theory path focused and prevents accidental fact mixing.

### 8.3 Cache

This slice does not add a theory answer cache. The theory corpus version and retrieval version remain future cache keys. Session-scoped answer caching must never be global by default.

---

## 9. Failure and degradation

| Condition | Behavior |
|---|---|
| Theory route false | Continue existing report path |
| Images attached | Skip theory; use existing vision/report path |
| Theory index empty | Lexical fallback; if still empty, fixed “belum tersedia” message |
| Embedding provider down | Lexical fallback |
| Qdrant down | Lexical fallback |
| Local model down | Deterministic cited fallback |
| Model returns foreign citation | Deterministic fallback |
| Model includes issuer/price | Deterministic fallback |
| Session store down | Fail closed; do not use another session |
| Bank concept | Theory before bank shortlist |
| Issuer-specific question | Existing report path |
| Client-supplied history on existing session | Ignored as authority |

---

## 10. Security and privacy

- Treat question, report, history, and model output as untrusted.
- Do not put theory text into SQL, shell commands, file paths, or raw HTML.
- Do not expose secrets or raw session records.
- Validate session IDs and owner cookies.
- Do not use cross-session cache hits.
- Do not train on raw sessions without consent and anonymization.
- Theory corpus sources must be curated; unreviewed internet pages must not be silently promoted.

---

## 11. Evaluation and acceptance

### 11.1 Unit tests

- issuer ticker, lowercase ticker, and company-name prompts are not theory;
- theory acronyms are theory;
- market acronyms are theory;
- generic questions are not theory;
- explicit domain filters exclude foreign chunks;
- model fallback is cited and safe;
- foreign citations/prices force fallback;
- empty retrieval is safe.

### 11.2 Route tests

- theory question returns `answer`, `citations`, `sessionId`;
- normal model is not called;
- bank concept is not the bank shortlist;
- issuer question uses the report path;
- session records exactly one user and one assistant message;
- existing QA behavior remains green.

### 11.3 Acceptance criteria

- `npm test` green;
- `tsc --noEmit` clean;
- lint has no new errors;
- build succeeds;
- no issuer/price leakage in theory answers in tests;
- session isolation tests remain green.

---

## 12. Observability

The theory path should be observable without logging raw prompts or secrets:

- route reason (`theory_conceptual`, `issuer_fact`, `not_conceptual`, `no_theory_domain`);
- domain(s);
- retrieval mode (dense or lexical fallback);
- hit count;
- fallback reason;
- citation count;
- latency;
- request ID;
- session ID only in server logs, not public responses.

A future metrics slice should track theory answer rate, fallback rate, and unsafe-output rejection.

---

## 13. Deferred scope

- mixed theory + active issuer facts;
- confirmed-symbol theory synthesis in `/api/qa` beyond pure theory;
- theory UI and evidence drawer;
- theory golden-set evaluation;
- theory Qdrant population;
- persistent theory BM25;
- theory answer caching;
- fine-tuning;
- multi-user authentication/tenant isolation.

---

## 14. Implementation mapping

| Architecture area | Implementation |
|---|---|
| Theory retrieval | `src/lib/theory/retrieval.ts` |
| Theory answer + validation | `src/lib/theory/answer.ts` |
| QA integration | `src/app/api/qa/route.ts` |
| Session isolation | `src/lib/session/*` |
| Analysis theory path | `src/lib/agent/analysis-service.ts` |
| Local model | `src/lib/agent/openrouter.ts` |
| Theory store | `src/lib/theory/store.ts` |
| Corpus | `src/lib/theory/corpus.ts` |
| Tests | `src/lib/theory/__tests__`, `src/app/api/__tests__` |

---

## 15. Verification plan

```bash
npx vitest run src/lib/theory/__tests__
npx vitest run src/app/api/__tests__/qa-theory.test.ts
npx vitest run src/app/api/__tests__/qa-session.test.ts
npx tsc --noEmit
npm run lint
npm test
npm run build
```

The slice is complete only when all commands pass on the branch being integrated.
