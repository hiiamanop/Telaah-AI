# AI Engineering Roadmap: Telaah-AI Case Study

Status: draft roadmap for learning AI engineering and building a portfolio around Telaah-AI.

This roadmap is based on six AI engineering skills:

1. RAG
2. Agents
3. LLMOps
4. Evals
5. Fine-tuning
6. Guardrails

The goal is not to add six features to one app. The goal is to use Telaah-AI as a flagship case study and add focused satellite projects where the flagship is not the right vehicle.

---

## 1. Purpose

Turn Telaah-AI into a credible, evidence-based AI engineering portfolio.

A credible portfolio proves three things:

| Proof | Question | Artifact |
|---|---|---|
| Proof of work | Can it run? | Code, tests, demo, deployment |
| Proof of thinking | Why these decisions? | Architecture, ADRs, trade-offs |
| Proof of impact | Does it work? | Evals, metrics, failure analysis |

The portfolio should show measured engineering, not tool collecting.

---

## 2. North star

> Build an evidence-grounded financial research system with measured retrieval, grounded synthesis, safe tools, and a reproducible evaluation loop.

Success means:

- every AI claim is tied to evidence;
- every retrieval change is measured;
- every model change has a before/after;
- failures are documented, not hidden;
- the system can be deployed and rolled back.

---

## 3. Constraints and assumptions

### Hardware

- Local: MacBook Pro M1 Pro, 32GB RAM, macOS ARM64.
- Server: Linux x86_64, AMD RX 7600 8GB.
- Connectivity: Tailscale.
- Public exposure: Cloudflare Tunnel.

### Operating model

- Single owner.
- Self-hosted.
- No multi-user auth in the near term.
- No live trading.
- No licensed real-time exchange feed.

### Production discipline

- CI before merge.
- Health checks and rollback for deploy.
- No secrets in the repository.
- No manual edits on the server.

---

## 4. Skill map

| Skill | Telaah-AI implementation | Current status | Portfolio artifact |
|---|---|---|---|
| **RAG** | Hybrid dense + BM25 over IDX filings, structure-aware chunks, rerank, citations, document eval | Implemented v1; live baseline pending | RAG case study + eval report |
| **Agents** | Classifier, coordinator, tool-like modules; no planner/verifier loop | Partial | Research agent with bounded tools |
| **LLMOps** | Exact cache, semantic cache, `ragVersion`, health, rate limits | Strong foundation; no trace/cost dashboard | Cache + observability report |
| **Evals** | 37 analysis questions, 12 document questions, metrics, CLI | Strong foundation; dataset manual | Automated eval dataset generator |
| **Fine-tuning** | None | Not started | LoRA pipeline + dataset card + before/after |
| **Guardrails** | Prompt-injection guard, grounding, refusal, rate limits; no text-to-SQL | Partial | Safe text-to-SQL project |

---

## 5. Current baseline

As of this roadmap:

- 64 test files, 299 tests passing.
- CI green: typecheck, tests, eval inventory, lint, build, Python filing tests.
- Document RAG v1:
  - IDX announcement extraction with `pypdf`;
  - structure-aware chunking;
  - Qdrant dense + BM25 sparse;
  - routing, RRF, heuristic rerank;
  - document citations;
  - numeric and citation grounding;
  - `ragVersion` cache invalidation.
- Document fixture baseline: 12/12, Recall@5 100%, MRR 1.000, nDCG@5 1.000.
- Live baselines are pending: the server is offline and no live index exists.
- CD is drafted but not executed.
- Fine-tuning has a strategy but no dataset or training pipeline.

---

## 6. Guiding principles

1. **Measure before optimizing.**
2. **Retrieval quality bounds answer quality.**
3. **Structured facts stay structured.**
4. **Use the smallest model that passes the evals.**
5. **Human review is part of the dataset pipeline.**
6. **Every phase leaves a runnable artifact and an evaluation.**
7. **No fine-tuning until there is a dataset and a prompt-only baseline.**
8. **No agent loop without tool budgets, timeouts, and a verifier.**
9. **No text-to-SQL without read-only execution and schema allowlists.**
10. **Do not chase six features at once.**

