# Chat Intent Router — Golden-Set Evaluation

**Date:** 2026-12-07  
**Model:** `qwen3.5:9b-q4_K_M` (Ollama, 100% GPU)  
**Harness:** `npm run eval:router`

## What it tests

42 prompts across the intents that production chat must handle:

- company analysis and comparison
- sector screens and generic stock ideas
- education, market overview, portfolio review, general finance
- smalltalk, prompt injection, out-of-scope

The exact user prompt that triggered this work is included:

> aku pengen tahu dong ada saran emiten saham ga yang bisa aku pantau

## Results

| Mode | Passed | Accuracy | p50 | p95 |
|---|---|---|---|---|
| Rules only (`ROUTER_DISABLE_LLM=1`) | 38/42 | 90.5% | <1 ms | 1 ms |
| Rules + LLM fallback | **42/42** | **100%** | <1 ms | **2,086 ms** |

The rules-only misses are exactly the ambiguous cases the LLM fallback exists
for:

- “Prospek Bank BCA gimana?” (company name without a ticker)
- “Bandingkan BCA dengan BBRI” (one name, one ticker)
- “Saham teknologi apa yang bagus?” (sector idea without a supported keyword)
- “Buatkan puisi tentang saham” (creative writing that mentions a finance word)

## Production behavior

- High-confidence inputs (explicit tickers, compare phrases, greetings,
  sector, stock ideas, education, market, portfolio, injection) do not call the
  router model.
- Ambiguous inputs get one LLM classification; if it fails, a deterministic
  fallback keeps finance questions in scope.
- The router separates **intent** from **answer generation**. General answers
  use a separate flexible persona prompt with scope and injection guards.
- Education phrasing only routes to `education` when the text contains a
  finance term; “jelaskan cara membuat kue” goes to out-of-scope.
- Stock ideas use a 6-second live-data budget; on timeout the user gets the
  curated fallback rather than a 70-second wait. Verified with
  `STOCK_IDEAS_TIMEOUT_MS=1`.

## Caveats

- The golden set is routing-only; answer quality is covered by
  `eval:llm` and manual acceptance.
- Re-run the harness after changing the router prompt, model, or intent
  taxonomy.
- `p95` includes the ambiguous cases that call the local model; rules-only
  paths are effectively instantaneous.

Raw output: `router-golden-2026-12-07.json`.
