# ADR 0003: Evaluation-first LLM changes

- Status: accepted
- Date: 2026-12-05

## Context

The project had 205 unit tests for deterministic code, but no way to measure whether the LLM pipeline produced grounded answers. Changes to prompts, context, or retrieval could not be compared.

## Decision

Add a small evaluation harness before adding more AI features:

- a 37-question golden set defined as contracts;
- retrieval, context, numeric grounding, citation, behavior, and latency metrics;
- a fixture-safe unit-test path;
- a guarded live CLI that requires an explicit flag and an API key;
- reports written as JSON and Markdown under `docs/portfolio/evals/`.

CI runs the unit tests, not the live evaluation.

## Consequences

Positive:

- changes can be compared with numbers;
- retrieval and generation failures are separated;
- the context contract has a regression net;
- the portfolio gains a reproducible quality artifact.

Negative:

- the live run costs money and depends on the local environment;
- 37 questions is a starting sample;
- numeric grounding is heuristic and needs human review for high-stakes claims;
- more maintenance when evidence modules change.

## Follow-up

- Run and publish the live baseline.
- Expand the golden set with hard negatives and multi-turn cases.
- Add a human-reviewed faithfulness judge.
