import { describe, expect, it } from "vitest";
import { sortChatSessions } from "../session-order";
import type { ChatSession } from "../types";

function session(id: string, isPinned = false): ChatSession {
  return {
    id,
    title: id,
    date: "2026-12-06",
    messages: [],
    isPinned,
  };
}

describe("sortChatSessions", () => {
  it("preserves the newest-first array order for unpinned UUID sessions", () => {
    const input = [
      session("chat_ffffffff-ffff-4fff-8fff-ffffffffffff"),
      session("chat_00000000-0000-4000-8000-000000000000"),
      session("chat_99999999-9999-4999-8999-999999999999"),
    ];
    expect(sortChatSessions(input).map((item) => item.id)).toEqual(
      input.map((item) => item.id)
    );
  });

  it("moves pinned sessions first without reordering the rest", () => {
    const input = [
      session("chat_new"),
      session("chat_pinned", true),
      session("chat_old"),
    ];
    expect(sortChatSessions(input).map((item) => item.id)).toEqual([
      "chat_pinned",
      "chat_new",
      "chat_old",
    ]);
  });
});
