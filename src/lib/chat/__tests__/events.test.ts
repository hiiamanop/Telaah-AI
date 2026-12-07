import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/storage/redis", () => ({
  getRedisReady: async () => null,
}));

import {
  activeChatEventListeners,
  publishChatEvent,
  subscribeChatEvents,
} from "../events";

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

describe("chat event bus", () => {
  it("delivers events only to the owner", async () => {
    const ownerEvents: string[] = [];
    const otherEvents: string[] = [];
    cleanups.push(
      subscribeChatEvents("owner-a", (event) => ownerEvents.push(event.type)),
      subscribeChatEvents("owner-b", (event) => otherEvents.push(event.type))
    );

    await publishChatEvent("owner-a", {
      type: "session_deleted",
      sessionId: "chat_1",
    });

    expect(ownerEvents).toEqual(["session_deleted"]);
    expect(otherEvents).toEqual([]);
    expect(activeChatEventListeners("owner-a")).toBe(1);
  });

  it("removes listeners when the stream closes", () => {
    const cleanup = subscribeChatEvents("owner-a", () => undefined);
    expect(activeChatEventListeners("owner-a")).toBe(1);
    cleanup();
    expect(activeChatEventListeners("owner-a")).toBe(0);
  });
});
