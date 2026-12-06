import { describe, expect, it } from "vitest";
import { buildDcfFromReport, calculateDcf } from "../dcf";
import type {
  FinancialHealthAnalysis,
  NormalizedFinancialPeriod,
} from "../financials";

function period(
  date: string,
  freeCashFlow: number | null,
  sharesOutstanding: number | null = 10_000_000_000
): NormalizedFinancialPeriod {
  return {
    date,
    revenue: 100_000_000_000,
    grossProfit: null,
    operatingIncome: null,
    netIncome: null,
    grossMarginPct: null,
    operatingMarginPct: null,
    netMarginPct: null,
    totalAssets: 500_000_000_000,
    totalDebt: 100_000_000_000,
    totalEquity: 200_000_000_000,
    cashAndEquivalents: 50_000_000_000,
    debtToEquity: 0.5,
    cashFlowOperating: null,
    freeCashFlow,
    sharesOutstanding,
  };
}

function financials(
  periods: NormalizedFinancialPeriod[],
  revenueGrowthPct: number | null = 10
): FinancialHealthAnalysis {
  return {
    status: "available",
    latestPeriodDate: periods.at(-1)?.date ?? null,
    currency: "IDR",
    unit: "Rupiah",
    latest: periods.at(-1) ?? null,
    qoqGrowth: { revenuePct: null, netIncomePct: null },
    yoyGrowth: { revenuePct: revenueGrowthPct, netIncomePct: null },
    periods,
    solvencyHealth: {
      debtToEquityRatio: 0.5,
      hasNetCash: false,
      description: "",
    },
  };
}

const baseInput = {
  symbol: "ANTM",
  freeCashFlow: 100_000_000_000,
  fcfBasis: "ttm" as const,
  sharesOutstanding: 10_000_000_000,
  netDebt: 50_000_000_000,
  currentPrice: 1000,
  revenueGrowthPct: 10,
};

describe("calculateDcf", () => {
  it("computes a deterministic base intrinsic value", () => {
    const result = calculateDcf(baseInput);

    expect(result.status).toBe("available");
    expect(result.method).toBe("FCFF_DCF");
    expect(result.assumptions).toMatchObject({
      baseFreeCashFlow: 100_000_000_000,
      discountRate: 0.11,
      terminalGrowth: 0.03,
      years: 5,
      sharesOutstanding: 10_000_000_000,
      netDebt: 50_000_000_000,
    });
    expect(result.scenarios!.base.intrinsicValuePerShare).toBeCloseTo(
      166.718781476,
      6
    );
    expect(result.scenarios!.base.upsidePct).toBeCloseTo(-83.328121852, 6);
    expect(result.dataQuality).toBe("high");
  });

  it("keeps bear below base below bull", () => {
    const result = calculateDcf(baseInput);
    const { bear, base, bull } = result.scenarios!;
    expect(bear.intrinsicValuePerShare).toBeLessThan(
      base.intrinsicValuePerShare
    );
    expect(base.intrinsicValuePerShare).toBeLessThan(
      bull.intrinsicValuePerShare
    );
  });

  it("returns a 3x3 sensitivity grid", () => {
    const result = calculateDcf(baseInput);
    expect(result.sensitivity).toHaveLength(9);
    const center = result.sensitivity!.find(
      (row) => row.discountRate === 0.11 && row.terminalGrowth === 0.03
    );
    expect(center?.intrinsicValuePerShare).toBeCloseTo(
      result.scenarios!.base.intrinsicValuePerShare,
      9
    );
  });

  it("rejects banks by sector or issuer name", () => {
    const result = calculateDcf({
      ...baseInput,
      sector: "Financial Services",
      industry: "Banks—Regional",
    });
    expect(result.status).toBe("unavailable");
    expect(result.scenarios).toBeUndefined();
    expect(result.reason).toContain("bank");

    const byName = calculateDcf({
      ...baseInput,
      sector: null,
      industry: null,
      companyName: "PT Bank Central Asia Tbk",
    });
    expect(byName.status).toBe("unavailable");
    expect(byName.reason).toContain("bank");
  });

  it("does not invent a value when FCF is negative", () => {
    const result = calculateDcf({ ...baseInput, freeCashFlow: -1 });
    expect(result.status).toBe("unavailable");
    expect(result.assumptions).toBeUndefined();
  });

  it("requires shares and net debt", () => {
    expect(
      calculateDcf({ ...baseInput, sharesOutstanding: null }).reason
    ).toContain("saham");
    expect(calculateDcf({ ...baseInput, netDebt: null }).reason).toContain(
      "Net debt"
    );
  });

  it("clamps growth and flags annualized FCF", () => {
    const result = calculateDcf({
      ...baseInput,
      revenueGrowthPct: 50,
      fcfBasis: "annualized_quarter",
    });
    expect(result.assumptions!.revenueGrowthPct).toBe(25);
    expect(result.warnings.join(" ")).toContain("dibatasi");
    expect(result.warnings.join(" ")).toContain("disetahunkan");
    expect(result.dataQuality).toBe("medium");
  });

  it("omits upside when the market price is missing", () => {
    const result = calculateDcf({ ...baseInput, currentPrice: null });
    expect(result.status).toBe("available");
    expect(result.scenarios!.base.intrinsicValuePerShare).toBeGreaterThan(0);
    expect(result.scenarios!.base.upsidePct).toBeNull();
    expect(result.warnings.join(" ")).toContain("Harga pasar");
  });
});

