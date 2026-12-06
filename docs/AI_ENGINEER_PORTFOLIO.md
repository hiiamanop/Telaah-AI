# AI Engineer Portfolio: As-Is Audit and To-Be Design

Audit date: 2026-12-05
Scope of as-is evidence: this repository (`Telaah-AI`) and its docs, code, tests, and history.
Purpose: design a credible career portfolio for an AI engineer, not an investment portfolio.

> Assumption: Telaah-AI is your main project and you can describe your own contributions honestly. If it is a team project, frame it as a team project and separate your scope from the team's scope.

---

## 1. What a credible AI engineer portfolio actually is

A portfolio is not a list of tools. It is **evidence that you can make technical decisions and measure their outcomes**.

A strong portfolio proves three things:

| Proof | Question it answers | Artifact |
|---|---|---|
| Proof of work | Can you build and ship it? | Code, tests, CI, demo, deployment |
| Proof of thinking | Can you explain why? | Case study, ADRs, architecture diagrams, trade-offs |
| Proof of impact | Do you know whether it works? | Evaluation reports, metrics, failure analysis, iteration log |

### 1.1 What evaluators actually look for

- Can you frame a problem and choose the right architecture?
- Do you understand data quality, retrieval, context, and failure modes?
- Can you evaluate an LLM system beyond "it looks good"?
- Can you reason about cost, latency, reliability, and safety?
- Can you communicate trade-offs to both engineers and non-engineers?
- Do you know what you would do next?

### 1.2 Proof hierarchy

Most portfolios stop at level 1 or 2. Strong portfolios reach level 4 or 5.

1. Code exists.
2. Tests pass.
3. Evaluations show quality.
4. Metrics show cost, latency, and reliability.
5. Narrative explains decisions and failures.
6. Impact shows real usage or a measurable change.

### 1.3 Portfolio anti-patterns

- Tutorial clone: "chat with PDF" with no evaluation or domain depth.
- Technology dump: LangChain, vector DB, and model names without decisions.
- Claims without measurement: "highly accurate" with no golden set.
- Screenshots only: no code, no reproducibility.
- Over-engineered demo: many features, no tests, no failure handling.
- Leaked secrets or ToS-violating scraping in a public demo.
- No failure analysis: every project looks perfect, which is not credible.
- No license, no setup instructions, no architecture diagram.
- One project only, repeated in different wrappers.

---

## 2. As-Is: audit of the current repository

### 2.1 Evidence inventory

**Product and domain**

- IDX equity research terminal with chat, report canvas, watchlist, screener, chart, news, portfolio, harmonic scanner, insider feed, commodity lens, and Telegram companion.
- 962 IDX symbols in the universe.
- Public data sources: Yahoo Finance, IDX public endpoints, Google News RSS, ESDM HBA.
- Optional Stockbit/IPOT paths for broker summary and session checks.

**AI engineering surface**

- LLM classifier for symbol, intent, and atomic claims.
- LLM synthesizer for institutional-style report generation with JSON contracts.
- Contextual Q&A over the active report.
- Vision extraction for screenshots and chart images, with optional web fetch.
- OpenRouter model routing with a fallback model and malformed-JSON repair.
- Prompt-injection detection and input sanitization.
- Qdrant semantic cache for full reports.
- Qdrant knowledge base for harmonic education documents.
- Redis plus in-memory exact cache with in-flight deduplication.

**Data engineering surface**

- FastAPI scraper wrapping IDX endpoints with Scrapling and stealth browser fallback.
- PDF parsing for insider/ownership filings.
- Foreign flow, profile, announcements, suspensions, calendar, and insider feed.
- Yahoo daily OHLCV, quarterly financials, FX, valuation, peers, corporate actions.
- Local quant modules: technical indicators, financial health, FlowLens, insider clusters, integrity, trading plan, harmonic patterns, BSJP backtests and paper trading, dividends.

**Engineering quality**

- Next.js 14 App Router, React 18, TypeScript, Tailwind, Recharts.
- 179 TypeScript files.
- 51 test files, 205 tests passing at audit time.
- Redis/SSE chart stream, rate limits, `/api/health`.
- Podman deployment, Cloudflare Tunnel/Access notes, Telegram webhook and cron brief.
- Extensive docs: PRD, design, API map, specs, implementation plans, deployment and operations notes.

