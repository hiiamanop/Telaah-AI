import { describe, expect, it } from "vitest";
import type { DisplayMessage } from "@/lib/session/types";
import {
  fromDisplayMessages,
  hasRichDisplay,
  mergeDisplayOverlay,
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
});
