import { describe, expect, it } from "vitest";
import type { EvidenceCollectionResult } from "../coordinator";
import {
  buildSynthesisContext,
  buildSynthesisUserPrompt,
} from "../synthesis-context";
import { hasPath } from "@/lib/eval/metrics";
import type {
  CommodityLensData,
  InsiderClusterAnalysis,
  InsiderTransaction,
  OwnershipData,
  ValuationData,
} from "@/lib/sectors/types";
import type { PeerLensData } from "../types";
import type { FinancialHealthAnalysis } from "@/lib/quant/financials";
import type { FlowLensAnalysis } from "@/lib/quant/flow";
import type { TechnicalAnalysisResult } from "@/lib/quant/indicators";
import type { TradingPlanResult, TimeHorizonKey } from "@/lib/quant/tradingPlan";
import type { RetrievedDocument } from "@/lib/rag/types";
import type { TheorySearchHit } from "@/lib/theory/types";

function makePeriod(index: number): FinancialHealthAnalysis["periods"][number] {
  return {
    date: `2026-0${Math.min(index + 3, 9)}-30`,
    revenue: 2_000_000_000_000 + index * 100_000_000_000,
    grossProfit: 800_000_000_000,
    operatingIncome: 700_000_000_000,
    netIncome: 500_000_000_000 + index * 10_000_000_000,
    grossMarginPct: 40,
    operatingMarginPct: 35,
    netMarginPct: 25,
    totalAssets: 10_000_000_000_000,
    totalDebt: 2_000_000_000_000,
    totalEquity: 5_000_000_000_000,
    cashAndEquivalents: 3_000_000_000_000,
    debtToEquity: 0.4,
    cashFlowOperating: 600_000_000_000,
    freeCashFlow: 100_000_000_000,
  };
}

function makeFinancials(
  count = 2
): FinancialHealthAnalysis {
  const periods = Array.from({ length: count }, (_, index) => makePeriod(index));
  return {
    status: "available",
    latestPeriodDate: periods[periods.length - 1]?.date ?? null,
    currency: "IDR",
    unit: "Rupiah",
    latest: periods[periods.length - 1] ?? null,
    qoqGrowth: { revenuePct: 5, netIncomePct: 10 },
    yoyGrowth: { revenuePct: 12, netIncomePct: 20 },
    periods,
    solvencyHealth: {
      debtToEquityRatio: 0.4,
      hasNetCash: true,
      description: "Posisi Net Cash.",
    },
  };
}

function participant(code: string, netValue: number) {
  return {
    code,
    name: `Broker ${code}`,
    isForeign: true,
    cohort: "Asing",
    buyValue: Math.max(netValue, 0),
    sellValue: Math.max(-netValue, 0),
    netValue,
    buyLot: 100,
    sellLot: 10,
    netLot: 90,
    buyAvgPrice: 9000,
    sellAvgPrice: 8900,
    frequency: 10,
  };
}

function makeFlow(): FlowLensAnalysis {
  return {
    status: "available",
    coverage: "full",
    source: "stockbit",
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    totalTradingDays: 20,
    totalTurnover: 1_000_000_000_000,
    topBuyers: [participant("CC", 100_000_000_000)],
    topSellers: [participant("YP", -50_000_000_000)],
    cohortSummary: {
      foreignNetValue: 100_000_000_000,
      domesticNetValue: -100_000_000_000,
      institutionalNetValue: 50_000_000_000,
      retailNetValue: -50_000_000_000,
    },
    foreignFlow: {
      cumulative5d: 100_000_000_000,
      cumulative14d: 200_000_000_000,
      recentTrend: "Net Inflow",
      series: [{ date: "2026-09-30", netInflow: 100_000_000_000 }],
    },
    bandarmologySummary: {
      phase: "Akumulasi Kuat",
      topBuyersAvgPrice: 9000,
      topSellersAvgPrice: 8900,
      topBuyersSharePct: 60,
      controllingCohort: "Asing / Institusi",
      humanNarrative: "Akumulasi asing terlihat.",
    },
    limitationDisclaimer: "Data broker agregat.",
  };
}

function makeTechnical(): TechnicalAnalysisResult {
  return {
    lastPrice: 9000,
    lastDate: "2026-09-30",
    dailyReturnPct: 1.2,
    sma20: 8800,
    sma50: 8700,
    ema5: 8900,
    rsi14: 55,
    macd: { macdLine: 10, signalLine: 8, histogram: 2 },
    volume: { lastVolume: 1_000_000, avgVolume20: 900_000, relativeVolume: 1.11 },
    trendAssessment: "Bullish",
    chartSeries: [],
  };
}