describe("buildDcfFromReport", () => {
  const quarters = [
    period("2025-09-30", 10_000_000_000),
    period("2025-12-31", 20_000_000_000),
    period("2026-03-31", 30_000_000_000),
    period("2026-06-30", 40_000_000_000),
  ];

  it("uses trailing four-quarter FCF when available", () => {
    const result = buildDcfFromReport({
      symbol: "ANTM",
      sector: "Basic Materials",
      financials: financials(quarters),
      technical: { lastPrice: 1000 },
    });

    expect(result.status).toBe("available");
    expect(result.assumptions).toMatchObject({
      baseFreeCashFlow: 100_000_000_000,
      fcfBasis: "ttm",
      sharesOutstanding: 10_000_000_000,
      netDebt: 50_000_000_000,
      currentPrice: 1000,
      revenueGrowthPct: 10,
    });
    expect(result.asOfDate).toBe("2026-06-30");
    expect(result.dataQuality).toBe("high");
  });

  it("annualizes the latest quarter when history is incomplete", () => {
    const result = buildDcfFromReport({
      symbol: "ANTM",
      sector: "Basic Materials",
      financials: financials([period("2026-06-30", 20_000_000_000)]),
      technical: { lastPrice: 1000 },
    });

    expect(result.status).toBe("available");
    expect(result.assumptions!.fcfBasis).toBe("annualized_quarter");
    expect(result.assumptions!.baseFreeCashFlow).toBe(80_000_000_000);
    expect(result.warnings.join(" ")).toContain("disetahunkan");
  });

  it("uses the valuation close price when technical price is missing", () => {
    const result = buildDcfFromReport({
      symbol: "ANTM",
      financials: financials(quarters),
      valuation: { last_close_price: 1200 },
    });
    expect(result.assumptions!.currentPrice).toBe(1200);
  });

  it("estimates shares from market cap when no share count is reported", () => {
    const result = buildDcfFromReport({
      symbol: "ANTM",
      financials: financials(
        quarters.map((row) => ({ ...row, sharesOutstanding: null }))
      ),
      overview: { market_cap: 20_000_000_000_000 },
      technical: { lastPrice: 1000 },
    });

    expect(result.status).toBe("available");
    expect(result.assumptions!.sharesOutstanding).toBe(20_000_000_000);
    expect(result.warnings.join(" ")).toContain("market cap");
  });

  it("returns unavailable instead of inventing shares", () => {
    const result = buildDcfFromReport({
      symbol: "ANTM",
      financials: financials(
        quarters.map((row) => ({ ...row, sharesOutstanding: null }))
      ),
      technical: { lastPrice: 1000 },
    });

    expect(result.status).toBe("unavailable");
    expect(result.reason).toContain("saham");
  });

  it("returns unavailable for negative TTM FCF", () => {
    const result = buildDcfFromReport({
      symbol: "ANTM",
      financials: financials([
        period("2025-09-30", -80_000_000_000),
        period("2025-12-31", 10_000_000_000),
        period("2026-03-31", 10_000_000_000),
        period("2026-06-30", 10_000_000_000),
      ]),
      technical: { lastPrice: 1000 },
    });

    expect(result.status).toBe("unavailable");
    expect(result.reason).toContain("TTM");
  });

  it("rejects a bank report by company name", () => {
    const result = buildDcfFromReport({
      symbol: "BBCA",
      sector: null,
      industry: null,
      companyName: "PT Bank Central Asia Tbk",
      financials: financials(quarters),
      technical: { lastPrice: 9000 },
    });

    expect(result.status).toBe("unavailable");
    expect(result.reason).toContain("jasa keuangan");
  });

  it("rejects a bank report by sector", () => {
    const result = buildDcfFromReport({
      symbol: "BBCA",
      sector: "Financials",
      industry: "Banks",
      financials: financials(quarters),
      technical: { lastPrice: 1000 },
    });

    expect(result.status).toBe("unavailable");
    expect(result.scenarios).toBeUndefined();
  });
});
