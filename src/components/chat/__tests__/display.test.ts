import { describe, expect, it } from "vitest";
import type { DisplayMessage } from "@/lib/session/types";
import {
  fromDisplayMessages,
  hasRichDisplay,
  shouldUseServerDisplay,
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

  it("uses the server display when it is longer", () => {
    expect(
      shouldUseServerDisplay(
        fromDisplayMessages([display(), display({ id: "m2" })]),
        [message()]
      )
    ).toBe(true);
  });

  it("uses the server display for equal-length text-only history", () => {
    expect(
      shouldUseServerDisplay(fromDisplayMessages([display()]), [message()])
    ).toBe(true);
  });

  it("keeps equal-length local rich history", () => {
    expect(
      shouldUseServerDisplay(
        fromDisplayMessages([display()]),
        [message({ stockCard: { highlights: [] } as any })]
      )
    ).toBe(false);
  });

  it("ignores an empty server display", () => {
    expect(shouldUseServerDisplay([], [message()])).toBe(false);
  });
});