function makeInsider(): InsiderClusterAnalysis {
  const transaction: InsiderTransaction = {
    id: "t1",
    date: "2026-09-14",
    insiderName: "Direktur Satu",
    position: "Direktur",
    action: "BUY",
    shares: 1000,
    price: 9000,
    value: 9_000_000,
    filingTitle: "Laporan Kepemilikan",
  };
  return {
    status: "available",
    signal: "Moderate Buy",
    score: 40,
    summary: "Ada pembelian insider.",
    totalBuyShares: 1000,
    totalSellShares: 0,
    netShares: 1000,
    totalBuyValue: 9_000_000,
    totalSellValue: 0,
    netValue: 9_000_000,
    uniqueInsiders: 1,
    clusterBuyDetected: false,
    clusterSellDetected: false,
    insiderActors: [],
    transactions: [transaction],
  };
}

function makeCommodity(): CommodityLensData {
  return {
    isCommodityIssuer: true,
    status: "available",
    sectorBadge: "Energi",
    primaryCommodity: "Batubara",
    benchmarks: [],
    sensitivityEstimate: {
      baseCommodity: "Batubara",
      priceShockPercent: 10,
      estimatedEbitdaImpactPercent: 5,
      narrative: "Kenaikan harga batubara menaikkan EBITDA.",
    },
  };
}

function makeHorizon(key: TimeHorizonKey) {
  return {
    key,
    label: key,
    horizonName: key,
    durationLabel: "1 hari",
    strategyName: "Test",
    suitabilityScore: 70,
    isRecommended: key === "swing",
    entryZone: [8900, 9000] as [number, number],
    stopLoss: 8700,
    stopLossPct: -3,
    target1: 9300,
    target1Pct: 3.3,
    target2: 9500,
    target2Pct: 5.5,
    rrr: 2,
    catalystFocus: "Test",
    actionGuidance: "Test",
  };
}

function makeTradingPlan(): TradingPlanResult {
  return {
    symbol: "BBCA",
    currentPrice: 9000,
    bestFitHorizon: "swing",
    verdictSummary: "Rencana swing.",
    supports: { s1: 8800, s2: 8600 },
    resistances: { r1: 9200, r2: 9400 },
    pivotPoint: 9000,
    horizons: {
      scalping: makeHorizon("scalping"),
      swing: makeHorizon("swing"),
      trend: makeHorizon("trend"),
      investing: makeHorizon("investing"),
    },
    disclaimer: "Bukan rekomendasi.",
  };
}

function makePeerLens(count = 2): PeerLensData {
  return {
    status: "available",
    basis: "Sektor bank",
    peers: Array.from({ length: count }, (_, index) => ({
      symbol: index === 0 ? "BBRI" : `PEER${index}`,
      companyName: `Peer ${index}`,
      marketCap: 500_000_000_000_000,
      pe: 12 + index,
      pb: 2.1,
      dividendYield: 5.1,
      isTarget: false,
    })),
  };
}

function makeValuation(): ValuationData {
  return {
    current_pe: 14.5,
    current_pb: 4.2,
    current_ps: 5,
    forward_pe: 13,
    last_close_price: 9000,
    latest_close_date: "2026-09-30",
    historical_valuation: [{ year: 2024, pe: 15, pb: 4.5 }],
    multipleBasis: "reported",
    financialCurrency: "IDR",
  };
}

function makeOwnership(): OwnershipData {
  return {
    major_shareholders: [
      { name: "PT Pemegang", percentage: 54.9, total_shares: 67_000_000_000 },
    ],
    whale_investors: [{ name: "Investor Besar", percentage: 5.1 }],
    conglomerates_group: "Grup Uji",
  };
}

