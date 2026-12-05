# Postmortem 0001: The model was asked to use data it never received

- Date: 2026-12-05
- Severity: medium (answer quality and trust, no data loss)
- Status: fixed and verified by tests; live baseline pending

## Summary

The synthesis prompt instructed the model to use `valuation.current_pe`, `valuation.current_pb`, `financials.latest`, and `financials.periods`. The actual context payload used different keys and omitted valuation, peers, corporate actions, ownership, insider filings, and the full quarterly series, even though the coordinator had retrieved them.

The model was therefore asked to reason about data it could not see.

## Impact

- Answers could be less specific than the evidence allowed.
- The valuation instruction was unsatisfiable, increasing the chance of a plausible but ungrounded answer.
- Claim evidence ids were assigned heuristically by module, not taken from a real citation.
- No evaluation existed to catch the gap.

## Detection

A code audit of the report pipeline found that the inline `evidenceSummary` object was narrower than the `EvidenceCollectionResult` it was built from. The prompt references and payload keys did not match. The audit also found no test asserting which fields reach the model.

## Root cause

1. The context was an inline object, not a contract. It drifted from the retrieved modules.
2. There was no test that compared required context fields with the actual prompt payload.
3. There was no evaluation harness to measure context coverage or numeric grounding.
4. The system prompt was written against an intended schema rather than the emitted schema.

## Fix

- Added `src/lib/agent/synthesis-context.ts` with a typed `SynthesisContext` and a pure `buildSynthesisContext`.
- Included financial periods, valuation, peers, corporate actions, ownership, insider filings, news snippets, flow, technicals, segments, integrity, trading plan, and an evidence index.
- Capped long arrays to keep the prompt bounded.
- Updated the synthesis prompt to reference the real field paths.
- Added `usedEvidenceIds` and per-claim `evidenceIds` to the output contract.
- Added `verifySynthesisGrounding` to check numbers against the context and validate cited evidence ids.
- Added 37 golden questions and a guarded evaluation CLI.
- Added tests for context paths, grounding, citations, and the live adapter.

## Verification

- Typecheck passes.
- 54 test files and 234 tests pass at this point.
- Context tests assert the required dotted paths, including valuation, peers, actions, ownership, and periods.
- Evaluation dry run lists 37 questions across 12 categories.
- Live baseline is intentionally pending because it requires `OPENROUTER_API_KEY` and paid model calls.

## What went well

- The failure was found before it became a visible customer complaint.
- The fix is testable without an LLM.
- The evaluation harness now makes the gap measurable.

## What to improve

- Run the live baseline and publish the result.
- Add expected evidence ids to more golden questions.
- Surface grounding metrics in the UI evidence drawer.
- Add a human-reviewed faithfulness check for high-stakes claims.
- Add a CI guard that fails if a required context path disappears.