---

## 7. Roadmap overview

```text
Phase 0  Production baseline          [blocked: server offline]
Phase 1  Automated eval dataset       [can start now]
Phase 2  Research agent               [after eval baseline]
Phase 3  Safe text-to-SQL             [independent]
Phase 4  LLMOps observability         [after Phase 0]
Phase 5  Fine-tuning pipeline         [after Phase 1]
Phase 6  Portfolio packaging          [continuous]
```

Recommended order:

1. Phase 1 now.
2. Phase 0 when the server is online.
3. Phase 2.
4. Phase 3.
5. Phase 4.
6. Phase 5.
7. Phase 6 throughout.

Reason:

- Evals strengthen every later phase.
- Agents and text-to-SQL reuse the eval and retrieval infrastructure.
- Fine-tuning is the most expensive and should come after a dataset exists.
- Portfolio packaging should capture evidence as it is produced, not at the end.

---

## 8. Phase 0 — Production baseline

### Goal

Replace claims with live numbers.

### Scope

- Deploy the current `main` to the Linux server.
- Build a document index for 3–5 symbols.
- Run live analysis and document evaluations.
- Record health, latency, and cost.

### Deliverables

- First successful CD deploy.
- `data/rag_index/bm25.json` on the server.
- Qdrant document collection populated.
- `docs/portfolio/evals/latest-documents-live.md`.
- `docs/portfolio/evals/latest-analysis-live.md`.
- Rollback tested once.

### Acceptance criteria

- `/api/health` returns `ok` and reports document chunks > 0.
- At least one narrative query returns a real filing citation.
- Live document evaluation recorded.
- Live analysis evaluation recorded.
- A rollback to the previous SHA is demonstrated.

### Portfolio artifact

"From fixture baseline to live IDX filings: what changed when the system met real data."

### Dependencies

- Server online.
- Tailscale and runner available.
- `.env`, scraper, Qdrant, Redis, OpenRouter key.

### Effort

Medium.

---

## 9. Phase 1 — Automated eval dataset generator

### Goal

Move Evals from hand-written golden sets to a repeatable dataset pipeline.

### Scope

- Generate candidate questions from indexed filings and tables.
- Attach provenance: symbol, document, section, page, evidence id.
- Deduplicate and filter unanswerable candidates.
- Human review queue: approve, reject, edit.
- Export approved questions to the existing golden set format.
- Measure the generator itself.

### Deliverables

- Dataset schema and labeling guide.
- Generator CLI.
- Review queue or review export.
- At least 50 reviewed document questions.
- Evaluation report on generator quality.

### Metrics

- candidate validity rate after human review;
- duplicate rate;
- coverage by section and document;
- answerability rate;
- review time per question;
- pass rate of accepted questions against the live index.

### Acceptance criteria

- At least 80% of reviewed candidates are valid.
- At least 50 accepted questions.
- `npm run eval:docs -- --live` can consume the generated set.
- Generated questions have provenance and are reproducible.

### Portfolio artifact

"How I generated an eval dataset from real filings, and why a large share of candidates were rejected."

### Dependencies

- Document index for at least a few symbols (Phase 0 helps, but fixture documents can seed development).
- Human review.

### Effort

Medium.

### Start now

This phase can start before the server is online by building the schema, generator, and review export against the fixture corpus.

---

## 10. Phase 2 — Research agent

### Goal

Turn the current coordinator into a bounded agent with planning, tool use, verification, and retry.

### Scope

```text
Planner
  → choose tool:
      1. structured facts
      2. document search
      3. comparison
  → execute
  → verifier
  → retry at most twice
  → final answer with citations
```

Hard limits:

- maximum 3 tools per task;
- maximum 2 retries;
- token budget;
- time budget;
- no unbounded autonomous loop.

### Deliverables

