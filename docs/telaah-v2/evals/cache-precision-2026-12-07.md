# Semantic Cache Precision — 2026-12-07

## Configuration

| Item | Value |
|---|---|
| Embedding provider | OpenCode Go (`https://opencode.ai/inference/go/openai/v1`) |
| Model | `qwen3-embedding-8b` |
| Dimensions | 4096 |
| Cache version | `opencode-go-qwen3-embedding-8b-4096` |
| Base prompts | 4 full-analysis prompts (BBCA, BBRI, TLKM, ANTM) |
| Candidates | 52 (20 paraphrases, 32 negatives) |

The harness embeds both sides as `query` inputs, matching the production
semantic-cache path. It does not write to Qdrant.

## Results

| Threshold | Precision | Recall | F1 |
|---|---|---|---|
| 0.88 (old) | 1.000 | 0.400 | 0.571 |
| 0.82 (new) | 1.000 | 1.000 | 1.000 |

Similarity ranges:

- Positives: average 0.885, minimum 0.823.
- Same-symbol negatives: maximum 0.808.
- Cross-symbol negatives are excluded by the Qdrant symbol filter and are
  reported separately in the raw JSON.

The old threshold missed 12 of 20 legitimate paraphrases. The new threshold
keeps every tested paraphrase and rejects every same-symbol negative.

## Decision

`SEMANTIC_CACHE_THRESHOLD` is now 0.82 in `src/lib/vector/qdrant.ts`.

## Caveat

The positive minimum (0.823) is only 0.015 above the strongest same-symbol
negative (0.808). Re-run `npm run eval:cache` after changing the embedding
model, the instruction prefix, or the analysis prompt template. Do not lower
the threshold below 0.82 without new pairs.

Raw output: `cache-precision-2026-12-07.json`.