function makeEvidence(
  overrides: Partial<EvidenceCollectionResult> = {}
): EvidenceCollectionResult {
  const financials =
    overrides.financials ??
    makeFinancials();
  const peerLens = overrides.peerLens ?? makePeerLens();
  return {
    symbol: "BBCA",
    companyName: "PT Bank Central Asia Tbk",
    overview: {
      company_name: "PT Bank Central Asia Tbk",
      sector: "Keuangan",
      sub_sector: "Bank",
      market_cap: 1_000_000_000_000_000,
      listing_board: "Utama",
      affiliates: ["BCA Digital"],
    },
    valuation: overrides.valuation ?? makeValuation(),
    financials,
    peerLens,
    flowLens: overrides.flowLens ?? makeFlow(),
    technical: overrides.technical ?? makeTechnical(),
    events: overrides.events ?? {
      status: "available",
      actions: [
        {
          id: 1,
          date: "2026-09-15",
          action_type: "Dividen",
          description: "Dividen tunai",
          amount: 100,
        },
      ],
      filings: [
        {
          id: 1,
          date: "2026-09-14",
          title: "Laporan Kepemilikan",
          holder_name: "Direktur Satu",
          holder_type: "insider",
          transaction_type: "buy",
          amount_transaction: 1000,
          price: 9000,
          transaction_value: 9_000_000,
        },
      ],
      news: [
        {
          id: 1,
          title: "Berita uji",
          body: "Isi berita uji yang cukup panjang untuk snippet.",
          published_at: "2026-09-30T10:00:00Z",
          source: "Kontan",
        },
      ],
      suspensions: [{ date: "2026-09-01", reason: "Uji" }],
    },
    ownership: overrides.ownership ?? makeOwnership(),
    insiderRadar: overrides.insiderRadar ?? makeInsider(),
    commodityLens: overrides.commodityLens ?? makeCommodity(),
    integrity: overrides.integrity ?? {
      score: 85,
      verdict: "Fakta Solid",
      headline: "Sehat",
      retailSummary: "Sehat.",
      checks: [],
      riskCount: { danger: 0, warning: 1, pass: 4 },
      dataQuality: {
        financials: true,
        brokerFlow: "full",
        insider: true,
        valuation: true,
      },
      confidence: "high",
      limitations: [],
    },
    tradingPlan: overrides.tradingPlan ?? makeTradingPlan(),
    segments: overrides.segments ?? {
      symbol: "BBCA",
      financial_year: 2025,
      revenue_breakdown: [
        { target: "Total Revenue", source: "Kredit", value: 100_000_000_000_000 },
      ],
    },
    providerError: overrides.providerError,
    fundamentalUpdate: overrides.fundamentalUpdate ?? {
      period: "9M 2026",
      periodEnd: "2026-09-30",
      periodType: "cumulative",
      summary: "Laba naik.",
      source: "Laporan keuangan 9M 2026",
      asOf: "2026-11-26",
    },
    dataLimitations: overrides.dataLimitations ?? ["Data broker agregat."],
    evidenceRecords: [
      {
        id: "ev_fin_01",
        module: "financials",
        sourceEndpoint: "/v2/financials",
        asOfDate: "2026-09-30",
        retrievedAt: "2026-10-01T00:00:00.000Z",
        summary: "Pendapatan dan laba kuartal terbaru.",
      },
      {
        id: "ev_tech_01",
        module: "technical",
        sourceEndpoint: "/v2/technical",
        asOfDate: "2026-09-30",
        retrievedAt: "2026-10-01T00:00:00.000Z",
        summary: "RSI dan tren teknikal.",
      },
    ],
    creditsConsumed: 0,
    toolCallTrace: [],
    ...overrides,
  };
}

