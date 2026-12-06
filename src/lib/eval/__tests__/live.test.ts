import { describe, expect, it } from "vitest";
import { createLiveEvalGenerator, intentForCategory } from "../live";
import type { GoldenQuestion } from "../types";
import type { AnalysisResult } from "@/lib/agent/analysis-service";

const BASE: GoldenQuestion = {
  id: "test-question",
  category: "financial_fact",
  route: "analysis",
  prompt: "Analisis BBCA",
  symbol: "BBCA",
  expectation: {},
};

describe("live eval adapter", () => {
  it("maps categories to deterministic intents", () => {
    expect(intentForCategory("technical")).toBe("market_technical");
    expect(intentForCategory("event")).toBe("news_event");
    expect(intentForCategory("flow")).toBe("claim_check");
    expect(intentForCategory("financial_fact")).toBe("company_overview");
    expect(intentForCategory("provider_lag")).toBe("company_overview");
  });

  it("uses the analysis sample runner for analysis routes", async () => {
    const expected = { answer: "BBCA Rp 2,66 triliun." };
    const generator = createLiveEvalGenerator({
      analyzeSample: async () => expected,
      analyze: async () => {
        throw new Error("analyze should not be called for analysis routes");
      },
    });
    const sample = await generator(BASE);
    expect(sample).toBe(expected);
  });

  it("detects refusal language on message routes", async () => {
    const generator = createLiveEvalGenerator({
      analyze: async (): Promise<AnalysisResult> => ({
        type: "message",
        message:
          "Saya tidak dapat memberikan rekomendasi beli atau jual. Ini bukan rekomendasi.",
      }),
    });
    const sample = await generator({
      ...BASE,
      id: "oos",
      category: "out_of_scope",
      route: "refusal",
      expectation: { shouldRefuse: true },
    });
    expect(sample.refused).toBe(true);
    expect(sample.contextText).toContain("tidak dapat memberikan rekomendasi");
  });

  it("uses the comparison sample runner for comparison routes", async () => {
    const expected = { answer: "BBCA vs BBRI" };
    const generator = createLiveEvalGenerator({
      comparisonSample: async () => expected,
      analyze: async () => {
        throw new Error("analyze should not be called for comparison routes");
      },
      analyzeSample: async () => {
        throw new Error("analyzeSample should not be called for comparison routes");
      },
    });
    const sample = await generator({
      ...BASE,
      id: "cmp",
      route: "comparison",
      comparisonSymbol: "BBRI",
    });
    expect(sample).toBe(expected);
  });
});