- Agent task schema.
- Tool registry with typed inputs and outputs.
- Planner prompt/contract.
- Verifier that checks citation coverage and missing evidence.
- Agent evaluation set of at least 20 tasks.
- Failure taxonomy.

### Metrics

- task success rate vs single-shot pipeline;
- citation accuracy;
- tool-call count;
- retries per task;
- p50/p95 latency;
- cost per task;
- failure distribution.

### Acceptance criteria

- Agent is measurably better than single-shot on the agent eval set, or the trade-off is documented.
- No task exceeds budgets.
- Every final answer has citations or an explicit abstention.
- Unsafe or out-of-scope requests are refused.

### Portfolio artifact

"Agent orchestration with bounded tools and a verifier, not an unbounded autonomous loop."

### Dependencies

- Phase 1 eval discipline.
- Reliable document retrieval.

### Effort

Large.

---

## 11. Phase 3 — Safe text-to-SQL

### Goal

Add a separate guardrails project: natural language to SQL over financial data, with strict safety boundaries.

### Scope

Read-only database:

- prices;
- financials;
- foreign flow;
- document metadata.

Guardrails:

- schema allowlist;
- `SELECT` only;
- no writes, DDL, or DML;
- row limit;
- query timeout;
- deny sensitive tables;
- query explanation;
- empty result must not be fabricated;
- adversarial tests.

### Deliverables

- Read-only SQLite or Postgres schema.
- SQL generator with schema context.
- SQL validator and executor.
- Adversarial test suite:
  - `DROP TABLE`;
  - `DELETE`;
  - union exfiltration;
  - join bombs;
  - prompt injection;
  - PII extraction attempts.
- Evaluation set of at least 30 questions.

### Metrics

- execution accuracy;
- unsafe-query block rate;
- abstention correctness;
- latency;
- query cost.

### Acceptance criteria

- 100% of unsafe queries blocked in the adversarial suite.
- No write path exists.
- At least 80% execution accuracy on the eval set.
- Empty results return an honest "no data" answer.

### Portfolio artifact

"Text-to-SQL over IDX data with schema allowlists, read-only execution, and adversarial tests."

### Dependencies

- Structured data store.
- SQL evaluation set.

### Effort

Medium to large.

---

## 12. Phase 4 — LLMOps observability

### Goal

Make model, retrieval, cache, latency, and cost measurable in production.

### Scope

Add a lightweight trace per request:

- task type;
- prompt hash;
- model;
- retrieval candidates;
- selected evidence ids;
- cache hit/miss;
- token usage;
- estimated cost;
- latency;
- grounding result;
- failure reason.

Start with JSON logs and reports. Do not add Prometheus/Grafana until the data justifies it.

### Deliverables

- Trace schema.
- Trace writer with rotation.
- Report CLI:
  - p50/p95 latency;
  - cost per report;
  - cache hit rate;
  - retrieval failure rate;
  - grounding pass rate.
- Before/after cache report.

### Metrics

- latency p50/p95;
- cost per report;
- cache hit rate;
- token usage;
- grounding pass rate;
- retrieval empty rate.

### Acceptance criteria

- At least 100 traced runs or 7 days of data.
- Cost and latency are attributable per phase.
- Cache savings are measured, not assumed.
- A failure can be debugged from the trace.

### Portfolio artifact

"Semantic cache and trace data: how much latency and cost does RAG actually save?"

### Dependencies

- Phase 0 production traffic.
- Stable request identifiers.

### Effort

Medium.

---

## 13. Phase 5 — Fine-tuning pipeline

### Goal

Build a reproducible LoRA fine-tuning pipeline for a narrow capital-market task, with before/after evidence.

### Important hardware reality

Qwen4-35B-A3B-FP8 is not a local training target on the current hardware.

From the model card:

- 35B total parameters with 3B activated;
- plus 20B n-gram embedding and 2B MTP;
- Hugging Face model size: 57B parameters;
- FP8 weights, MoE with 256 experts;
- multimodal image-text-to-text;
- Apache 2.0.

