import { describe, expect, it, vi } from "vitest";

vi.mock("../redis", () => ({
  getRedisReady: async () => null,
}));

import { deleteReport, getReport, putReport } from "../report-store";
import type { CompanyIntelligenceReport } from "@/lib/agent/types";

function report(id: string): CompanyIntelligenceReport {
  return {
    id,
    symbol: "BBCA",
    companyName: "Bank Central Asia",
    userPrompt: "test",
    mode: "quick",
    intent: "company_overview",
    generatedAt: new Date().toISOString(),
    dataAsOf: "2026-12-07",
    directAnswer: "test",
    executiveSummary: "test",
    claims: [],
    financials: {} as any,
    flowLens: {} as any,
    technical: {} as any,
    events: { status: "unavailable", actions: [], filings: [], news: [], suspensions: [] },
    dataSource: "open-market",
    dataVersion: 10,
    dataLimitations: [],
    openQuestions: [],
    limitations: [],
    evidenceRecords: [],
    creditsConsumed: 0,
    toolCallTrace: [],
  };
}

describe("report store", () => {
  it("stores and returns a report by its server id", async () => {
    const value = report("rep_00000000-0000-4000-8000-000000000001");
    await putReport("own_test", value);
    const loaded = await getReport("own_test", value.id);
    expect(loaded?.id).toBe(value.id);
    expect(loaded?.symbol).toBe("BBCA");
  });

  it("does not return a missing or deleted report", async () => {
    const value = report("rep_00000000-0000-4000-8000-000000000002");
    await putReport("own_test", value);
    await deleteReport("own_test", value.id);
    expect(await getReport("own_test", value.id)).toBeNull();
  });
});
