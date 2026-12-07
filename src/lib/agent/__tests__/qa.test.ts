import { describe, expect, it } from "vitest";
import type { CompanyIntelligenceReport } from "../types";
import { buildQaContext, buildQaPrompts } from "../qa";

const report = {
  symbol: "BBCA",
  companyName: "PT Bank Central Asia Tbk",
  overview: {
    sector: "Financials",
    sub_sector: "Banks",
    market_cap: 743_000_000_000_000,
    affiliates: [],
  },
  technical: { lastPrice: 6050 },
  valuation: { current_pe: 11.85, current_pb: 2.62 },
  financials: {
    yoyGrowth: { netIncomePct: 5.45 },
    latest: { netMarginPct: 51.92 },
  },
  flowLens: { foreignFlow: { recentTrend: "Net Inflow" } },
  peerLens: { peers: [{ symbol: "BBRI", pe: 10.2 }] },
  directAnswer: "Ringkasan BBCA.",
} as unknown as CompanyIntelligenceReport;

describe("QA prompt builder", () => {
  it("keeps the production context compact and owner-neutral", () => {
    const context = buildQaContext(report);
    expect(context.symbol).toBe("BBCA");
    expect(context.pe).toBe(11.85);
    expect(context.pb).toBe(2.62);
    expect(context.marketCap).toBe("Rp 743,00 triliun");
    expect(context.brokerFlow5d).toBe("Net Inflow");
    expect(context.peers).toEqual([{ symbol: "BBRI", pe: 10.2 }]);
  });

  it("wraps the report and question as untrusted data", () => {
    const prompts = buildQaPrompts({
      report,
      question: "Berapa PER?",
      history: [{ role: "assistant", text: "Sebelumnya." }],
      visionContext: "Gambar menunjukkan harga 6050.",
    });
    expect(prompts.systemPrompt).toContain("BBCA");
    expect(prompts.userPrompt).toContain("DATA REPORT TIDAK TEPERCAYA");
    expect(prompts.userPrompt).toContain("KONTEN VISUAL TIDAK TEPERCAYA");
    expect(prompts.userPrompt).toContain("Pertanyaan Pengguna: \"Berapa PER?\"");
    expect(prompts.userPrompt).toContain("Copilot: Sebelumnya.");
  });
});
