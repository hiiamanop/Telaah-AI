# Context Isolation Evaluation Design Spec

**Date:** 2026-12-06  
**Status:** Context Engine evaluation slice  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Prove that sessions, reports, caches, and rich display state cannot cross owner or conversation boundaries, and that concurrent writes do not lose state.

## 2. Scope

- Add offline scenarios against the real in-process session store and cache scope helpers.
- Add live HTTP scenarios against the deployed app using separate owner cookies.
- Cover owner isolation, conversation isolation, report isolation, display isolation, symbol reset, stale display epoch, CAS, idempotent create, undiscoverable sessions, and bulk delete.
- Add `npm run eval:context` with offline and live modes.
- Write JSON/Markdown reports under `docs/portfolio/evals/latest-context-*.{json,md}`.

Out of scope:

- multi-user authentication/tenant isolation;
- browser-level UI leakage tests across two physical devices;
- full report generation in live mode (avoids model calls);
- Qdrant cross-tenant isolation in a shared cluster.

## 3. Scenario contract

```ts
interface ContextEvalScenario {
  id: string;
  category: "owner" | "session" | "cache" | "concurrency" | "display" | "lifecycle";
  description: string;
  run: () => Promise<ContextScenarioResult>;
}

interface ContextScenarioResult {
  passed: boolean;
  evidence: string[];
  failures: string[];
  latencyMs?: number;
}
```

## 4. Offline scenarios

1. **owner-session** — same session ID under two owners stays separate.
2. **conversation-isolation** — two conversations under one owner stay separate.
3. **owner-report** — report stored for one owner is unreadable by another.
4. **owner-overwrite** — creating the same session ID for another owner does not mutate the first.
5. **session-reset** — a real symbol change clears messages/display and increments `displayEpoch`.
6. **same-symbol** — applying the same symbol preserves messages/display.
7. **concurrent-append** — two concurrent message appends keep both messages.
8. **stale-write** — a stale snapshot is rejected instead of overwriting.
9. **idempotent-create** — repeated create cannot regress version/active state.
10. **undiscoverable** — tool sessions stay out of the history index.
11. **bulk-delete** — deleting one owner's sessions does not delete another's.
12. **cache-scope** — session A/B/global produce distinct cache tokens.
13. **display-epoch** — reset increments epoch; stale epoch differs.

## 5. Live HTTP scenarios

Each scenario uses separate cookie jars and the deployed base URL:

1. Create session A and B; B cannot read A's session.
2. Session list for A contains only A's conversation.
3. Display PUT for A is unreadable with B's cookie; a foreign PUT returns 404 and leaves A unchanged.
4. Display PUT with a stale `expectedEpoch` returns 409 `display_conflict` and does not persist.
5. Bulk delete for B leaves A intact.

Live mode never calls the model. It only uses session/display/delete APIs.

## 6. Metrics

- Total/passed/pass rate.
- By category.
- Total latency.
- Failures with scenario id and evidence.

## 7. Acceptance

- Offline runner passes 13/13.
- Live runner passes 5/5 against the deployed webos pod at `127.0.0.1:3000`.
- CLI prints pass counts and writes both reports.
- Full suite, tsc, lint, build pass.
- No real secrets or owner IDs are written to reports.
