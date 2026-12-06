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
  cacheSetManyIfAbsent: async (
    writes: Array<{ key: string; value: unknown }>
  ) => {
    if (writes.length === 0 || memoryCache.has(writes[0].key)) return false;
    for (const write of writes) memoryCache.set(write.key, write.value);
    return true;
  },
  cacheCompareAndSetAndDelete: async (
    baseKey: string,
    expected: unknown,
    writes: Array<{ key: string; value: unknown }>
  ) => {
    if (casState.conflicts > 0) {
      casState.conflicts -= 1;
      return "conflict";
    }
            const current = memoryCache.get(baseKey);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    memoryCache.delete(baseKey);
    for (const write of writes) memoryCache.set(write.key, write.value);
    return "ok";
  },
  cacheCompareAndSetMany: async (
    baseKey: string,
    expected: unknown,
    writes: Array<{ key: string; value: unknown }>
  ) => {
    if (casState.conflicts > 0) {
      casState.conflicts -= 1;
      return "conflict";
    }
        const current = memoryCache.get(baseKey);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    for (const write of writes) memoryCache.set(write.key, write.value);
    return "ok";
  },
}));

import type { SessionContext } from "../types";
import {
  MAX_SESSION_INDEX_ENTRIES,
  SessionConflictError,
  appendSessionMessages,
  applyActiveSymbol,
  createSession,
  deleteAllSessions,
  deleteSession,
  getSession,
  listSessionSummaries,
  newOwnerId,
  newSessionId,
  resetSession,
  saveSession,
} from "../store";

const OWNER = "11111111-1111-4111-8111-111111111111";
const SESSION = "chat_1001";
const INDEX_OWNER = "33333333-3333-4333-8333-333333333333";
const INDEX_SESSIONS = ["chat_index_1", "chat_index_2"];

