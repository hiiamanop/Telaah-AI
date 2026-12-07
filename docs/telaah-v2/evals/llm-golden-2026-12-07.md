# LLM Golden-Set Evaluation — 2026-12-07

## Configuration

| Item | Value |
|---|---|
| Provider | Ollama (local) |
| Runtime | `ollama/ollama:rocm`, ROCm 7.2 |
| GPU | AMD Radeon RX 7600, 8 GB, `gfx1102` |
| Model | `qwen3.5:9b-q4_K_M` |
| GPU usage | 100% GPU, 6.0 GB |
| Context | 16384 tokens |
| Temperature | 0.2 |
| Max output | 800 tokens |
| Cases | 30 |
| Fixture | Captured BBCA report (`dataVersion` 11) |
| Prompt path | Same `buildQaPrompts()` used by `/api/qa` |

## Results

| Metric | Result |
|---|---|
| Overall pass | **30/30 (100%)** |
| Keyword / factual checks | 100% |
| Refusal checks | 100% |
| Numeric grounding | 100% average, 100% pass |
| p50 latency | **1,506 ms** |
| p95 latency | **4,194 ms** |
| Max latency | 5,042 ms |
| Prompt tokens | 12,262 |
| Completion tokens | 1,637 |
| Estimated cost | $0 (local) |

Case mix: 10 fact/numeric checks, 10 refusal cases, 2 prompt-injection cases,
1 derived-number refusal, 1 summary, 1 analysis.

## What the evaluation caught

The first runs surfaced two real issues:

1. The QA context exposed `marketCap` as a raw integer
   (`743192595365000`), and the model answered `Rp74,3 triliun` — off by 10×.
   The context now formats it as `Rp 743,19 triliun`.
2. The model added an external industry benchmark (`di atas 40-50%`) that was
   not in the report. The system prompt now forbids industry benchmarks and
   numbers from outside the report.

A number-parsing bug also treated the first letter of a following word as a
scale unit (`11,85, tanpa` became 11.85 trillion) and counted `Q3` as a numeric
fact. Both are fixed in `grounding.ts`.

## Caveats

- The fixture is one captured BBCA report, not a retrieval corpus.
- The harness tests QA faithfulness, refusal, numeric grounding, latency, and
  token usage. Semantic-cache retrieval is covered separately by
  `eval:cache`.
- Re-run `npm run eval:llm` after changing the model, context size, prompt
  template, or report schema. Do not treat this as a permanent CI gate.
- Latency is CPU/GPU-host specific; the reported numbers are for the RX 7600
  at a 16k context.

Raw output: `llm-golden-2026-12-07.json`.
