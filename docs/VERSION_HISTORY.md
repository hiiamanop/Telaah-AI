# Telaah-AI Version History and Evaluation

Status: version history for v1, v2, and the v3 AI engineering program.

This document records:

1. what Telaah-AI looked like before the RAG update;
2. what changed in the evidence-grounded RAG version;
3. what the current v3 program is;
4. how v1 and v2 were evaluated;
5. how each evaluation finding becomes a v3 work item.

Version labels are internal. They describe architecture milestones, not semantic-version releases.

---

## 1. Version definitions

| Version | Meaning | Reference |
|---|---|---|
| **v1** | Baseline before the RAG/grounding/eval work | `main` at `79c8edb` |
| **v2** | Evidence-grounded RAG version | PR #7 (`e933bc3`, `47b7fe8`), merge `c141808`; PR #8 (`78b1021`), merge `51d964b` |
| **v3** | AI engineering program and roadmap | branch `docs/ai-engineering-roadmap`, commit `902a572` |

v3 is not a runtime release yet. It is the program that turns Telaah-AI into a learning and portfolio case study across six AI engineering skills.

Fine-tuning is deliberately deferred in v3. The system uses API models for now.

---

## 2. Timeline

```text
v1   79c8edb
     Structured evidence terminal
     Qdrant semantic report cache
     No document RAG
     No grounding verification
     No AI evaluation harness
     No CD

v2   c141808  (PR #7)
     Document RAG, typed synthesis context, grounding, evals,
     ragVersion cache invalidation, evidence drawer documents

     51d964b  (PR #8)
     End-to-end architecture guide

v3   docs/ai-engineering-roadmap
     Six-skill AI engineering roadmap
     Fine-tuning deferred
     API-model-first execution plan
     Evaluation-driven workstreams
```

Delivery note: the CD workflow exists on `feat/cd-self-hosted` but is not merged or executed in v2.

---

## 3. v1 — Structured Evidence Terminal

### 3.1 What v1 was

v1 was already a working IDX research terminal:

- Next.js 14 App Router UI.
- Yahoo Finance plus IDX scraper data.
- Local quantitative modules:
  - financial health;
  - FlowLens;
  - technical indicators;
  - insider clusters;
  - commodity lens;
  - integrity score;
  - trading plan.
- LLM classifier and synthesizer.
- Qdrant semantic cache for whole reports.
- Harmonic knowledge base.
- IDX foreign flow, insider PDFs, suspensions, calendar.
- Screener, chart, watchlist, portfolio, harmonic scanner, BSJP research, Telegram.
- 51 test files, 205 tests passing.
- CI: typecheck, tests, lint, build.

### 3.2 v1 architecture

```text
UI / Telegram
  → /api/analyze
     → exact cache
     → semantic report cache
     → classifier
     → coordinator (structured evidence)
     → synthesizer
     → report
```

There was no document retrieval plane. Qdrant was used for:

- semantic report cache;
- harmonic knowledge only.

### 3.3 v1 evaluation

Evaluation rubric: 0 absent, 1 ad hoc, 2 defined, 3 measured, 4 production-proven.

| Dimension | Score | Evidence |
|---|---|---|
| Structured retrieval | 3 | Provider abstraction, capability gating, local quant, provenance |
| Document retrieval | 0 | No filing/news retrieval or chunk index |
| Context contract | 1 | Hand-built summary omitted valuation, peers, actions, ownership, full period series |
| Grounding and citations | 1 | No numeric or citation verification |
| Evaluation harness | 0 | No golden set or AI quality metrics |
| Cache and freshness | 2 | Exact and semantic cache, manual overrides, but no document awareness |
| Observability | 2 | Health endpoint and logs, no cost/latency trace |
| CI/CD | 2 | CI existed; no Python tests, eval guard, or CD |
| Agent orchestration | 1 | Coordinator and classifier, no planner/verifier loop |
| Guardrails | 1 | Prompt-injection guard, no grounding or SQL guardrails |
| Fine-tuning | 0 | None |
| Portfolio evidence | 1 | Strong product docs, no AI engineering case study |

### 3.4 v1 findings

