import { beforeEach, describe, expect, it, vi } from "vitest";

const memoryCache = vi.hoisted(() => new Map<string, unknown>());
const casState = vi.hoisted(() => ({ conflicts: 0 }));
vi.mock("@/lib/storage/json-cache", () => ({
  cacheGet: async (key: string) => memoryCache.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => {
    memoryCache.set(key, value);
  },
  cacheDel: async (key: string) => {
    memoryCache.delete(key);
  },
  cacheSetIfAbsent: async (key: string, value: unknown) => {
    if (memoryCache.has(key)) return false;
    memoryCache.set(key, value);
    return true;
  },
  cacheCompareAndSet: async (
    key: string,
    expected: unknown,
    next: unknown
  ) => {
    if (casState.conflicts > 0) {
      casState.conflicts -= 1;
      return "conflict";
    }
    const current = memoryCache.get(key);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    memoryCache.set(key, next);
    return "ok";
  },
}));

import {
  SessionConflictError,
  appendSessionMessages,
  applyActiveSymbol,
  createSession,
  deleteSession,
  getSession,
  newOwnerId,
  newSessionId,
  resetSession,
  saveSession,
} from "../store";

const OWNER = "11111111-1111-4111-8111-111111111111";
const SESSION = "chat_1001";

beforeEach(async () => {
  casState.conflicts = 0;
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

  it("keeps the existing session when create is called again", async () => {
    const created = await createSession(OWNER, SESSION);
    const updated = await saveSession({
      ...created,
      activeSymbol: "BBCA",
      activeReportId: "report-1",
    });
    const again = await createSession(OWNER, SESSION);

    expect(again.version).toBe(updated.version);
    expect(again.activeSymbol).toBe("BBCA");
    expect(again.activeReportId).toBe("report-1");
    const latest = await getSession(OWNER, SESSION);
    expect(latest?.version).toBe(updated.version);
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

  it("rejects a stale snapshot instead of overwriting a newer session", async () => {
    const created = await createSession(OWNER, SESSION);
    const stale = { ...created, summary: "stale" };
    const fresh = await saveSession({ ...created, summary: "fresh" });
    expect(fresh.version).toBe(2);

    await expect(saveSession(stale)).rejects.toBeInstanceOf(
      SessionConflictError
    );

    const latest = await getSession(OWNER, SESSION);
    expect(latest?.summary).toBe("fresh");
    expect(latest?.version).toBe(2);
  });

  it("retries concurrent message appends without losing either message", async () => {
    await createSession(OWNER, SESSION);

    await Promise.all([
      appendSessionMessages(OWNER, SESSION, [
        { role: "user", text: "first", at: "2026-12-06T00:00:00.000Z" },
      ]),
      appendSessionMessages(OWNER, SESSION, [
        { role: "assistant", text: "second", at: "2026-12-06T00:00:01.000Z" },
      ]),
    ]);

    const latest = await getSession(OWNER, SESSION);
    expect(latest?.messages.map((message) => message.text).sort()).toEqual([
      "first",
      "second",
    ]);
    expect(latest?.version).toBe(3);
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

  it("retries a symbol reset after a competing write", async () => {
    await createSession(OWNER, SESSION);
    await appendSessionMessages(OWNER, SESSION, [
      { role: "user", text: "Analisis BBCA", at: "2026-12-06T00:00:00.000Z" },
    ]);

    casState.conflicts = 1;
    const reset = await resetSession(OWNER, SESSION, "BBRI");
    expect(reset.activeSymbol).toBe("BBRI");
    expect(reset.version).toBe(3);
    expect(reset.messages).toEqual([]);
  });

  it("does not clear messages when applying the same active symbol", async () => {
    const created = await createSession(OWNER, SESSION);
    const populated = {
      ...created,
      activeSymbol: "BBCA",
      summary: "ringkasan",
      claims: ["klaim"],
      messages: [
        {
          role: "user" as const,
          text: "Halo BBCA",
          at: "2026-12-06T00:00:00.000Z",
        },
      ],
    };

    const unchanged = applyActiveSymbol(populated, "bbca");
    expect(unchanged.messages).toEqual(populated.messages);
    expect(unchanged.summary).toBe("ringkasan");
    expect(unchanged.claims).toEqual(["klaim"]);

    const changed = applyActiveSymbol(populated, "BBRI");
    expect(changed.activeSymbol).toBe("BBRI");
    expect(changed.messages).toEqual([]);
    expect(changed.summary).toBe("");
    expect(changed.claims).toEqual([]);
    expect(changed.activeReportId).toBeNull();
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
