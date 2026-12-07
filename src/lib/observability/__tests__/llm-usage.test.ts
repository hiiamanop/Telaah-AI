import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/storage/redis", () => ({
  getRedisReady: async () => null,
}));

import {
  clearLlmUsageMemory,
  getLlmUsageSummary,
  recordLlmUsage,
} from "../llm-usage";

beforeEach(() => {
  clearLlmUsageMemory();
  vi.stubEnv("LLM_INPUT_PRICE_PER_M", "1");
  vi.stubEnv("LLM_OUTPUT_PRICE_PER_M", "2");
});

afterEach(() => {
  vi.unstubAllEnvs();
  clearLlmUsageMemory();
});

describe("LLM usage telemetry", () => {
  it("aggregates calls, tokens, latency, and estimated cost", async () => {
    await recordLlmUsage({
      provider: "local",
      model: "qwen3.5:9b-q4_K_M",
      operation: "synthesis",
      promptTokens: 1_000_000,
      completionTokens: 500_000,
      totalTokens: 1_500_000,
      latencyMs: 1200,
    });
    await recordLlmUsage({
      provider: "local",
      model: "qwen3.5:9b-q4_K_M",
      operation: "qa",
      promptTokens: 500_000,
      completionTokens: 500_000,
      totalTokens: 1_000_000,
      latencyMs: 800,
    });

    const summary = await getLlmUsageSummary(1);
    expect(summary.totals.calls).toBe(2);
    expect(summary.totals.promptTokens).toBe(1_500_000);
    expect(summary.totals.completionTokens).toBe(1_000_000);
    expect(summary.totals.totalTokens).toBe(2_500_000);
    expect(summary.totals.avgLatencyMs).toBe(1000);
    // 1.5M prompt * $1/M + 1M completion * $2/M = $3.5
    expect(summary.totals.costUsd).toBe(3.5);
    expect(summary.byModel[0].model).toBe("qwen3.5:9b-q4_K_M");
    expect(summary.byOperation.map((row) => row.operation).sort()).toEqual([
      "qa",
      "synthesis",
    ]);
    expect(summary.recent).toHaveLength(2);
  });

  it("keeps the event list bounded", async () => {
    for (let index = 0; index < 510; index += 1) {
      await recordLlmUsage({
        provider: "local",
        model: "qwen3:8b",
        operation: "qa",
        promptTokens: 1,
        completionTokens: 1,
        totalTokens: 2,
        latencyMs: 10,
      });
    }
    const summary = await getLlmUsageSummary(1);
    expect(summary.recent.length).toBeLessThanOrEqual(50);
    expect(summary.totals.calls).toBe(500);
  });
});