describe("synthesis context", () => {
  it("keeps every retrieved module the model needs", () => {
    const document: RetrievedDocument = {
      evidenceId: "doc_ab12cd34ef56",
      documentId: "idx:20261030-1",
      chunkId: "chunk-1",
      title: "Laporan Keuangan 9M 2026",
      section: "Manajemen Risiko",
      page: 12,
      sourceUrl: "https://www.idx.co.id/a.pdf",
      publishedAt: "2026-10-30T00:00:00.000Z",
      text: "Risiko likuiditas meningkat karena jatuh tempo utang.",
      parentText: "Bagian manajemen risiko lengkap.",
      score: 1.25,
    };
    const context = buildSynthesisContext(
      makeEvidence(),
      [
        {
          id: "claim_1",
          originalText: "Laba naik.",
          claimType: "financial",
        },
      ],
      null,
      [document]
    );

    const requiredPaths = [
      "financials.latestPeriodDate",
      "financials.latest.revenue",
      "financials.latest.netIncome",
      "financials.latest.netMarginPct",
      "financials.latest.debtToEquity",
      "financials.latest.cashAndEquivalents",
      "financials.latest.totalDebt",
      "financials.latest.cashFlowOperating",
      "financials.latest.freeCashFlow",
      "financials.yoyGrowth.netIncomePct",
      "financials.periods",
      "valuation.current_pe",
      "valuation.current_pb",
      "valuation.historical_valuation",
      "peerLens.peers",
      "flowLens.foreignFlow.cumulative5d",
      "flowLens.foreignFlow.recentTrend",
      "flowLens.topBuyers",
      "flowLens.topSellers",
      "flowLens.coverage",
      "technical.rsi14",
      "technical.trendAssessment",
      "technical.lastPrice",
      "technical.lastDate",
      "technical.sma20",
      "technical.sma50",
      "events.news",
      "events.actions",
      "events.filings",
      "events.suspensions",
      "ownership.major_shareholders",
      "fundamentalUpdate.periodEnd",
      "tradingPlan.supports",
      "tradingPlan.resistances",
      "segments.revenue_breakdown",
      "dataLimitations",
    ];
    for (const path of requiredPaths) {
      expect(hasPath(context, path), path).toBe(true);
    }

    expect(context.financials.latest?.revenue).toBe("Rp 2.10 T");
    expect(context.valuation.current_pe).toBe(14.5);
    expect(context.flowLens.foreignFlow.cumulative5d).toBe("Rp 100.00 M");
    expect(context.events.news[0].snippet).toContain("Isi berita");
    expect(context.userClaims[0].text).toBe("Laba naik.");
    expect(context.evidence.map((item) => item.id)).toContain("ev_fin_01");
    expect(context.documents[0].evidenceId).toBe("doc_ab12cd34ef56");
    expect(hasPath(context, "documents.0.evidenceId")).toBe(true);
  });

  it("caps long arrays so the prompt stays bounded", () => {
    const context = buildSynthesisContext(
      makeEvidence({
        financials: makeFinancials(10),
        peerLens: makePeerLens(10),
        events: {
          status: "available",
          actions: Array.from({ length: 10 }, (_, index) => ({
            id: index,
            date: "2026-09-01",
            action_type: "Dividen",
            description: `Aksi ${index}`,
          })),
          filings: Array.from({ length: 10 }, (_, index) => ({
            id: index,
            date: "2026-09-01",
            title: `Filing ${index}`,
          })),
          news: Array.from({ length: 10 }, (_, index) => ({
            id: index,
            title: `Berita ${index}`,
            body: "Isi",
            published_at: "2026-09-30T10:00:00Z",
            source: "Kontan",
          })),
          suspensions: Array.from({ length: 10 }, (_, index) => ({
            id: index,
          })),
        },
      })
    );

    expect(context.financials.periods).toHaveLength(4);
    expect(context.peerLens.peers).toHaveLength(6);
    expect(context.events.actions).toHaveLength(5);
    expect(context.events.filings).toHaveLength(5);
    expect(context.events.news).toHaveLength(5);
    expect(context.events.suspensions).toHaveLength(5);
  });

  it("keeps missing sections explicit instead of inventing values", () => {
    const context = buildSynthesisContext(
      makeEvidence({
        valuation: undefined,
        peerLens: { status: "unavailable", basis: "Tidak tersedia.", peers: [] },
        financials: {
          status: "unavailable",
          latestPeriodDate: null,
          currency: "IDR",
          unit: "Rupiah",
          latest: null,
          qoqGrowth: { revenuePct: null, netIncomePct: null },
          yoyGrowth: { revenuePct: null, netIncomePct: null },
          periods: [],
          solvencyHealth: {
            debtToEquityRatio: null,
            hasNetCash: null,
            description: "Data terbatas.",
          },
        },
        ownership: undefined,
        fundamentalUpdate: undefined,
        dataLimitations: ["Data terbatas."],
      })
    );

    expect(context.financials.latest).toBeNull();
    expect(context.financials.periods).toEqual([]);
    expect(context.valuation.current_pe).toBeNull();
    expect(context.peerLens.peers).toEqual([]);
    expect(context.ownership.major_shareholders).toEqual([]);
    expect(context.fundamentalUpdate).toBeNull();
    expect(hasPath(context, "financials.latest.revenue")).toBe(false);
  });

  it("keeps theory sources in their own context plane", () => {
    const theoryHit: TheorySearchHit = {
      score: 1,
      chunk: {
        id: "theory-rsi",
        evidenceId: "theory_rsi",
        documentId: "technical-rsi",
        domain: "technical",
        topic: "rsi",
        title: "RSI",
        section: "Interpretasi",
        text: "RSI mengukur momentum dan harus dibaca bersama tren.",
        source: "Telaah research note",
        version: "theory-v1",
        language: "id",
        contentHash: "hash",
        ordinal: 0,
      },
    };
    const context = buildSynthesisContext(
      makeEvidence(),
      [],
      null,
      [],
      [theoryHit]
    );
    expect(context.theory).toHaveLength(1);
    expect(context.theory[0].evidenceId).toBe("theory_rsi");
    expect(context.theory[0].domain).toBe("technical");
    expect(context.documents).toEqual([]);
  });

  it("builds a grounded user prompt with provider warnings", () => {
    const context = buildSynthesisContext(
      makeEvidence({ providerError: "Yahoo timeout" })
    );
    const prompt = buildSynthesisUserPrompt(context, "Analisis BBCA");
    expect(prompt).toContain("PERINGATAN PROVIDER: Yahoo timeout");
    expect(prompt).toContain("Bukti Data Terverifikasi");
    expect(prompt).toContain('"financials"');
    expect(prompt).toContain('"valuation"');
    expect(prompt).toContain("Analisis BBCA");
    expect(prompt).toContain("ATURAN KEAMANAN");
  });
});
