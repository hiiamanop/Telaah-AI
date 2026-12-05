# ADR 0001: Structured evidence over vector search for financial facts

- Status: accepted
- Date: 2026-12-05

## Context

Financial questions ask for exact values with units, periods, currency, and provenance: revenue for the latest quarter, PER, foreign flow over five days, a dividend ex-date. A dense vector index is good at semantic similarity but poor at exact numeric constraints and period correctness.

## Decision

Keep structured facts in the structured retrieval plane. Retrieve them through provider APIs, compute derived metrics locally, and attach provenance. Use vectors only for:

- semantic cache lookup of whole reports;
- the small harmonic knowledge base;
- future unstructured document retrieval (filings, news).

Do not embed price, financial statement, or flow records as prose chunks.

## Consequences

Positive:

- exact values, units, filters, and dates;
- deterministic local calculations;
- auditable evidence records;
- the model receives a compact, typed context.

Negative:

- more integration work per data source;
- provider capability gaps must be handled explicitly;
- document-like evidence still needs a separate retrieval plane.

## Alternatives rejected

- Dense-only RAG over all text: cannot reliably answer numeric or period-specific questions.
- One giant prompt with raw API payloads: too many tokens, hard to audit, unstable.
