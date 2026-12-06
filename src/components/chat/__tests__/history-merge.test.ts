import { describe, expect, it } from "vitest";
import type { SessionSummary } from "@/lib/session/types";
import {
  mergeServerSessions,
  pickHydratedActiveSession,
  removeChatSession,
  toChatMessages,
} from "../history-merge";
import type { ChatSession } from "../types";

function summary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: "chat_server",
    activeSymbol: "BBCA",
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:02:00.000Z",
    title: "Server title",
    messages: [
      { role: "user", text: "Halo", at: "2026-12-06T00:00:00.000Z" },
      {
        role: "assistant",
        text: "Hai",
        at: "2026-12-06T00:01:00.000Z",
      },
    ],
    ...overrides,
  };
}

function local(overrides: Partial<ChatSession> = {}): ChatSession {
  return {
    id: "chat_server",
    title: "Local title",
    date: "2026-12-06",
    messages: [
      {
        id: "u1",
        sender: "user",
        text: "Halo",
        timestamp: "00:00",
        stockCard: {
          symbol: "BBCA",
          companyName: "Bank Central Asia",
          highlights: [],
        },
      },
      {
        id: "b1",
        sender: "assistant",
        text: "Hai",
        timestamp: "00:01",
      },
    ],
    report: { symbol: "BBCA" } as any,
    isPinned: true,
    ...overrides,
  };
}

describe("mergeServerSessions", () => {
  it("takes the server display epoch over a stale local one", () => {
    const [merged] = mergeServerSessions(
      [summary({ displayEpoch: 2 })],
      [local({ displayEpoch: 0 })]
    );
    expect(merged.displayEpoch).toBe(2);
  });

  it("keeps rich local messages, report, and pin state", () => {
    const [merged] = mergeServerSessions([summary()], [local()]);
    expect(merged.messages[0].stockCard?.symbol).toBe("BBCA");
    expect(merged.report?.symbol).toBe("BBCA");
    expect(merged.isPinned).toBe(true);
    expect(merged.title).toBe("Local title");
  });

  it("uses the server title when the local title is still generic", () => {
    const [merged] = mergeServerSessions([summary()], [
      local({ title: "Obrolan Baru" }),
    ]);
    expect(merged.title).toBe("Server title");
  });

  it("uses a longer server transcript over a shorter local one", () => {
    const [merged] = mergeServerSessions(
      [
        summary({
          messages: [
            { role: "user", text: "one", at: "2026-12-06T00:00:00.000Z" },
            { role: "assistant", text: "two", at: "2026-12-06T00:01:00.000Z" },
            { role: "user", text: "three", at: "2026-12-06T00:02:00.000Z" },
          ],
        }),
      ],
      [local({ messages: local().messages.slice(0, 1) })]
    );
    expect(merged.messages.map((message) => message.text)).toEqual([
      "one",
      "two",
      "three",
    ]);
  });

  it("converts server-only sessions and keeps local-only sessions", () => {
    const localOnly = local({ id: "chat_local", title: "Local only" });
    const merged = mergeServerSessions([summary()], [localOnly]);
    expect(merged.map((session) => session.id)).toEqual([
      "chat_server",
      "chat_local",
    ]);
    expect(merged[0].messages[0].text).toBe("Halo");
    expect(merged[0].messages[0].stockCard).toBeUndefined();
  });
});

describe("removeChatSession", () => {
  it("removes by id from the latest list", () => {
    const sessions = [local(), local({ id: "chat_second" })];
    expect(
      removeChatSession(sessions, "chat_server").map((session) => session.id)
    ).toEqual(["chat_second"]);
  });
});

describe("pickHydratedActiveSession", () => {
  it("selects the first server session when none is active", () => {
    const sessions = [local(), local({ id: "chat_second" })];
    expect(pickHydratedActiveSession(sessions, null)?.id).toBe("chat_server");
  });

  it("keeps an existing active session", () => {
    const sessions = [local(), local({ id: "chat_second" })];
    expect(pickHydratedActiveSession(sessions, "chat_second")).toBeNull();
  });

  it("falls back to the first session when the active id is missing", () => {
    const sessions = [local()];
    expect(
      pickHydratedActiveSession(sessions, "chat_missing")?.id
    ).toBe("chat_server");
  });

  it("returns null for an empty list", () => {
    expect(pickHydratedActiveSession([], null)).toBeNull();
  });
});

describe("toChatMessages", () => {
  it("maps roles and timestamps", () => {
    const messages = toChatMessages([
      { role: "user", text: "Halo", at: "2026-12-06T00:00:00.000Z" },
    ]);
    expect(messages[0]).toMatchObject({
      sender: "user",
      text: "Halo",
    });
    expect(messages[0].timestamp).not.toBe("");
  });
});