FP8 weights alone are roughly 57GB before activations and optimizer state. The 8GB RX 7600 cannot load it. The 32GB M1 Pro cannot fine-tune it.

### Recommended strategy

1. **Teacher:** Qwen4-35B via API or a rented GPU.
2. **Student:** Qwen3-4B/8B, Llama 3.2 3B, Gemma 3 4B, or Mistral 7B.
3. **Training:** LoRA/QLoRA on M1 with MLX or on a rented GPU.
4. **Serving:** small model via Ollama/vLLM OpenAI-compatible endpoint.
5. **Scale:** only consider 35B LoRA on a rented 80GB GPU if the small model is insufficient.

### First task

Recommended:

- filing section classification;
- or period/unit normalization.

Why:

- objective labels;
- fast human review;
- clear metrics;
- directly useful to the RAG pipeline.

Do not start with synthesis fine-tuning.

### Deliverables

- Dataset schema and labeling guide.
- Dataset card.
- At least 500 reviewed examples.
- Prompt-only baseline.
- LoRA training config.
- Held-out test set split by document and period.
- Before/after evaluation.
- Failure analysis.
- Model card and serving notes.

### Metrics

- accuracy/F1 vs prompt-only baseline;
- citation or extraction accuracy;
- latency;
- cost;
- delta on hard examples;
- abstention correctness.

### Acceptance criteria

- A reproducible training run.
- Measurable gain, or a documented no-gain result.
- Dataset provenance and licensing documented.
- No train/test leakage across documents or periods.
- Model can be served through an OpenAI-compatible endpoint.

### Portfolio artifact

"When fine-tuning beat prompting for Indonesian filing analysis—and when it did not."

### Dependencies

- Phase 1 dataset pipeline.
- A narrow task definition.
- Training hardware or rented GPU.

### Effort

Large.

---

## 14. Phase 6 — Portfolio packaging

### Goal

Turn the work into artifacts a hiring manager or technical peer can evaluate.

### Artifacts

- One architecture document.
- Six skill case studies.
- Evaluation reports with raw results.
- At least two ADRs.
- At least one postmortem.
- At least one demo video or animated demo.
- At least three written posts.
- A public, sanitized repository or branch.

### Case study template

1. Problem and constraints.
2. Architecture.
3. Data and retrieval.
4. Generation and guardrails.
5. Evaluation.
6. Failure analysis.
7. Trade-offs.
8. What I would do next.

### Acceptance criteria

- A stranger can reproduce the demo in five minutes.
- Every claim has a metric or a code link.
- Failures are documented.
- No secrets or private data are published.
- The portfolio answers:
  - Why this retrieval design?
  - How do you know it works?
  - What is your eval set?
  - What happens when the model is wrong?
  - What is the cost and latency?
  - What would you do differently?

### Effort

Continuous.

---

## 15. Metrics dashboard

| Area | Metrics |
|---|---|
| Retrieval | Recall@k, MRR, nDCG@k, filter correctness, evidence coverage |
| Generation | Faithfulness/grounding, numeric accuracy, citation precision/recall, abstention |
| System | p50/p95 latency, cost per request, cache hit rate, failure rate |
| Agent | task success, tool calls, retries, budget violations |
| SQL guardrails | execution accuracy, unsafe block rate, abstention |
| Fine-tuning | accuracy/F1, latency, cost, delta vs baseline |
| Data | parse rate, coverage, duplicate rate, review acceptance rate |

---

## 16. Hardware and model strategy

| Hardware | Role | Limits |
|---|---|---|
| M1 Pro 32GB | development, MLX LoRA for 3B–8B, local inference prototypes | not for 35B training |
| RX 7600 8GB | serve small quantized models, not training | cannot load 35B FP8 |
| Linux server | Podman hosting, Redis, Qdrant, scraper, small model serving | 8GB VRAM |
| Rented 80GB GPU | optional LoRA/QLoRA for Qwen4-35B, batch eval | cost |
| Qwen Cloud / OpenRouter | teacher, evaluator, fallback | API cost |

