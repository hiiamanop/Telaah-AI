# Context Engine Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a server-owned session context foundation so chat history, active symbol, and cache ownership can be isolated per browser owner and per conversation.

**Architecture:** A signed owner cookie identifies the browser. A conversation key identifies one chat inside that browser. Session state lives in a small `src/lib/session` store backed by the existing Redis/memory cache adapter. The QA route loads the conversation from the server instead of trusting client-supplied history as the source of truth. The first slice covers session state and QA history isolation; analysis-report cache scoping is a follow-up slice.

**Tech Stack:** TypeScript, Next.js 14 route handlers, `ioredis` through the existing cache adapter, `node:crypto`, Vitest.

**Spec:** `docs/ARCHITECTURE.md`

## Global Constraints

- No new dependencies.
- Use the `@/*` import alias.
- Keep API routes thin; session logic belongs in `src/lib/session`.
- Reuse `cacheGet`, `cacheSet`, `cacheDel`, and `hashKey` from `src/lib/storage/json-cache.ts`; do not create a second Redis client.
- Treat the owner cookie and client conversation IDs as untrusted input.
- Never commit secrets. `SESSION_SECRET` is read from the environment.
- Session TTL: 7 days.
- Max persisted messages per session: 20.
- Tests use Vitest and must run without a live Redis.
- Do not change the report cache or `/api/analyze` in this slice.

## Review Focus

These are the failure modes most likely to bite:

1. A forged owner cookie must not grant access to an existing session.
2. Two conversations with the same owner cookie must not share history.
3. Two browsers with the same conversation ID must not share history.
4. Switching the active symbol must clear issuer-specific history.
5. A new conversation must start with no history and no active symbol.
6. If Redis is unavailable, the in-memory fallback must still isolate sessions.
7. Client-supplied `history` must not overwrite an existing server session.

Each of these gets a test in the task that owns the behavior.

---

### Task 1: Session contract and store

**Files:**
- Create: `src/lib/session/types.ts`
- Create: `src/lib/session/store.ts`
- Test: `src/lib/session/__tests__/store.test.ts`

**Interfaces:**
- Consumes: `cacheGet`, `cacheSet`, `cacheDel` from `src/lib/storage/json-cache.ts`.
- Produces:
  - `SessionMessage`
  - `SessionContext`
  - `newOwnerId(): string`
  - `newSessionId(): string`
  - `createSession(ownerId: string, sessionId?: string): Promise<SessionContext>`
  - `getSession(ownerId: string, sessionId: string): Promise<SessionContext | null>`
  - `saveSession(session: SessionContext): Promise<SessionContext>`
  - `appendSessionMessages(ownerId: string, sessionId: string, messages: SessionMessage[]): Promise<SessionContext | null>`
  - `resetSession(ownerId: string, sessionId: string, activeSymbol: string): Promise<SessionContext>`
  - `deleteSession(ownerId: string, sessionId: string): Promise<void>`

- [ ] **Step 1: Write the failing store tests**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import {
  appendSessionMessages,
  createSession,
  deleteSession,
  getSession,
  newOwnerId,
  newSessionId,
  resetSession,
} from "../store";

const OWNER = "11111111-1111-4111-8111-111111111111";
const SESSION = "chat_1001";

beforeEach(async () => {
  await deleteSession(OWNER, SESSION);
});