| ID | Finding | Evidence | Impact |
|---|---|---|---|
| V1-F1 | The model was asked to use data it never received | Prompt referenced `valuation.current_pe`, `financials.latest`, `periods`, but the context summary omitted them | Answers could be weaker or ungrounded |
| V1-F2 | No document RAG | Filings/news were fetched as metadata, not chunked or retrieved | Narrative questions had no filing evidence |
| V1-F3 | No grounding verification | No numeric or citation checks | Hallucinated numbers could pass silently |
| V1-F4 | No AI evaluation harness | Only unit tests | Quality changes were judged by opinion |
| V1-F5 | Claim-evidence mapping was heuristic | Evidence ids assigned by module type after synthesis | Claims were not truly traceable |
| V1-F6 | Cache had no document-index awareness | Exact/semantic keys lacked a RAG version | A cached report could outlive new filings |
| V1-F7 | No UI document evidence | Evidence drawer had records and tool trace only | Users could not inspect filing snippets |
| V1-F8 | CI did not cover scraper parsing | No Python job | Filing parser changes could regress |
| V1-F9 | No CD | Manual Podman scripts only | Deployments were not reproducible or reversible |
| V1-F10 | No architecture or portfolio artifact | Internal docs only | Engineering decisions were not legible to others |

---

## 4. v2 — Evidence-Grounded RAG

### 4.1 What changed

v2 added a complete document RAG plane and the measurement layer:

- IDX announcement document endpoint with `pypdf` page extraction.
- Structure-aware filing chunking with table chunks, parent text, page metadata, and hashes.
- Hybrid document index:
  - Qdrant dense vectors;
  - BM25 sparse index;
  - metadata filters;
  - reciprocal rank fusion;
  - heuristic rerank.
- Query routing:
  - narrative/news/filing/intent prompts go to documents;
  - simple facts stay structured.
- Context assembly:
  - maximum 5 documents and 6,000 characters;
  - stable `doc_*` evidence ids;
  - source URL, section, page, and snippet.
- Typed synthesis context:
  - financials, valuation, peers, flow, technical;
  - events, ownership, insider, commodity;
  - integrity, trading plan, segments;
  - manual fundamental update;
  - evidence index and documents.
- Grounding verification:
  - numeric grounding against context;
  - citation validation;
  - `grounding` field in the report.
- `ragVersion` cache invalidation for document-routed prompts.
- Evidence drawer:
  - documents tab;
  - grounding summary;
  - source links.
- Evaluation:
  - 37 analysis questions;
  - 12 document questions;
  - metrics, runner, CLI;
  - fixture baseline 12/12, Recall@5 100%, MRR 1.000, nDCG@5 1.000.
- CI hardening:
  - concurrency cancellation;
  - eval inventory;
  - Python filing parser tests.
- CD draft:
  - self-hosted runner;
  - SHA-tagged Podman images;
  - backup, health check, rollback.
- Architecture guide.

### 4.2 v2 architecture

```text
UI / Telegram
  → /api/analyze
     → guards
     → exact cache
     → semantic cache
     → classifier
     → coordinator (structured evidence)
     → routeDocumentQuery
        ├─ no  → structured only
        └─ yes → hybrid document retrieval
                  → rerank
                  → document context
     → typed synthesis context
     → synthesizer
     → grounding verifier
     → report + documents + grounding
```

### 4.3 v2 metrics

- 64 test files, 299 tests passing.
- Typecheck clean.
- Lint 0 errors.
- Build success.
- CI green.
- Document fixture baseline: 12/12.
- Live baseline: not run.
- CD: drafted, not executed.

### 4.4 v2 evaluation

| Dimension | Score | Evidence |
|---|---|---|
| Structured retrieval | 3 | Unchanged strong structured plane |
| Document retrieval | 2 | Hybrid RAG implemented; only fixture-measured |
| Context contract | 3 | Typed, tested, includes documents |
| Grounding and citations | 3 | Numeric and citation verification |
| Evaluation harness | 2 | Good golden sets, but manual and small |
| Cache and freshness | 3 | `ragVersion` invalidation for document prompts |
| Observability | 2 | Health includes document status; no trace/cost |
| CI/CD | 3 | CI hardened; CD drafted but not executed |
| Agent orchestration | 1 | Coordinator only, no agent loop |
| Guardrails | 2 | Injection, grounding, refusal, rate limits; no SQL guardrails |
| Fine-tuning | 0 | None |
| Portfolio evidence | 3 | Architecture, case study, ADR, postmortem, eval reports |

