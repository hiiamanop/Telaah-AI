import { describe, expect, it } from "vitest";
import type { DisplayMessage } from "@/lib/session/types";
import {
  fromDisplayMessages,
  hasRichDisplay,
  mergeDisplayOverlay,
  selectReportTurn,
  toDisplayMessages,
} from "../display";
import type { ChatMessage } from "../types";

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    sender: "assistant",
    text: "Halo",
    timestamp: "13:55",
    ...overrides,
  };
}

function display(overrides: Partial<DisplayMessage> = {}): DisplayMessage {
  return {
    id: "m1",
    sender: "assistant",
    text: "Halo",
    timestamp: "13:55",
    ...overrides,
  };
}

describe("display mapping", () => {
  it("round-trips cards and images without isLoading", () => {
    const rich = message({
      images: ["data:image/png;base64,AAAA"],
      stockCard: {
        symbol: "BBCA",
        companyName: "Bank Central Asia",
        highlights: [{ title: "Laba", desc: "Naik" }],
      },
      isLoading: true,
    });
    const [stored] = toDisplayMessages([rich]);
    expect(stored).not.toHaveProperty("isLoading");
    const [restored] = fromDisplayMessages([stored]);
    expect(restored.images).toEqual(rich.images);
    expect(restored.stockCard?.symbol).toBe("BBCA");
  });

  it("detects rich content", () => {
    expect(hasRichDisplay([message()])).toBe(false);
    expect(hasRichDisplay([message({ stockCard: { highlights: [] } as any })])).toBe(
      true
    );
  });

  it("overlays display onto an equal-length text transcript", () => {
    const merged = mergeDisplayOverlay(
      [message(), message({ id: "m2", sender: "user" })],
      fromDisplayMessages([
        display({ stockCard: { symbol: "BBCA" } as any }),
        display({ id: "m2", sender: "user" }),
      ])
    );
    expect(merged).toHaveLength(2);
    expect(merged[0].stockCard?.symbol).toBe("BBCA");
  });

  it("drops old display turns and keeps the authoritative tail", () => {
    const merged = mergeDisplayOverlay(
      [message({ id: "new_user", sender: "user" }), message({ id: "new_bot" })],
      fromDisplayMessages([
        display({ id: "old1" }),
        display({ id: "old2", sender: "user" }),
        display({ id: "old3" }),
        display({ id: "new_user", sender: "user" }),
        display({ id: "new_bot" }),
      ])
    );
    expect(merged.map((m) => m.id)).toEqual(["new_user", "new_bot"]);
  });

  it("keeps local messages when roles do not align", () => {
    const local = [message({ id: "local", sender: "user" })];
    const merged = mergeDisplayOverlay(
      local,
      fromDisplayMessages([display({ sender: "assistant" })])
    );
    expect(merged).toBe(local);
  });

  it("uses display for a display-only session", () => {
    const merged = mergeDisplayOverlay(
      [],
      fromDisplayMessages([display()])
    );
    expect(merged).toHaveLength(1);
  });

  it("ignores an empty server display", () => {
    const local = [message()];
    expect(mergeDisplayOverlay(local, [])).toBe(local);
  });

  it("enriches only a shorter matching suffix and keeps earlier text", () => {
    const local = [
      message({ id: "old", sender: "user", text: "old question" }),
      message({ id: "old_a" }),
      message({ id: "q", sender: "user", text: "new question" }),
      message({ id: "a" }),
    ];
    const serverDisplay = fromDisplayMessages([
      display({ id: "q", sender: "user", text: "new question" }),
      display({ id: "a_rich", stockCard: { symbol: "BBRI" } as any }),
    ]);
    const merged = mergeDisplayOverlay(local, serverDisplay);
    expect(merged.map((m) => m.id)).toEqual(["old", "old_a", "q", "a_rich"]);
    expect(merged[3].stockCard?.symbol).toBe("BBRI");
  });

  it("rejects a same-role display tail with different user text", () => {
    const local = [
      message({ id: "q", sender: "user", text: "Apa margin BBCA?" }),
      message({ id: "a", text: "Margin 20%" }),
    ];
    const serverDisplay = fromDisplayMessages([
      display({ id: "jargon_user", sender: "user", text: "kamus" }),
      display({ id: "jargon_bot", text: "Jargon dibuka" }),
    ]);
    expect(mergeDisplayOverlay(local, serverDisplay)).toBe(local);
  });
});

describe("selectReportTurn", () => {
  it("keeps the transcript on a symbol reset", () => {
    const messages = [message({ id: "old" }), message({ id: "new" })];
    expect(selectReportTurn(messages, true).map((m) => m.id)).toEqual([
      "old",
      "new",
    ]);
  });

  it("keeps the full transcript without a reset", () => {
    const messages = [message({ id: "old" }), message({ id: "new" })];
    expect(selectReportTurn(messages, false)).toBe(messages);
  });

  it("returns an empty list for an empty transcript", () => {
    expect(selectReportTurn([], true)).toEqual([]);
  });
});