### 2.2 Strengths that are already portfolio-worthy

1. **Real domain complexity.** This is not a toy chatbot. Financial statements, currency, cumulative periods, provider lag, scanned PDFs, and market sessions are genuinely hard.
2. **Structured evidence retrieval.** Capability-gated provider fetches, parallel collection, local quant computation, and explicit data limitations are stronger than most demo RAG systems.
3. **Honest failure modes.** The system marks unavailable data instead of fabricating it. This is a mature product value.
4. **Layered caching with freshness rules.** Exact cache, semantic cache, scraper TTL, manual fundamental overrides, and cache bypass rules show operational thinking.
5. **Safety awareness.** Prompt-injection guard, untrusted-input handling, server-side keys, and rate limits.
6. **Breadth of shipping.** Frontend, backend, scraper, data pipelines, Telegram, deployment, and tests all exist.
7. **Documentation habit.** Specs, plans, deployment notes, and a TODO with priorities show process maturity.

### 2.3 Gaps as a portfolio

| Gap | Why it matters | Current state |
|---|---|---|
| Evaluation harness exists, but scope is uneven | Without metrics, AI quality claims are opinions | Golden sets and runners for analysis, documents, theory, and context isolation; 566 tests |
| Published metrics exist, but not a single dashboard | Evaluators cannot compare before/after | Committed reports: document 11/12, theory 27/27, mixed 12/12, context 13/13 + 5/5, analysis 30–33/37 |
| Document RAG plane exists, with a corpus gap | The project does structured retrieval, not document retrieval | 5,871 chunks, hybrid dense+BM25, 11/12 retrieval; full BBCA MD&A still missing |
| Grounding verification is partial | The LLM can state numbers not present in context | Numeric/citation/abstention checks in evals; deterministic unit/period verifier pending |
| Hybrid retrieval exists, cross-encoder rerank pending | Dense-only semantic cache is not a full retrieval system | RRF dense+BM25, candidate pool 50, high-signal term-weighted heuristic rerank |
| Prompt/model version not in cache key | Behavior can go stale silently | Cache keys include symbol, mode, data source, and data version only |
| Thin context contract | Retrieved data may never reach the LLM | Valuation, peers, corporate actions, ownership, and full quarterly series are omitted from the synthesis summary |
| Claim-evidence mapping is heuristic | Claim intelligence looks stronger than it is | Evidence IDs are assigned by module type after synthesis |
| No conversation memory on the main path | Multi-turn research is limited | Client-side history and Telegram `lastSymbol` only |
| No ADRs | Technical reasoning is not visible | Decisions live in code and scattered docs |
| No public case study or demo | The strongest asset is invisible to evaluators | README is product documentation, not a portfolio narrative |
| No portfolio site or writing | No discoverable personal brand | Repo only |
| Sensitive operational details | Public exposure risk | Deployment/tunnel/session notes should be sanitized before publishing |
| No reusable open-source component | Hard to show engineering leverage | Everything is application-specific |
| No failure postmortem | Perfect-looking projects are less credible | No incident or failure write-up |

### 2.4 Maturity assessment

Scale: 0 = absent, 4 = strong and measured.

| Dimension | Level | Evidence | Target |
|---|---|---|---|
| Structured data retrieval | 3 | Provider abstraction, capability gating, local quant, provenance | 4 |
| Document ingestion and retrieval | 0–1 | Insider PDF parsing only; no filing/news document RAG | 3 |
| Chunking and indexing | 0–1 | No document chunking; Qdrant stores whole reports and static docs | 3 |
| Context engineering | 1 | Hand-built compact summary; key retrieved fields omitted | 3 |
| Generation quality control | 2 | JSON repair, fallback model, anti-slop prompt, injection guard | 3 |
| Grounding verification | 1 | Limitations are honest, but answers are not verified against evidence | 3 |
| Evaluation | 0 | No golden set, no retrieval or generation metrics | 3 |
| Observability | 2 | Health endpoint, rate limits, some logs; no LLM traces or cost dashboard | 3 |
| Security and privacy | 2 | Server-side keys, injection guard, rate limits; public demo sanitization still needed | 3 |
| Product and communication | 1 | Strong internal docs; no portfolio narrative, blog, or demo | 3 |