### 4.5 v2 findings

| ID | Finding | Evidence | Impact |
|---|---|---|---|
| V2-F1 | No live baseline | No `.env`, server offline, no live index | Real-world quality is unknown |
| V2-F2 | Golden sets are manual and small | 37 + 12 questions, hand-written | Risk of blind spots and eval overfitting |
| V2-F3 | No cost/latency trace | No per-request trace or cost report | API cost and latency cannot be managed |
| V2-F4 | Reranker is heuristic | Lexical/recency/section scoring only | Recall may be left on the table, but no evidence yet |
| V2-F5 | No scheduled ingestion/index refresh | `rag:index` is a manual CLI | New filings can stay invisible |
| V2-F6 | Image path is legacy | `/api/analyze` image branch is inline and document-unaware | Text and image behavior can drift |
| V2-F7 | `/api/qa` is not retrieval-backed | Uses active report plus six messages | Follow-up questions cannot pull new filing evidence |
| V2-F8 | `/api/compare` is separate | Provider-level pipeline, no RAG or synthesis | Comparison is architecturally different |
| V2-F9 | No text-to-SQL guardrails | No SQL layer | A major guardrails skill is missing |
| V2-F10 | Agent loop is absent | Fixed coordinator, no planner/verifier | A major agents skill is missing |
| V2-F11 | Fine-tuning is absent | No dataset or training pipeline | Fine-tuning skill is missing |
| V2-F12 | BM25 is a local snapshot | JSON snapshot plus Qdrant dense | Index version and consistency are approximated |
| V2-F13 | No model provider abstraction | OpenRouter-centric call path | A future fine-tuned model would be hard to route |
| V2-F14 | Single-owner only | No auth, no per-user cache | Multi-user is out of scope |
| V2-F15 | CI action versions warn on Node 20 | Actions deprecation warning | CI maintenance debt |

---

## 5. v3 — AI Engineering Program

### 5.1 What v3 is

v3 is not a runtime release. It is the program that uses Telaah-AI as a case study for six AI engineering skills:

1. RAG
2. Agents
3. LLMOps
4. Evals
5. Fine-tuning
6. Guardrails

The program is documented in `docs/AI_ENGINEERING_ROADMAP.md`.

Key v3 decisions:

- Use API models for all non-fine-tuning work.
- Defer fine-tuning until a reviewed dataset exists.
- Treat Qwen4-35B-A3B-FP8 as a teacher/evaluator, not a local training target.
- Start with Phase 1 (eval dataset generator).
- Run Phase 0 when the server is online.
- Keep portfolio evidence continuous.

### 5.2 v3 workstreams

| Workstream | Phase | Priority | Status |
|---|---|---|---|
| Live baseline | Phase 0 | High, blocked by server | Not started |
| Automated eval dataset generator | Phase 1 | High, start now | Planned |
| LLMOps trace | Phase 4 | Medium, secondary now | Planned |
| Research agent | Phase 2 | Medium, after Phase 1 | Planned |
| Safe text-to-SQL | Phase 3 | Medium, independent | Planned |
| Fine-tuning | Phase 5 | Deferred | Deferred |
| Portfolio packaging | Phase 6 | Continuous | In progress |

### 5.3 v3 target evaluations

| Dimension | v1 | v2 | v3 target |
|---|---|---|---|
| Structured retrieval | 3 | 3 | 4 |
| Document retrieval | 0 | 2 | 3–4 |
| Context contract | 1 | 3 | 4 |
| Grounding and citations | 1 | 3 | 4 |
| Evaluation harness | 0 | 2 | 3 |
| Cache and freshness | 2 | 3 | 4 |
| Observability | 2 | 2 | 3 |
| CI/CD | 2 | 3 | 4 |
| Agent orchestration | 1 | 1 | 3 |
| Guardrails | 1 | 2 | 3 |
| Fine-tuning | 0 | 0 | 2 |
| Portfolio evidence | 1 | 3 | 4 |

Scores are internal rubric assessments, not external benchmarks.

---

## 6. Evaluation findings to v3 work items

This is the traceability matrix. Each v2 finding becomes a v3 work item with a concrete acceptance metric.

