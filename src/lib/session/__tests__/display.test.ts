import { describe, expect, it } from "vitest";
import {
  MAX_DISPLAY_IMAGE_CHARS,
  MAX_DISPLAY_IMAGES,
  MAX_DISPLAY_TEXT,
  sanitizeDisplayMessages,
} from "../display";

function image(size = 20): string {
  return `data:image/png;base64,${"A".repeat(size)}`;
}

function message(overrides: Record<string, unknown> = {}) {
  return {
    id: "m1",
    sender: "assistant",
    text: "Halo",
    timestamp: "13:55",
    ...overrides,
  };
}

describe("sanitizeDisplayMessages", () => {
  it("keeps valid text, images, and rich cards", () => {
    const result = sanitizeDisplayMessages([
      message({
        images: [image()],
        stockCard: { symbol: "BBCA", highlights: [] },
        compareCard: { winner: "BBCA" },
        factCheckCard: { overallRisk: "low" },
        isLoading: true,
      }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.messages[0].images).toHaveLength(1);
    expect(result.messages[0].stockCard?.symbol).toBe("BBCA");
    expect(result.messages[0].compareCard?.winner).toBe("BBCA");
    expect(result.messages[0].factCheckCard?.overallRisk).toBe("low");
    expect(result.messages[0]).not.toHaveProperty("isLoading");
  });

  it("drops invalid senders and non-image attachments", () => {
    const result = sanitizeDisplayMessages([
      message({ sender: "system" }),
      message({ id: "m2", images: ["https://example.com/x.png"] }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].images).toBeUndefined();
  });

  it("drops an image above the per-image cap", () => {
    const result = sanitizeDisplayMessages([
      message({ images: [image(MAX_DISPLAY_IMAGE_CHARS + 1)] }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.messages[0].images).toBeUndefined();
  });

  it("caps messages, images, and text length", () => {
    const messages = Array.from({ length: 25 }, (_, index) =>
      message({
        id: `m${index}`,
        text: "x".repeat(MAX_DISPLAY_TEXT + 100),
        images: Array.from({ length: 6 }, () => image()),
      })
    );
    const result = sanitizeDisplayMessages(messages);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.messages).toHaveLength(20);
    expect(result.messages[0].text).toHaveLength(MAX_DISPLAY_TEXT);
    expect(result.messages[0].images).toHaveLength(MAX_DISPLAY_IMAGES);
  });

  it("drops an oversized rich field but keeps the message", () => {
    const result = sanitizeDisplayMessages([
      message({ stockCard: { payload: "x".repeat(400_001) } }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].stockCard).toBeUndefined();
  });

  it("rejects a payload above the total size cap", () => {
    const messages = Array.from({ length: 20 }, (_, index) =>
      message({
        id: `m${index}`,
        stockCard: { payload: "x".repeat(150_000) },
      })
    );
    expect(sanitizeDisplayMessages(messages)).toEqual({
      ok: false,
      reason: "too_large",
    });
  });

  it("rejects a non-array payload", () => {
    expect(sanitizeDisplayMessages({ messages: [] })).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});
