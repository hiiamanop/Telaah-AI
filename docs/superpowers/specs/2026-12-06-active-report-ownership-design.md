# Active Report Ownership Design Spec

**Date:** 2026-12-06  
**Status:** Slice spec under the full architecture spec  
**Parent spec:** `docs/superpowers/specs/2026-12-06-telaah-ai-full-architecture-spec.md`  
**Master plan:** `docs/superpowers/plans/2026-12-06-telaah-ai-master-plan.md`

## 1. Goal

Make the server session the authority for the active issuer report, so `/api/qa` does not depend on the browser sending a full report on every request.

## 2. Scope

In scope:

- store the active report when `/api/analyze` produces a report;
- bind it to owner + conversation session;
- load it from the session in `/api/qa`;
- accept a client report only as a compatibility fallback when the session has no report;
- have the UI send `sessionId` to `/api/analyze`;
- validate owner/session isolation.

Out of scope:

- session-scoped analysis report cache;
- optimistic CAS/concurrent writes;
- multi-user authentication;
- mixed theory+issuer facts;
- full removal of client report from the UI payload.

## 3. Session contract

`SessionContext` gains:

```ts
activeReportId: string | null;
```

The report itself is stored separately from the session record:

```text
session-report:{ownerId}:{sessionId}
```

The value is a `CompanyIntelligenceReport`, TTL 7 days. `activeReportId` is a deterministic hash of symbol + data version + report identity.

## 4. Request lifecycle

### `/api/analyze`

1. Read signed owner cookie; create owner if absent.
2. Validate optional `sessionId`.
3. Run analysis.
4. On a report result:
   - load/create session;
   - if symbol changed, reset issuer-specific session state;
   - store report under the owner/session report key;
   - set `activeSymbol` and `activeReportId`;
   - set owner cookie on the response.
5. Message/confirmation/error responses are unchanged for this slice.

### `/api/qa`

1. Read owner cookie/sessionId.
2. Injection/advice guards.
3. Load active report from the session report store.
4. Resolve report with normalized symbols:
   - session report if present, valid, and same symbol as the client report;
   - client report if the session has no report or the client explicitly switches symbol;
   - otherwise reject with 400.
5. If a client report is used for an explicit switch/compatibility fallback, store it and bind it to the session.
6. Symbol change resets issuer-specific history and rebinds the report.
7. An orphaned report without a matching `activeReportId` is ignored and deleted.
7. Continue theory/report path as before.

## 5. Isolation and safety

- Report key includes owner and session.
- Another owner cannot read or overwrite the active report.
- A report from a different symbol requires an explicit symbol switch and session reset.
- No report body is written to global Qdrant by this slice.
- Session store failure fails closed.
- Do not log report payloads or secrets.

## 6. Failure behavior

| Condition | Behavior |
|---|---|
| Session report missing | Use validated client report as compatibility fallback |
| Session report + client report same symbol | Session report wins |
| Client report different symbol | Explicit switch: reset and store new report |
| Session store unavailable | Fail closed |
| Invalid/missing report | 400 |
| Report cache write failure | Keep report in response; add a limitation/observability signal |

## 7. Acceptance criteria

- `/api/analyze` report result creates a session report and sets `activeReportId`.
- `/api/qa` succeeds without a client `report` when the session has one.
- `/api/qa` does not use another owner's report.
- Symbol switch resets session history and binds the new report.
- Client report remains a compatibility fallback only.
- Tests, typecheck, lint, and build pass.