| Finding | v3 work item | Acceptance metric |
|---|---|---|
| V2-F1 no live baseline | Phase 0: live index and eval | Live document and analysis reports recorded |
| V2-F2 manual/small evals | Phase 1: automated eval dataset generator | At least 50 reviewed questions; 80% valid |
| V2-F3 no cost/latency trace | Phase 4: LLMOps trace | 100 traced runs; p50/p95 latency and cost/report |
| V2-F4 heuristic reranker | Measure first, then decide | Rerank delta measured on live eval; only add LLM reranker if justified |
| V2-F5 no scheduled ingestion | Index refresh job | New filing appears in index and changes `ragVersion` |
| V2-F6 legacy image path | Unify analysis paths | Image requests use the same context/grounding pipeline |
| V2-F7 `/api/qa` not retrieval-backed | Retrieval-aware QA | QA can pull new document evidence for follow-ups |
| V2-F8 separate compare path | Shared comparison contract | Comparison uses the same evidence and citation model |
| V2-F9 no SQL guardrails | Phase 3: safe text-to-SQL | 100% unsafe queries blocked; 80% execution accuracy |
| V2-F10 no agent loop | Phase 2: research agent | Agent beats single-shot on 20-task eval or documents trade-off |
| V2-F11 no fine-tuning | Phase 5: LoRA pipeline | Reproducible run + before/after metrics |
| V2-F12 local BM25 snapshot | Index version/consistency check | Health reports index version and chunk count; rebuild is idempotent |
| V2-F13 no model provider abstraction | Task-based model routing | Classifier/extractor can use a local OpenAI-compatible endpoint with fallback |
| V2-F14 single-owner | Explicitly out of scope | Documented as non-goal |
| V2-F15 Node 20 action warning | Upgrade actions | CI has no Node 20 deprecation warning |

---

## 7. v3 work item details

### P0 — Live baseline

Deliverables:

- First successful CD deploy.
- Document index for 3–5 symbols.
- Live document evaluation.
- Live analysis evaluation.
- Rollback test.

Acceptance:

- `/api/health` reports document chunks > 0.
- One narrative answer cites a real filing.
- Reports saved under `docs/portfolio/evals/`.

### P1 — Automated eval dataset generator

Deliverables:

- Dataset schema.
- Candidate generator from filings and tables.
- Provenance, dedupe, answerability filter.
- Review export.
- Golden-set export.
- Generator quality report.

Acceptance:

- At least 50 reviewed questions.
- At least 80% valid after review.
- `npm run eval:docs -- --live` consumes the generated set.

### P4 — LLMOps trace

Deliverables:

- Trace schema and writer.
- Cost, token, latency, cache, retrieval, and grounding fields.
- Report CLI.

Acceptance:

- 100 traced runs or 7 days of data.
- Cost per report and cache hit rate are measurable.

### P2 — Research agent

Deliverables:

- Planner, tool registry, verifier, retry policy.
- Budgets for tools, tokens, and time.
- 20-task agent eval.

Acceptance:

- Measurable improvement or documented trade-off.
- No budget violations.
- Every answer has citations or an abstention.

### P3 — Safe text-to-SQL

Deliverables:

- Read-only schema and role.
- Schema allowlist.
- SQL validator and executor.
- Adversarial test suite.

Acceptance:

- 100% unsafe queries blocked.
- 80% execution accuracy.
- No write path.

### P5 — Fine-tuning (deferred)

Deliverables:

- Dataset card.
- Prompt-only baseline.
- Small-model LoRA run.
- Before/after evaluation.
- Serving path.

Acceptance:

- Reproducible run.
- Measurable gain or documented no-gain.
- No leakage across documents and periods.

---

## 8. What is deliberately not in v3 now

- Fine-tuning Qwen4-35B on current hardware.
- Multi-user auth and tenancy.
- Live trading.
- Licensed real-time exchange feed.
- Blue/green deployment.
- LLM reranker before live retrieval metrics.

---

## 9. How to use this document

- Use v1 and v2 findings as the justification for v3 work.
- Use the traceability matrix in planning and reviews.
- Update the evaluation scores only when there is evidence.
- Keep v3 scope limited to one primary workstream plus one secondary workstream at a time.
