# ADR 0002: A typed synthesis context contract

- Status: accepted
- Date: 2026-12-05

## Context

The synthesizer previously built an inline summary object from retrieved evidence. The summary omitted valuation, peers, corporate actions, ownership, insider filings, and the full quarterly series even though the coordinator had retrieved them. The system prompt also referenced field names that did not exist in the payload (`valuation.current_pe`, `financials.latest`). The model could not ground answers in data it never saw.

## Decision

Introduce `SynthesisContext` in `src/lib/agent/synthesis-context.ts`:

- one typed object built by a pure function;
- includes every retrieved module the report needs;
- caps arrays to keep the prompt bounded;
- keeps missing values explicit as `null` or empty arrays;
- includes an `evidence` index with ids and summaries so the model can cite;
- exposes `buildSynthesisUserPrompt` for tests and evaluation.

The system prompt and the golden set refer to the same field paths.

## Consequences

Positive:

- the model sees the data the UI shows;
- prompt references and payload keys cannot drift silently;
- the evaluation can measure context coverage;
- citations have a known id space;
- the context builder is unit-testable without an LLM.

Negative:

- more input tokens per report;
- arrays must stay capped;
- every new evidence module needs a contract update and a test.

## Verification

- Context tests assert all required dotted paths.
- Evaluation reports context coverage per question.
- The full test suite passes after the refactor.