describe("session store", () => {
  it("creates an empty session with an owner and version", async () => {
    const session = await createSession(OWNER, SESSION);
    expect(session.ownerId).toBe(OWNER);
    expect(session.id).toBe(SESSION);
    expect(session.messages).toEqual([]);
    expect(session.activeSymbol).toBeNull();
    expect(session.version).toBe(1);
  });

  it("appends messages and increments the version", async () => {
    await createSession(OWNER, SESSION);
    const first = await appendSessionMessages(OWNER, SESSION, [
      { role: "user", text: "Halo", at: "2026-12-06T00:00:00.000Z" },
    ]);
    const second = await appendSessionMessages(OWNER, SESSION, [
      { role: "assistant", text: "Hai", at: "2026-12-06T00:00:01.000Z" },
    ]);
    expect(first?.version).toBe(2);
    expect(second?.messages.map((m) => m.text)).toEqual(["Halo", "Hai"]);
    expect(second?.version).toBe(3);
  });

  it("does not leak a session across owners", async () => {
    await createSession(OWNER, SESSION);
    const otherOwner = "22222222-2222-4222-8222-222222222222";
    expect(await getSession(otherOwner, SESSION)).toBeNull();
  });

  it("resets issuer-specific state on symbol change", async () => {
    await createSession(OWNER, SESSION);
    await appendSessionMessages(OWNER, SESSION, [
      { role: "user", text: "Analisis BBCA", at: "2026-12-06T00:00:00.000Z" },
    ]);
    const reset = await resetSession(OWNER, SESSION, "BBRI");
    expect(reset.activeSymbol).toBe("BBRI");
    expect(reset.messages).toEqual([]);
    expect(reset.summary).toBe("");
  });

  it("deletes only the requested owner/session pair", async () => {
    await createSession(OWNER, SESSION);
    await createSession(OWNER, "chat_1002");
    await deleteSession(OWNER, SESSION);
    expect(await getSession(OWNER, SESSION)).toBeNull();
    expect(await getSession(OWNER, "chat_1002")).not.toBeNull();
  });

  it("generates non-empty unique IDs", () => {
    expect(newOwnerId()).not.toBe(newOwnerId());
    expect(newSessionId()).not.toBe(newSessionId());
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/session/__tests__/store.test.ts`

Expected: FAIL because `src/lib/session/store.ts` does not exist.

- [ ] **Step 3: Implement the session types and store**

Create `src/lib/session/types.ts`:

```ts
export type SessionRole = "user" | "assistant";

export interface SessionMessage {
  role: SessionRole;
  text: string;
  at: string;
}

export interface SessionContext {
  id: string;
  ownerId: string;
  activeSymbol: string | null;
  summary: string;
  messages: SessionMessage[];
  claims: string[];
  preferences: Record<string, string>;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}
```

Create `src/lib/session/store.ts` with:

- `SESSION_TTL_SECONDS = 7 * 24 * 60 * 60`
- `MAX_SESSION_MESSAGES = 20`
- a key builder `session:{ownerId}:{sessionId}`
- `newOwnerId()` and `newSessionId()` using `randomUUID`
- `createSession` with empty defaults, version `1`, and expiry
- `getSession` that rejects mismatched owner/id and expired sessions
- `saveSession` that increments `version`, updates `updatedAt`, and resets `expiresAt`
- `appendSessionMessages` that trims to the last 20 messages
- `resetSession` that clears messages, summary, and claims while setting the active symbol
- `deleteSession` using `cacheDel`

- [ ] **Step 4: Run the store tests to verify they pass**

Run: `npx vitest run src/lib/session/__tests__/store.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/session/types.ts src/lib/session/store.ts src/lib/session/__tests__/store.test.ts
git commit -m "feat: add server-side session store"
```

---

### Task 2: Signed owner cookie

**Files:**
- Create: `src/lib/session/cookie.ts`
- Test: `src/lib/session/__tests__/cookie.test.ts`

**Interfaces:**
- Produces:
  - `SESSION_COOKIE_NAME = "telaah_owner"`
  - `SESSION_COOKIE_MAX_AGE = 7 * 24 * 60 * 60`
  - `signOwnerCookie(ownerId: string, secret?: string): string`
  - `verifyOwnerCookie(value: string | undefined, secret?: string): string | null`
  - `getOwnerId(request: { cookies: { get(name: string): { value: string } | undefined } }): string | null`
  - `setOwnerCookie(response: { cookies: { set(...args: unknown[]): unknown } }, ownerId: string): void`
  - `clearOwnerCookie(response: { cookies: { set(...args: unknown[]): unknown } }): void`

- [ ] **Step 1: Write the failing cookie tests**

```ts
import { describe, expect, it } from "vitest";
import {
  SESSION_COOKIE_NAME,
  signOwnerCookie,
  verifyOwnerCookie,
} from "../cookie";

const OWNER = "11111111-1111-4111-8111-111111111111";
const SECRET = "test-secret";

describe("owner cookie", () => {
  it("signs and verifies an owner ID", () => {
    const value = signOwnerCookie(OWNER, SECRET);
    expect(verifyOwnerCookie(value, SECRET)).toBe(OWNER);
  });

  it("rejects a tampered owner ID", () => {
    const value = signOwnerCookie(OWNER, SECRET);
    const [id, signature] = value.split(".");
    expect(verifyOwnerCookie(`${id}.${signature}x`, SECRET)).toBeNull();
  });

  it("rejects a different owner ID with the same signature", () => {
    const value = signOwnerCookie(OWNER, SECRET);
    const signature = value.split(".")[1];
    const otherOwner = "22222222-2222-4222-8222-222222222222";
    expect(verifyOwnerCookie(`${otherOwner}.${signature}`, SECRET)).toBeNull();
  });

  it("rejects malformed and missing values", () => {
    expect(verifyOwnerCookie(undefined, SECRET)).toBeNull();
    expect(verifyOwnerCookie("", SECRET)).toBeNull();
    expect(verifyOwnerCookie("not-a-signed-value", SECRET)).toBeNull();
  });

  it("uses the expected cookie name", () => {
    expect(SESSION_COOKIE_NAME).toBe("telaah_owner");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/session/__tests__/cookie.test.ts`

Expected: FAIL because `src/lib/session/cookie.ts` does not exist.

- [ ] **Step 3: Implement the cookie helpers**

Create `src/lib/session/cookie.ts`:

- HMAC-SHA256 signature over the owner ID.
- Value format: `${ownerId}.${signature}`.
- Use `timingSafeEqual` and validate the UUID shape.
- `getSessionSecret()` reads `SESSION_SECRET`; when absent in development, use one module-level random secret and warn once. In production, throw a clear error so the app cannot silently use a per-process secret.
- `getOwnerId` reads `SESSION_COOKIE_NAME` from the request.
- `setOwnerCookie` sets `httpOnly`, `sameSite: "lax"`, `secure` in production, `path: "/"`, and max age.
- `clearOwnerCookie` sets an empty value with max age `0`.

- [ ] **Step 4: Run the cookie tests to verify they pass**

Run: `npx vitest run src/lib/session/__tests__/cookie.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/session/cookie.ts src/lib/session/__tests__/cookie.test.ts
git commit -m "feat: add signed owner session cookie"
```

---

### Task 3: Session API

**Files:**
- Create: `src/app/api/sessions/current/route.ts`
- Test: `src/app/api/__tests__/sessions.test.ts`

**Interfaces:**
- Consumes: cookie helpers and store functions from Tasks 1–2.
- Produces:
  - `POST /api/sessions/current` with optional `{ sessionId }`; creates a session and sets the owner cookie.
  - `GET /api/sessions/current?sessionId=...`; returns the owner-scoped session or `{ success: true, session: null }`.
  - `DELETE /api/sessions/current?sessionId=...`; deletes the owner-scoped session.

- [ ] **Step 1: Write the failing route tests**

Use `NextRequest` from `next/server` and a signed cookie from `signOwnerCookie`. Assert:

- `POST` returns a session with a generated ID when `sessionId` is omitted.
- `GET` with the returned cookie returns the same session.
- `GET` without a cookie returns `{ success: true, session: null }`.
- Another owner cookie cannot read the first session.
- `DELETE` removes the session for that owner but not another owner's session.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/app/api/__tests__/sessions.test.ts`

Expected: FAIL because the route does not exist.

- [ ] **Step 3: Implement the route**

Keep the route thin:

- Parse and validate `sessionId` with `/^[A-Za-z0-9_-]{1,64}$/`.
- Read the owner cookie; create a new owner when needed.
- Use `createSession`, `getSession`, and `deleteSession`.
- Set or clear the owner cookie on the response.
- Return 400 for malformed `sessionId`.
- Do not return another owner's session.

- [ ] **Step 4: Run the route tests to verify they pass**

Run: `npx vitest run src/app/api/__tests__/sessions.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/sessions/current/route.ts src/app/api/__tests__/sessions.test.ts
git commit -m "feat: add current session API"
```

---

### Task 4: Integrate session history into `/api/qa`

**Files:**
- Modify: `src/app/api/qa/route.ts`
- Test: `src/app/api/__tests__/qa-session.test.ts`
- Modify: `src/app/api/__tests__/routes.test.ts` only if existing QA behavior needs adaptation.

**Interfaces:**
- Consumes: `getOwnerId`, `setOwnerCookie`, `newOwnerId`, `newSessionId`, `getSession`, `createSession`, `appendSessionMessages`, `resetSession`.
- Produces: QA response behavior with a server-owned conversation. The route still accepts the current report for this slice; active-report server ownership is a follow-up.

- [ ] **Step 1: Write the failing QA session tests**

Mock `@/lib/agent/openrouter` with a `callOpenRouter` spy that returns a fixed answer and captures the `userPrompt`. Build a valid minimal report fixture with `symbol`, `companyName`, `technical`, `financials`, `flowLens`, and `overview`.

Assert:

1. First request with owner cookie + `sessionId: "chat_1"` answers and sets the owner cookie if absent.
2. Second request with the same owner and session includes the first user question and assistant answer in the captured prompt.
3. Second conversation `sessionId: "chat_2"` with the same owner does not include `chat_1` history.
4. Another owner with the same `sessionId: "chat_1"` does not include the first owner's history.
5. A new session has no history and `activeSymbol` starts `null`.
6. Switching the report from BBCA to BBRI on the same session resets the session history and sets `activeSymbol` to `BBRI`.
7. Client-supplied `history` does not override an existing server session.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/app/api/__tests__/qa-session.test.ts`

Expected: FAIL because `/api/qa` still uses client history and does not create server sessions.

- [ ] **Step 3: Implement the route integration**

In `src/app/api/qa/route.ts`:

- Read the owner cookie or create a new owner.
- Validate `body.sessionId`; if absent, create a new session ID.
- Load the owner-scoped session; create it when missing.
- If the session has an `activeSymbol` different from `report.symbol`, call `resetSession` before building history.
- Build recent history from `session.messages`, not `body.history`, when the session already has messages.
- Seed `body.history` only when the server session is new and empty; this is compatibility for the current UI, not authority.
- Keep the existing report validation and model call.
- Append the user message and assistant answer to the session after the model call.
- Set the owner cookie on every response that has an owner.
- Clear the owner cookie when the session is deleted through the session API.
- Return the existing response shape; do not expose another session's state.

- [ ] **Step 4: Run the QA session tests to verify they pass**

Run: `npx vitest run src/app/api/__tests__/qa-session.test.ts src/app/api/__tests__/routes.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/qa/route.ts src/app/api/__tests__/qa-session.test.ts src/app/api/__tests__/routes.test.ts
git commit -m "feat: isolate QA history with server sessions"
```

---

### Task 5: Configuration, documentation, and verification

**Files:**
- Modify: `.env.example`
- Modify: `docs/ARCHITECTURE.md`
- Test: no new test file

**Interfaces:**
- Consumes: all previous tasks.
- Produces: documented `SESSION_SECRET`, updated status in the architecture document, and a full verification run.

- [ ] **Step 1: Add the environment placeholder**

Add to `.env.example`:

```env
SESSION_SECRET=replace-with-a-random-32-byte-secret
```

Do not add a real secret to the repository.

- [ ] **Step 2: Update the architecture status**

In `docs/ARCHITECTURE.md`, change the Context Engine status from planned to partial and document that server history isolation is implemented while active-report ownership and analysis-cache scoping remain follow-ups.

- [ ] **Step 3: Run the full checks**

Run:

```bash
npx vitest run src/lib/session/__tests__/store.test.ts
npx vitest run src/lib/session/__tests__/cookie.test.ts
npx vitest run src/app/api/__tests__/sessions.test.ts
npx vitest run src/app/api/__tests__/qa-session.test.ts
npx vitest run src/app/api/__tests__/routes.test.ts
npx tsc --noEmit
npm run lint
npm test
```

Expected: all tests pass, typecheck is clean, lint has no new errors.

- [ ] **Step 4: Commit**

```bash
git add .env.example docs/ARCHITECTURE.md
git commit -m "docs: document server session isolation"
```

---

## Execution Handoff

This plan implements the first slice of the architecture’s Phase 1. It intentionally does not implement:

- server-owned active-report generation;
- exact or semantic report cache scoping;
- multi-user authentication;
- UI migration from localStorage to server session APIs;
- theory RAG.

Those become the next plan after this slice is verified.
