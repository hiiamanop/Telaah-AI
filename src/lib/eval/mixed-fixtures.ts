import type { CompanyIntelligenceReport } from "@/lib/agent/types";

function report(
  symbol: "BBCA" | "TLKM",
  overrides: Partial<CompanyIntelligenceReport> = {}
): CompanyIntelligenceReport {
  const bank = symbol === "BBCA";
  return {
    symbol,
    companyName: bank ? "Bank Central Asia" : "Telkom Indonesia",
    directAnswer: "Ringkasan",
    overview: {
      sector: bank ? "Keuangan" : "Infrastruktur",
      sub_sector: bank ? "Bank" : "Telekomunikasi",
      market_cap: 1_000_000_000_000,
    },
    technical: {
      lastPrice: bank ? 6100 : 2800,
      lastDate: "2026-12-05",
      dailyReturnPct: 1.2,
      sma20: bank ? 6000 : 2750,
      sma50: bank ? 5900 : 2700,
      ema5: bank ? 6050 : 2780,
      rsi14: bank ? 61.9 : 68.4,
      macd: { macdLine: 10, signalLine: 8, histogram: 2 },
      volume: {
        lastVolume: bank ? 1_200_000 : 2_000_000,
        avgVolume20: 1_000_000,
        relativeVolume: 1.1,
      },
      trendAssessment: "Bullish",
    },
    valuation: {
      current_pe: bank ? 18.5 : 14.2,
      current_pb: bank ? 4.2 : 2.1,
      current_ps: bank ? 6 : 1.8,
      last_close_price: bank ? 6100 : 2800,
      multipleBasis: "TTM",
    },
    financials: {
      status: "available",
      latestPeriodDate: "2026-09-30",
      currency: "IDR",
      unit: "Rupiah",
      latest: {
        date: "2026-09-30",
        revenue: 30_000_000_000_000,
        grossProfit: 20_000_000_000_000,
        operatingIncome: 15_000_000_000_000,
        netIncome: 12_000_000_000_000,
        grossMarginPct: 66,
        operatingMarginPct: 50,
        netMarginPct: 40,
        totalAssets: 100_000_000_000_000,
        totalDebt: 10_000_000_000_000,
        totalEquity: 50_000_000_000_000,
        cashAndEquivalents: 20_000_000_000_000,
        debtToEquity: 0.2,
        cashFlowOperating: 11_000_000_000_000,
        freeCashFlow: 8_000_000_000_000,
      },
      qoqGrowth: { revenuePct: 3, netIncomePct: 4 },
      yoyGrowth: { revenuePct: 8, netIncomePct: 10 },
      periods: [],
      solvencyHealth: {
        debtToEquityRatio: 0.2,
        hasNetCash: true,
        description: "Net cash",
      },
    },
    peerLens: {
      status: "available",
      basis: "Sektor",
      peers: [
        {
          symbol: bank ? "BBRI" : "ISAT",
          companyName: bank ? "Bank Rakyat" : "Indosat",
          marketCap: 500_000_000_000,
          pe: bank ? 12 : 11,
          pb: bank ? 2 : 1.5,
          dividendYield: 3,
        },
      ],
    },
    events: {
      status: "available",
      actions: [
        {
          date: "2026-11-19",
          action_type: "Dividen Tunai",
          description: "Dividen interim Rp 100 per saham",
        },
      ],
      filings: [],
      news: [],
      suspensions: [],
    },
    flowLens: {
      status: "available",
      coverage: "partial",
      source: "stockbit",
      startDate: "2026-11-01",
      endDate: "2026-12-05",
      totalTradingDays: 20,
      foreignFlow: {
        cumulative5d: "Rp 1,2 T",
        cumulative14d: "Rp 2,1 T",
        recentTrend: "Net buy",
      },
      topBuyers: [],
      topSellers: [],
      cohortSummary: {
        foreignNetValue: "Rp 1,2 T",
        domesticNetValue: "-Rp 0,4 T",
        institutionalNetValue: "Rp 0,8 T",
        retailNetValue: "-Rp 0,2 T",
      },
      bandarmology: null,
      limitationDisclaimer: "Agregat broker.",
    },
    documents: [
      {
        evidenceId: bank ? "doc_mixed_bbca" : "doc_mixed_tlkm",
        documentId: `idx:${symbol}`,
        chunkId: "chunk",
        symbol,
        kind: "filing",
        title: bank ? "Laporan Keuangan BBCA" : "Laporan Keuangan TLKM",
        section: "Ringkasan",
        sourceUrl: "https://www.idx.co.id",
        publishedAt: "2026-10-30T00:00:00.000Z",
        text: "Manajemen mencatat pertumbuhan kredit dan pendapatan.",
        score: 1,
      },
    ],
    evidenceRecords: [
      {
        id: "ev_mixed_technical",
        module: "technical",
        sourceEndpoint: "test",
        asOfDate: "2026-12-05",
        retrievedAt: "2026-12-06T00:00:00.000Z",
        summary: "technical",
      },
      {
        id: "ev_mixed_valuation",
        module: "valuation",
        sourceEndpoint: "test",
        asOfDate: "2026-12-05",
        retrievedAt: "2026-12-06T00:00:00.000Z",
        summary: "valuation",
      },
      {
        id: "ev_mixed_financials",
        module: "financials",
        sourceEndpoint: "test",
        asOfDate: "2026-09-30",
        retrievedAt: "2026-12-06T00:00:00.000Z",
        summary: "financials",
      },
      {
        id: "ev_mixed_flow",
        module: "flowlens",
        sourceEndpoint: "test",
        asOfDate: "2026-12-05",
        retrievedAt: "2026-12-06T00:00:00.000Z",
        summary: "flow",
      },
    ],
    ...overrides,
  } as unknown as CompanyIntelligenceReport;
}

const REPORTS: Record<"BBCA" | "TLKM", CompanyIntelligenceReport> = {
  BBCA: report("BBCA"),
  TLKM: report("TLKM"),
};

export function getMixedFixtureReport(
  symbol: "BBCA" | "TLKM"
): CompanyIntelligenceReport {
  return REPORTS[symbol];
}
