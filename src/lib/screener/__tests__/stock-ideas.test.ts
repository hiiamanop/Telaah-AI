import { describe, expect, it } from "vitest";
import { scoreStockIdea } from "../stock-ideas";
import type { MarketMetricItem } from "../market-metrics";

function item(overrides: Partial<MarketMetricItem> = {}): MarketMetricItem {
  return {
    symbol: "BBCA",
    name: "PT Bank Central Asia Tbk",
    sector: "Keuangan",
    subSector: "Bank",
    marketCap: 743e12,
    lastPrice: 6050,
    dailyChangePct: 0.5,
    pe: 11.8,
    pb: 2.6,
    rsi: 52,
    trend: "Bullish",
    flow5d: 427e9,
    ...overrides,
  };
}

describe("stock idea scoring", () => {
  it("rewards cheap valuation, healthy momentum, positive flow, and size", () => {
    const strong = scoreStockIdea(item());
    const expensive = scoreStockIdea(
      item({ pe: 45, pb: 6, rsi: 82, trend: "Bearish", flow5d: -900e9 })
    );
    expect(strong).toBeGreaterThan(expensive);
    expect(strong).toBeGreaterThanOrEqual(80);
    expect(expensive).toBeLessThan(40);
  });

  it("penalizes overextended RSI and a one-day spike", () => {
    const normal = scoreStockIdea(item());
    const overextended = scoreStockIdea(item({ rsi: 85, dailyChangePct: 12 }));
    expect(overextended).toBeLessThan(normal);
  });
});
