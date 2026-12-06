# Image Analysis Report Ownership Design Spec

**Date:** 2026-12-06  
**Status:** Slice spec under the full architecture spec  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Make image-based `/api/analyze` responses participate in active-report ownership, matching the text path. Today image requests return a report without storing it or returning `sessionId`, so `/api/qa` cannot prefer the session report.

## 2. Scope

- Persist the final image-analysis report through `persistActiveReport`.
- Persist semantic-cache hit reports on the image path as well.
- Return `sessionId` and set the owner cookie for both paths.
- Remove the unused `getTodayWIB` import from the route.
- Add route tests for final-report and cache-hit ownership.

Out of scope:

- full UI migration to server-issued session IDs;
- removing the client report compatibility fallback;
- changes to vision extraction or synthesis;
- report blob cleanup on `409`.

## 3. Contract

All report-producing branches in `/api/analyze` must:

1. normalize the report symbol;
2. store the report under the owner/session key;
3. set `activeSymbol` and `activeReportId` through `mutateSession`;
4. return `sessionId`;
5. set the signed owner cookie.

Text path already satisfies this via `runAnalysis` + `persistActiveReport`. Image path adopts the same helper for:

- the final synthesized report;
- the early semantic-cache hit when `confirmedSymbol` is present;
- the post-classification semantic-cache hit.

Conversational/confirmation branches do not produce a report and keep their current responses.

## 4. Isolation rules

1. Image reports are scoped by the same `ownerId` and `sessionId` as text reports.
2. Symbol changes through the image path reset issuer-scoped state via `applyActiveSymbol`.
3. Cache-hit reports persist the same way as fresh reports; `fromVectorCache` metadata is preserved.
4. No client-supplied report is trusted for image ownership.
5. Session write conflicts keep the existing `409 session_conflict` mapping.

## 5. Acceptance

- Image final report is stored and returned with `sessionId`.
- Image cache-hit report is stored and returned with `sessionId`.
- Owner cookie is set for both responses.
- Existing text-path and theory tests still pass.
- Focused tests, full suite, tsc, lint, and build pass.