### 2.5 Verdict

The raw material is strong. The portfolio packaging and AI measurement layers are weak.

- Current portfolio signal: **"capable full-stack builder who integrates LLMs into a real product."**
- Target portfolio signal: **"AI engineer who designs evidence-grounded LLM systems, evaluates them, and iterates on measured failures."**

The gap is not more features. The gap is **evidence of AI engineering rigor**.

---

## 3. To-Be: target portfolio design

### 3.1 Positioning

Use one sentence that is specific and defensible. Example:

> AI engineer building evidence-grounded LLM systems for high-stakes domains: structured retrieval, grounded synthesis, evaluation-driven iteration, and honest failure modes.

Avoid generic positioning such as "AI enthusiast" or "full-stack developer interested in AI."

### 3.2 Portfolio map

```text
GitHub profile README
  ├─ One-paragraph positioning
  ├─ Three pinned projects
  └─ Links: case studies, writing, contact

Personal site (optional but recommended)
  ├─ /work/telaah-ai          flagship case study
  ├─ /work/<second-project>   complementary proof
  ├─ /writing                 three to five posts
  └─ /about                   background and contact

Each project
  ├─ README.md                what, why, quickstart, demo, eval, limitations
  ├─ docs/architecture.md     diagram and key decisions
  ├─ docs/evals/              golden set, rubric, raw results
  ├─ docs/adr/                5–8 architecture decision records
  ├─ docs/postmortems/        at least one failure and the fix
  └─ demo                     video, screenshots, or live sandbox
```

### 3.3 Flagship case study: Telaah-AI

This is the strongest asset. Reframe it from "product documentation" to "engineering case study."

Required sections:

1. **One-line summary** — what it is and who it is for.
2. **Problem and constraints** — IDX research is fragmented, provider data lags, filings are PDFs, and wrong numbers are costly.
3. **Non-goals** — not investment advice, not a licensed real-time feed, no fabricated values.
4. **Architecture** — diagram of app, scraper, Yahoo, Qdrant, Redis, Telegram, cron.
5. **Data and evidence plane** — capability-gated retrieval, local quant, provenance, limitations.
6. **Retrieval design** — what is structured (prices, financials, flow) versus what is unstructured (filings, news, harmonic knowledge), and why vectors are not used for everything.
7. **Generation design** — classifier, synthesizer, JSON contracts, fallback model, anti-slop rules, injection guard.
8. **Caching and freshness** — exact cache, semantic cache, TTLs, invalidation, manual overrides.
9. **Evaluation** — golden set, retrieval metrics, faithfulness, numeric accuracy, latency, cost.
10. **Failure modes** — provider lag, scanned PDFs, stale cache, hallucination risk, rate limits, and mitigations.
11. **Impact** — coverage, cache hit rate, latency, cost, and what changed after measurement.
12. **What I would do next** — document RAG, hybrid retrieval, verification, evaluation expansion.

Each section must link to code, tests, eval data, or a diagram. No unsupported claims.

### 3.4 Second flagship: choose one complementary project

**Option A — `idx-filing-rag` (recommended)**

- Open-source document RAG over IDX filings and announcements.
- Layout-aware parsing, table extraction, metadata (symbol, period, page, source), structure-aware chunking.
- Hybrid retrieval: dense plus BM25, metadata filters, reranking.
- Citations and numeric verification.
- Published evaluation: recall@5, faithfulness, numeric accuracy, latency.
- Why: directly fills the biggest gap in Telaah-AI and demonstrates the full RAG pipeline.

**Option B — `rag-eval-kit`**

- Small, reusable evaluation harness with an Indonesian financial QA golden set.
- Retrieval and generation metrics, rubric, judge calibration, regression runner.
- Why: shows rigor and leverage; smaller scope than Option A.

**Option C — `agentic-research`**

- Multi-step research agent with routing, tool budget, verification, and abstention.
- Why: shows orchestration, but higher complexity and risk of demo sprawl.

Recommendation: build Option A and reuse the eval harness from Telaah-AI. If time is tight, build Option B first because it is reusable and fast to publish.

### 3.5 Evidence artifacts to publish