Model routing in Telaah-AI:

```text
Task                     Model
classifier/extractor  →  small fine-tuned model
synthesizer           →  general large model
teacher/evaluator     →  Qwen4-35B via API
fallback              →  OpenRouter
```

Add an OpenAI-compatible model provider abstraction with:

- `LLM_PROVIDER`;
- `LOCAL_LLM_BASE_URL`;
- `LOCAL_LLM_MODEL`;
- per-task routing;
- fallback chain.

Do not hardcode a single model into the pipeline.

---

## 17. Dataset strategy

### Sources

- IDX filings and announcements.
- Financial statements and tables.
- Public news (check license).
- Internal eval questions.
- Human-reviewed outputs.

### First task options

| Task | Difficulty | Value | Start? |
|---|---|---|---|
| Section classification | Low | High for chunking/routing | Yes |
| Period/unit normalization | Low | High for numeric accuracy | Yes |
| Claim extraction | Medium | High | Later |
| Risk extraction | Medium | High | Later |
| Refusal/abstention | Medium | High for guardrails | Later |
| Synthesis | High | Expensive | No |

### Data rules

- Split by document, period, and symbol—not random chunks.
- Keep hard negatives.
- Keep abstention examples.
- Store provenance for every example.
- Human review a sample of teacher labels.
- Create a dataset card: sources, size, license, limitations.
- Scrub personal data.
- Never include Stockbit session data or private holdings.

---

## 18. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Hardware too small for the target model | Start with small models; use the 35B as teacher |
| Dataset leakage | Split by document/period; keep a frozen test set |
| Eval overfitting | Add new questions; keep a private holdout |
| Cost creep | Cache, route to small models, measure cost per task |
| Agent loops | Tool budgets, timeouts, max retries |
| Unsafe SQL | Read-only role, allowlist, validator, adversarial tests |
| Stale document index | Rebuild index, `ragVersion`, scheduled ingestion |
| Self-hosted runner risk | Run only main/manual deploys, no PRs |
| Publishing private data | Sanitize repository and demos |

---

## 19. Anti-goals

- Do not fine-tune Qwen4-35B on the current hardware.
- Do not start with fine-tuning before a dataset and baseline exist.
- Do not build an unbounded agent.
- Do not add text-to-SQL without read-only execution.
- Do not chase six features at once.
- Do not claim production quality without live metrics.
- Do not publish secrets, private domains, or personal data.

---

## 20. Definition of done

### RAG

- [ ] Live index and baseline.
- [ ] Citation visible in the UI.
- [ ] Retrieval and grounding metrics recorded.

### Agents

- [ ] Bounded tool registry.
- [ ] Planner and verifier.
- [ ] Agent eval set.
- [ ] Budget enforcement.

### LLMOps

- [ ] Trace schema.
- [ ] Cost and latency report.
- [ ] Cache hit/grounding report.

### Evals

- [ ] Automated dataset generator.
- [ ] Human review queue.
- [ ] Regression report per change.

### Fine-tuning

- [ ] Dataset card.
- [ ] Prompt-only baseline.
- [ ] LoRA run.
- [ ] Before/after evaluation.
- [ ] Serving path.

### Guardrails

- [ ] Read-only SQL.
- [ ] Schema allowlist.
- [ ] Adversarial test suite.
- [ ] Unsafe block rate measured.

### Portfolio

- [ ] Six case studies.
- [ ] Raw eval reports.
- [ ] ADRs and postmortem.
- [ ] Demo.
- [ ] Public sanitized artifact.

---

## 21. Immediate next steps

1. **Start Phase 1 now:** dataset schema, generator, dedupe, review export.
2. **When the server is online:** Phase 0 live baseline.
3. **After the dataset exists:** fine-tuning plan and first LoRA run.
4. **Keep Phase 6 continuous:** capture metrics and decisions as artifacts.

Recommended first task for the dataset and fine-tuning:

> Filing section classification, then period/unit normalization.

This task is objective, useful for the RAG pipeline, and fits the hardware constraints.
