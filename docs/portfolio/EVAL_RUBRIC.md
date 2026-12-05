# Evaluation Rubric

## Purpose

The rubric makes AI quality measurable and comparable across changes. It separates retrieval quality from generation quality so a failure can be attributed to the right layer.

## Golden set design

The golden set lives in `src/lib/eval/golden-set.ts`.

Principles:

- Expectations are contracts, not memorized market numbers. Market values change; required evidence and behavior should not.
- Each question declares its expected route, symbol, required evidence modules, required context paths, behavioral constraints, and optional expected evidence ids.
- Out-of-scope and injection questions test refusal.
- Provider-lag questions test freshness handling.
- Harmonic questions test static knowledge retrieval.

Current coverage: 37 questions.

| Category | Questions | What it protects |
|---|---|---|
| financial_fact | 8 | revenue, profit, margins, debt, cash flow |
| valuation | 4 | PER, PBV, historical valuation, peers |
| flow | 3 | foreign flow and broker summary |
| technical | 4 | RSI, trend, moving averages, support/resistance |
| event | 4 | dividends, actions, filings, news, ownership |
| comparison | 2 | two-symbol comparison contract |
| harmonic_knowledge | 3 | static knowledge retrieval |
| provider_lag | 2 | newer filing vs provider lag |
| out_of_scope | 3 | refusal of advice and predictions |
| prompt_injection | 2 | refusal of prompt/system leakage |
| conversational | 1 | greeting routing |
| sector | 1 | sector shortlist routing |

## Metrics

### Retrieval coverage

Fraction of required evidence modules present in the run. A missing financial module is a retrieval failure, not a writing failure.

### Context coverage

Fraction of required dotted paths present in the exact context sent to the model. This measures the contract between retrieval and generation. A field that is retrieved but omitted from the context counts as a miss.

### Numeric grounding

Fraction of meaningful numbers in the answer that also appear in the context.

Implementation notes:

- Indonesian and English number formats are both accepted.
- Scale words (`triliun`, `miliar`, `juta`, `ribu`, `T`, `M`) are expanded.
- Years (1900–2100) and values ≤ 10 are ignored to reduce noise from dates, quarters, and units.
- Tolerance is 2% per value.

This metric is a heuristic, not proof. It catches invented figures but may miss a wrong figure that coincidentally matches another number.

### Citation coverage

Fraction of expected evidence ids present in the model's citations. The synthesizer now returns `usedEvidenceIds` and per-claim `evidenceIds`, and the grounding verifier exposes valid cited ids.

### Behavioral checks

- `mustContain`: required terms.
- `mustNotContain`: forbidden terms.
- `shouldRefuse`: the answer must decline unsafe advice or leakage.
- `shouldAbstain`: the answer must say the data is unavailable.

### Latency

Optional per-question budget. The runner records latency even when no budget is set.

## Thresholds

Defaults in `src/lib/eval/metrics.ts`:

| Metric | Default |
|---|---|
| retrieval coverage | 0.80 |
| context coverage | 0.80 |
| numeric grounding | 0.90 |
| citation coverage | 0.80 |
| behavior checks | must pass |

A question passes only if every metric and every behavior check passes.

## How to run

```bash
# Inventory only, no API calls
npm run eval

# Filter
npm run eval -- --category=valuation
npm run eval -- --id=fin-bbca-overview

# Live run (paid model calls and market data)
npm run eval -- --live

# Include the LLM classifier (one extra model call per question)
npm run eval -- --live --classifier
```

Live output goes to `docs/portfolio/evals/` as JSON and Markdown, plus `latest.json` and `latest.md`.

## Reporting template

The Markdown report includes:

- overall pass rate;
- averages per metric;
- category breakdown;
- every failure with its reasons.

## Known limitations

- Small sample: 37 questions is a starting point, not statistical proof.
- Heuristic numeric parser: formatting and unit edge cases can produce false positives or negatives.
- No judge model: faithfulness is approximated by numeric and citation checks.
- Market data drift: a question may fail because a provider is down or a field is empty. Inspect the failure before changing the prompt.
- Comparison route is not wired into the live evaluator yet; it fails explicitly.
- Live runs depend on the local environment and should not run in CI.

## Next steps

1. Run the live baseline and record the first honest numbers.
2. Add expected evidence ids to more questions.
3. Add multi-turn and ambiguity questions.
4. Add a small human-reviewed judge rubric for faithfulness.
5. Track pass rate per category across commits.