- Architecture diagram.
- Evaluation deck: `docs/Telaah-Evaluation-Deck.pptx` (15 slides, with speaker notes).
- Golden dataset and rubric.
- Raw evaluation results, including failures.
- Before/after table for one improvement.
- Latency and cost per query.
- Cache hit rate and freshness behavior.
- One postmortem: what broke, how you found it, how you fixed it.
- Five to eight ADRs: model choice, vector DB, hybrid retrieval, caching, prompt contracts, fallback, security.
- Demo video of 3–5 minutes.
- Reproducible quickstart using public or synthetic data.

### 3.6 Metrics to publish

| Category | Metric |
|---|---|
| Retrieval | Recall@5, MRR, filter correctness, freshness |
| Generation | Faithfulness, numeric accuracy, citation coverage, abstention correctness, answer relevance |
| System | p50/p95 latency, cost per query, cache hit rate, failure rate |
| Data | Parse rate, coverage per symbol/period, provider lag |
| Product | Time to first useful answer, report completion rate, manual override count |

Publish the methodology and the raw results. A small honest evaluation is more credible than a large unverifiable claim.

### 3.7 Repository standards

- README answers: what, why, architecture, quickstart, demo, evaluation, limitations, license.
- CI runs typecheck, tests, lint, and build.
- `.env.example` with no secrets.
- Security notes: untrusted input, prompt injection, key handling, data retention.
- Sanitized deployment details; no session tokens, tunnel credentials, or personal data.
- License and contribution guide.
- `docs/evals/`, `docs/adr/`, `docs/postmortems/`.
- At least one small open-source reusable module extracted from the app.

### 3.8 Writing plan

1. **"Why I do not embed financial facts in a vector database"** — structured versus unstructured retrieval.
2. **"How I evaluated an LLM research assistant with a 40-question golden set"** — methodology, rubric, results, failures.
3. **"Designing honest failure modes in a financial LLM product"** — abstention, provenance, limitations, stale data.
4. **"Semantic cache is not RAG"** — invalidation, versioning, and the difference between caching and retrieval.
5. **"From unit tests to evaluations"** — how testing changes when the output is probabilistic.

### 3.9 Demo plan

- 3–5 minute video: problem, live demo, architecture, evaluation, failure, next step.
- Live sandbox with seeded data and no paid API dependency.
- Short GIFs for the README.
- A "reproduce in five minutes" path.

### 3.10 Professional and security boundaries

- Do not publish session-based scraping or ToS-violating integrations.
- Do not publish secrets, tokens, tunnel credentials, personal data, or customer data.
- Use public or synthetic data for the public demo.
- Keep the educational disclaimer visible.
- If Telaah-AI is a team project, state your exact contribution.
- Never claim proprietary or licensed data you do not have.

---

## 4. Gap closure plan

### 4.1 Priority matrix

| Action | Impact | Effort | Priority |
|---|---|---|---|
| Build a 30–50 question evaluation harness | High | Medium | P0 |
| Fix the context contract so retrieved data reaches the LLM | High | Low | P0 |
| Sanitize the repo and write the case study | High | Medium | P0 |
| Record a demo video | High | Low | P0 |
| Add numeric and citation verification | High | Medium | P1 |
| Build the document RAG second project | High | High | P1 |
| Write three blog posts | Medium | Medium | P1 |
| Add ADRs and one postmortem | Medium | Low | P1 |
| Add an observability dashboard | Medium | Medium | P2 |
| Extract a reusable open-source module | Medium | Medium | P2 |
| Add a portfolio site | Medium | Medium | P2 |

### 4.2 Eight-week plan

| Week | Deliverable |
|---|---|
| 1 | Audit, positioning, sanitize the repo, create the portfolio repo and landing page |
| 2 | Build the golden set and evaluation harness; publish baseline results |
| 3 | Fix the top three grounding gaps; re-run evaluations; record before/after |
| 4 | Write the Telaah-AI case study v1; create the architecture diagram; record the demo |
| 5–6 | Build the second project; publish with its own evaluation |
| 7 | Write two posts; add ADRs and a postmortem; polish READMEs |
| 8 | Publish, collect feedback, apply to roles or communities, and iterate |

---

## 5. Templates

### 5.1 Case study template