beforeEach(async () => {
  casState.conflicts = 0;
  await deleteSession(OWNER, SESSION);
  await Promise.all(
    INDEX_SESSIONS.map((id) => deleteSession(INDEX_OWNER, id))
  );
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

  it("clears display messages on a real symbol change", async () => {
    const created = await createSession(OWNER, SESSION);
    const withDisplay = await saveSession({
      ...created,
      activeSymbol: "BBCA",
      displayMessages: [
        {
          id: "m1",
          sender: "assistant",
          text: "Ringkasan",
          timestamp: "13:55",
          stockCard: { symbol: "BBCA" },
        },
      ],
    });
    expect(withDisplay.displayMessages).toHaveLength(1);

    const reset = await resetSession(OWNER, SESSION, "BBRI");
    expect(reset.displayMessages).toEqual([]);
  });

  it("does not clear messages when applying the same active symbol", async () => {
    const created = await createSession(OWNER, SESSION);
    const populated = {
      ...created,
      activeSymbol: "BBCA",
      summary: "ringkasan",
      claims: ["klaim"],
      displayEpoch: 2,
      displayMessages: [
        {
          id: "d1",
          sender: "assistant" as const,
          text: "Kartu",
          timestamp: "13:55",
        },
      ],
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
    expect(unchanged.displayMessages).toEqual(populated.displayMessages);
    expect(unchanged.displayEpoch).toBe(2);
    expect(unchanged.summary).toBe("ringkasan");
    expect(unchanged.claims).toEqual(["klaim"]);

    const changed = applyActiveSymbol(populated, "BBRI");
    expect(changed.activeSymbol).toBe("BBRI");
    expect(changed.messages).toEqual(populated.messages);
    expect(changed.displayMessages).toEqual(populated.displayMessages);
    expect(changed.displayEpoch).toBe(2);
    expect(changed.summary).toBe("");
    expect(changed.claims).toEqual([]);
    expect(changed.activeReportId).toBeNull();
  });

  it("does not index undiscoverable sessions", async () => {
    await createSession(INDEX_OWNER, "chat_hidden", {
      discoverable: false,
    });
    await appendSessionMessages(INDEX_OWNER, "chat_hidden", [
      { role: "user", text: "Tool run", at: "2026-12-06T00:00:00.000Z" },
    ]);

    expect(await listSessionSummaries(INDEX_OWNER)).toEqual([]);
    const index = memoryCache.get(`session-index:${INDEX_OWNER}`) as
      | { ids: string[] }
      | undefined;
    expect(index?.ids ?? []).not.toContain("chat_hidden");

    await deleteSession(INDEX_OWNER, "chat_hidden");
  });

  it("lists newest-first summaries with a derived title", async () => {
    await createSession(INDEX_OWNER, INDEX_SESSIONS[0]);
    await appendSessionMessages(INDEX_OWNER, INDEX_SESSIONS[0], [
      { role: "user", text: "Pertanyaan pertama", at: "2026-12-06T00:00:00.000Z" },
    ]);
    await createSession(INDEX_OWNER, INDEX_SESSIONS[1]);
    await appendSessionMessages(INDEX_OWNER, INDEX_SESSIONS[0], [
      { role: "assistant", text: "Jawaban", at: "2026-12-06T00:01:00.000Z" },
    ]);

    const index = memoryCache.get(
      `session-index:${INDEX_OWNER}`
    ) as { ids: string[] };
    expect(index.ids).toEqual([INDEX_SESSIONS[0], INDEX_SESSIONS[1]]);

    const summaries = await listSessionSummaries(INDEX_OWNER);
    expect(summaries.map((summary) => summary.id)).toEqual([
      INDEX_SESSIONS[0],
      INDEX_SESSIONS[1],
    ]);
    expect(
      summaries.find((summary) => summary.id === INDEX_SESSIONS[0])?.title
    ).toBe("Pertanyaan pertama");
  });

  it("isolates the session index by owner", async () => {
    await createSession(INDEX_OWNER, "chat_index_shared");
    await createSession(OWNER, "chat_index_shared");

    expect(
      (await listSessionSummaries(INDEX_OWNER)).map((summary) => summary.id)
    ).toEqual(["chat_index_shared"]);
    expect(
      (await listSessionSummaries(OWNER)).map((summary) => summary.id)
    ).toEqual(["chat_index_shared"]);

    await deleteSession(INDEX_OWNER, "chat_index_shared");
    await deleteSession(OWNER, "chat_index_shared");
  });

  it("removes deleted sessions from the index", async () => {
    await createSession(INDEX_OWNER, INDEX_SESSIONS[0]);
    await createSession(INDEX_OWNER, INDEX_SESSIONS[1]);
    await deleteSession(INDEX_OWNER, INDEX_SESSIONS[0]);

    const index = memoryCache.get(
      `session-index:${INDEX_OWNER}`
    ) as { ids: string[] };
    expect(index.ids).toEqual([INDEX_SESSIONS[1]]);

    const summaries = await listSessionSummaries(INDEX_OWNER);
    expect(summaries.map((summary) => summary.id)).toEqual([
      INDEX_SESSIONS[1],
    ]);
  });

  it("deletes all sessions for one owner without touching another", async () => {
    const otherOwner = "77777777-7777-4777-8777-777777777777";
    await createSession(INDEX_OWNER, INDEX_SESSIONS[0]);
    await createSession(INDEX_OWNER, INDEX_SESSIONS[1]);
    await createSession(otherOwner, "chat_other");

    const ids = await deleteAllSessions(INDEX_OWNER);
    expect(ids.sort()).toEqual([...INDEX_SESSIONS].sort());
    expect(await listSessionSummaries(INDEX_OWNER)).toEqual([]);
    expect(await getSession(otherOwner, "chat_other")).not.toBeNull();

    await deleteSession(otherOwner, "chat_other");
  });

  it("caps the index at the configured maximum", async () => {
    const capOwner = "44444444-4444-4444-8444-444444444444";
    for (let index = 0; index <= MAX_SESSION_INDEX_ENTRIES; index += 1) {
      await createSession(capOwner, `chat_cap_${index}`);
    }

    const index = memoryCache.get(`session-index:${capOwner}`) as {
      ids: string[];
    };
    expect(index.ids).toHaveLength(MAX_SESSION_INDEX_ENTRIES);
    expect(index.ids[0]).toBe(`chat_cap_${MAX_SESSION_INDEX_ENTRIES}`);
    expect(index.ids).not.toContain("chat_cap_0");

    const summaries = await listSessionSummaries(capOwner);
    expect(summaries).toHaveLength(MAX_SESSION_INDEX_ENTRIES);
    expect(summaries[0].id).toBe(`chat_cap_${MAX_SESSION_INDEX_ENTRIES}`);
    expect(summaries.some((summary) => summary.id === "chat_cap_0")).toBe(
      false
    );
  });

  it("deletes only the requested owner/session pair", async () => {
    await createSession(OWNER, SESSION);
    await createSession(OWNER, "chat_1002");
    await deleteSession(OWNER, SESSION);
    expect(await getSession(OWNER, SESSION)).toBeNull();
    expect(await getSession(OWNER, "chat_1002")).not.toBeNull();
  });

  it("stores metadata, messages, and display under separate keys", async () => {
    await createSession(OWNER, SESSION);
    await appendSessionMessages(OWNER, SESSION, [
      { role: "user", text: "Halo", at: "2026-12-06T00:00:00.000Z" },
    ]);

    const meta = memoryCache.get(`session:meta:${OWNER}:${SESSION}`) as
      | { title: string; messages?: unknown }
      | undefined;
    expect(meta?.title).toBe("Halo");
    expect(meta).not.toHaveProperty("messages");

    const messages = memoryCache.get(
      `session:messages:${OWNER}:${SESSION}`
    ) as Array<{ text: string }>;
    expect(messages.map((message) => message.text)).toEqual(["Halo"]);
    expect(Array.isArray(memoryCache.get(`session:display:${OWNER}:${SESSION}`))).toBe(
      true
    );
    expect(memoryCache.has(`session:${OWNER}:${SESSION}`)).toBe(false);

    const [summary] = await listSessionSummaries(OWNER);
    expect(summary).not.toHaveProperty("messages");
    expect(summary).not.toHaveProperty("displayMessages");
    expect(summary.title).toBe("Halo");
  });

  it("migrates a legacy single-key session on first read", async () => {
    const legacy: SessionContext = {
      id: SESSION,
      ownerId: OWNER,
      activeSymbol: "BBCA",
      activeReportId: null,
      summary: "",
      title: "",
      messages: [
        {
          role: "user",
          text: "Legacy question",
          at: "2026-12-06T00:00:00.000Z",
        },
      ],
      displayMessages: [
        {
          id: "d1",
          sender: "assistant",
          text: "Kartu",
          timestamp: "13:55",
        },
      ],
      displayEpoch: 2,
      claims: [],
      preferences: {},
      discoverable: true,
      version: 4,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    memoryCache.set(`session:${OWNER}:${SESSION}`, legacy);
    memoryCache.set(`session-index:${OWNER}`, { ids: [SESSION] });

    const [summary] = await listSessionSummaries(OWNER);
    expect(summary.title).toBe("Legacy question");
    expect(summary).not.toHaveProperty("messages");

    const loaded = await getSession(OWNER, SESSION);
    expect(loaded?.messages.map((message) => message.text)).toEqual([
      "Legacy question",
    ]);
    expect(loaded?.displayMessages).toHaveLength(1);
    expect(loaded?.displayEpoch).toBe(2);
    expect(loaded?.version).toBe(4);
    expect(memoryCache.has(`session:${OWNER}:${SESSION}`)).toBe(false);
    expect(memoryCache.has(`session:meta:${OWNER}:${SESSION}`)).toBe(true);
  });

  it("migrates a legacy session concurrently without losing it", async () => {
    const legacy: SessionContext = {
      id: SESSION,
      ownerId: OWNER,
      activeSymbol: "BBCA",
      activeReportId: null,
      summary: "",
      title: "Legacy race",
      messages: [
        {
          role: "user",
          text: "Race question",
          at: "2026-12-06T00:00:00.000Z",
        },
      ],
      displayMessages: [],
      displayEpoch: 0,
      claims: [],
      preferences: {},
      discoverable: true,
      version: 7,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    memoryCache.set(`session:${OWNER}:${SESSION}`, legacy);
    memoryCache.set(`session-index:${OWNER}`, { ids: [SESSION] });

    const [first, second] = await Promise.all([
      getSession(OWNER, SESSION),
      getSession(OWNER, SESSION),
    ]);
    expect(first?.messages[0]?.text).toBe("Race question");
    expect(second?.messages[0]?.text).toBe("Race question");
    expect(second?.version).toBe(7);
    expect(memoryCache.has(`session:${OWNER}:${SESSION}`)).toBe(false);

    const meta = memoryCache.get(`session:meta:${OWNER}:${SESSION}`) as {
      version: number;
    };
    expect(meta.version).toBe(7);
  });

  it("hides expired index entries without reading session content", async () => {
    await createSession(OWNER, SESSION);
    const index = memoryCache.get(`session-index:${OWNER}`) as {
      entries: Record<string, { expiresAt: string }>;
    };
    index.entries[SESSION].expiresAt = new Date(Date.now() - 1_000).toISOString();
    memoryCache.set(`session-index:${OWNER}`, index);

    expect(
      (await listSessionSummaries(OWNER)).some(
        (summary) => summary.id === SESSION
      )
    ).toBe(false);
  });

  it("generates non-empty unique IDs", () => {
    expect(newOwnerId()).not.toBe(newOwnerId());
    expect(newSessionId()).not.toBe(newSessionId());
  });
});
