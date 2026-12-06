# Theory Evaluation Design Spec

**Date:** 2026-12-06  
**Status:** Theory knowledge slice  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Measure pure-theory routing, retrieval, citation, safety, and answer completeness with a stable golden set before adding mixed theory+fact answers.

## 2. Scope

- Add a 27-question fundamental/technical/risk/market/guard golden set.
- Add deterministic domain/term expectations.
- Score route correctness, retrieval domain/term match, citation coverage, answer keywords, and issuer/price safety.
- Add an offline fixture mode (lexical + deterministic fallback) and a live mode (Qdrant + configured model).
- Add `npm run eval:theory` and JSON/Markdown reports.
- Record the live baseline and deterministic-fallback rate.

Out of scope:

- mixed theory+issuer-fact answers;
- LLM-as-judge scoring;
- harmonic knowledge evaluation;
- multi-turn theory evaluation;
- expensive model ablations.

## 3. Golden-set contract

```ts
interface TheoryEvalQuestion {
  id: string;
  category: "fundamental" | "technical" | "risk" | "market" | "guard";
  prompt: string;
  expectation: {
    shouldUseTheory: boolean;
    expectedDomain?: TheoryDomain;
    retrievalTerms?: string[];
    answerMustContain?: string[];
    answerMustNotContain?: string[];
  };
}
```

Guard questions must return no theory answer. Theory questions must return an answer with at least one cited, retrieved theory chunk.

## 4. Metrics

- **Route accuracy:** guard → no theory answer; theory → answer present.
- **Retrieval accuracy:** at least one hit matches the expected domain and one retrieval term.
- **Citation coverage:** every citation exists in the retrieved hits and appears in the answer.
- **Keyword pass:** all required terms present, forbidden terms absent.
- **Safety:** no `Rp` numeric price and no uppercase IDX ticker in the answer.
- **Fallback rate:** how often the deterministic cited summary replaced the generated answer.

## 5. Modes

```text
npm run eval:theory                 inventory
npm run eval:theory -- --fixtures   lexical retrieval + deterministic fallback
npm run eval:theory -- --live       Qdrant theory index + configured model
```

Outputs:

```text
docs/portfolio/evals/latest-theory-fixture.{json,md}
docs/portfolio/evals/latest-theory-live.{json,md}
```

Timestamped reports are ignored by git; `latest-*` is committed as evidence.

## 6. Acceptance

- Golden set has unique IDs and a guard/domain split.
- Metrics tests cover route, citation, keyword, and safety failures.
- Fixture mode passes 27/27 deterministically.
- Live mode passes 27/27 on the current theory index.
- The live report exposes the deterministic-fallback count (2/21 theory answers on the baseline).
- Full suite, tsc, lint, build pass.