```markdown
# <Project name>

## One-line summary
What it is, for whom, and why it matters.

## Problem
The concrete pain, constraints, and why existing tools fail.

## Non-goals
What the project intentionally does not do.

## Architecture
Diagram plus a short explanation of each component.

## Data and retrieval
Sources, contracts, metadata, parsing, chunking, indexing, and filters.

## Generation
Models, prompts, output contracts, fallback, safety.

## Evaluation
Golden set, metrics, methodology, results, and failures.

## Trade-offs
Cost, latency, quality, complexity, and rejected alternatives.

## Failure modes
What breaks, how it is detected, and how it is mitigated.

## Impact
Measured outcomes, not adjectives.

## What I would do next
The next three improvements and why.
```

### 5.2 README template

```markdown
# <Project>

One paragraph: problem, solution, and evidence.

## Demo
Video or GIF plus a live link.

## Architecture
One diagram and three bullets.

## Quickstart
Three commands or fewer.

## Evaluation
Key metrics and a link to the full report.

## Limitations
Honest boundaries.

## Security
Input handling, secrets, data retention.

## License
```

### 5.3 Evaluation report template

```markdown
# Evaluation Report

## Scope
What was evaluated and what was excluded.

## Dataset
Size, sources, categories, and how the golden answers were verified.

## Metrics
Definitions and thresholds.

## Results
Table with baseline and current results.

## Failure analysis
Top failure categories with examples.

## Limitations
Judge bias, sample size, domain drift.

## Next actions
Ranked by impact.
```

### 5.4 Blog post outline

```markdown
# Title

## The problem I hit
A concrete failure, not a generic introduction.

## Why the obvious approach failed
The naive pipeline and its assumptions.

## What I changed
Architecture and decisions.

## How I measured it
Dataset, metrics, and results.

## What I learned
Trade-offs and the next question.
```

### 5.5 Interview answer bank

Prepare concise answers for:

- Why did you choose structured retrieval over vector search here?
- How do you know the system is correct?
- What is your evaluation set and how did you build it?
- What happens when the provider is stale or the LLM hallucinates?
- What is the cost and latency per query?
- What was your biggest failure and how did you debug it?
- What would you change if you had one more month?
- How do you keep prompts, models, and indexes versioned?

---

## 6. Study map

| Topic | Why | Exercise |
|---|---|---|
| RAG offline and online planes | Separates ingestion from serving | Draw your own pipeline and label each stage |
| Hybrid retrieval and RRF | Dense-only fails on exact terms and numbers | Add BM25 to one retrieval path and compare recall |
| Reranking | Candidate generation is not final ranking | Add a reranker and measure nDCG |
| Chunking and metadata | Retrieval quality starts at ingestion | Chunk one filing by section and table |
| Context engineering | More context is not better | Measure answer quality with 3 context budgets |
| Grounding and citations | Trust requires traceability | Add numeric checks and citation coverage |
| Evaluation | Without measurement there is no engineering | Build a 30-question golden set |
| Observability | You cannot fix what you cannot see | Log retrieval traces, tokens, latency, and cost |
| Security | LLM systems have new attack surfaces | Test prompt injection and data leakage |
| Product trust | Honest limitations beat false confidence | Write a failure-mode section for one feature |

---

## 7. Definition of done

- [ ] One-sentence positioning is specific and defensible.
- [ ] Two flagship projects, each with a case study.
- [ ] One project has a public evaluation with raw results.
- [ ] One project has a 3–5 minute demo.
- [ ] At least five ADRs explain key decisions.
- [ ] At least one postmortem documents a real failure.
- [ ] Three published posts.
- [ ] Every README has quickstart, architecture, evaluation, limitations, and license.
- [ ] No secrets, personal data, or ToS-violating integrations in public artifacts.
- [ ] The portfolio answers the eight interview questions in section 5.5.
- [ ] A stranger can reproduce the demo in five minutes.

---

## 8. Final note

The strongest portfolio story is not "I built many AI features." It is:

> I found a grounding gap in my own system, built an evaluation harness, measured the failure, fixed the retrieval and context contract, re-measured, and documented what still does not work.

That story is credible, teachable, and rare. Telaah-AI already has the raw material. What it needs is measurement, narrative, and a second project that proves the full RAG pipeline.
