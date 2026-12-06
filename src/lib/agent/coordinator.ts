import {
  BrokerSummaryResponse,
  CompanyReport,
  CompanyReportSection,
  CorporateActionsResponse,
  DailyTransaction,
  FilingItem,
  ForeignFlowResponse,
  NewsItem,
  QuarterlyFinancialMetrics,
  extractValuationMultiples,
} from "../sectors/types";
import { MarketDataError } from "../market/errors";
import type {
  CallLogEntry,
  MarketDataProvider,
} from "../market/provider";
import { computeTechnicalIndicators, TechnicalAnalysisResult } from "../quant/indicators";
import {
  analyzeFinancialHealth,
  FinancialHealthAnalysis,
  latestCompletedQuarterEnd,
  quarterLabel,
} from "../quant/financials";
import { analyzeFlowLens, FlowLensAnalysis } from "../quant/flow";
import { getFundamentalUpdate } from "../market/financial-overrides";
import {
  AnalysisMode,
  AtomicClaim,
  EventsTimelineData,
  EvidenceRecord,
  FundamentalUpdate,
  IntentType,
  PeerLensData,
} from "./types";
import {
  CorporateActionItem,
  InsiderClusterAnalysis,
  CommodityLensData,
} from "../sectors/types";
import { analyzeInsiderCluster } from "../quant/insider";
import { analyzeCommodityLens } from "../quant/commodity";
import { calculateIntegrityScore, RedFlagAnalysisResult } from "../quant/integrity";
import { calculateTradingPlan, TradingPlanResult } from "../quant/tradingPlan";
import { buildDcfFromReport, DcfResult } from "../quant/dcf";
import { getCompanyName } from "@/lib/sectors/companies";

function normalizeCorporateActions(raw: any): CorporateActionItem[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "object") return [];

  const list: CorporateActionItem[] = [];

  // Dividends
  if (Array.isArray(raw.dividend)) {
    for (const d of raw.dividend) {
      list.push({
        date: d.ex_date || d.payment_date,
        action_type: "Dividen Tunai",
        description: `Dividen Rp ${d.dividend_amount ? d.dividend_amount.toLocaleString("id-ID") : "-"} per lembar saham`,
        amount: d.dividend_amount,
        ex_date: d.ex_date,
      });
    }
  }

  // Upcoming Dividends
  if (Array.isArray(raw.upcoming_dividend)) {
    for (const d of raw.upcoming_dividend) {
      list.push({
        date: d.ex_date || d.payment_date,
        action_type: "Dividen Mendatang",
        description: `Rencana dividen Rp ${d.dividend_amount ? d.dividend_amount.toLocaleString("id-ID") : "-"} per lembar saham`,
        amount: d.dividend_amount,
        ex_date: d.ex_date,
      });
    }
  }

  // Stock Split
  if (Array.isArray(raw.stock_split)) {
    for (const s of raw.stock_split) {
      list.push({
        date: s.date,
        action_type: "Stock Split",
        description: `Pemecahan nominal saham dengan rasio 1 : ${s.split_ratio || "-"}`,
        ratio: `1:${s.split_ratio}`,
      });
    }
  }

  // Rights Issue
  if (Array.isArray(raw.right_issue)) {
    for (const r of raw.right_issue) {
      list.push({
        date: r.date || r.ex_date,
        action_type: "Rights Issue",
        description: `Hak Memesan Efek Terlebih Dahulu (HMETD)${r.ratio ? ` rasio ${r.ratio}` : ""}${r.price ? ` harga Rp ${r.price}` : ""}`,
        ratio: r.ratio,
        price: r.price,
      });
    }
  }

  // AGM / RUPS
  if (Array.isArray(raw.agm)) {
    for (const a of raw.agm) {
      list.push({
        date: a.agm_date,
        action_type: "RUPS / Public Expose",
        description: `${a.agm_place || "Lokasi tidak disebutkan"}${a.agm_time ? ` (${a.agm_time})` : ""}`,
      });
    }
  }

  // Sort descending by date
  return list.sort((a, b) => {
    const da = a.date ? new Date(a.date).getTime() : 0;
    const db = b.date ? new Date(b.date).getTime() : 0;
    return db - da;
  });
}

export interface EvidenceCollectionResult {
  symbol: string;
  companyName: string;
  overview?: any;
  valuation?: any;
  financials: FinancialHealthAnalysis;
  dcf?: DcfResult;
  peerLens: PeerLensData;
  flowLens: FlowLensAnalysis;
  technical: TechnicalAnalysisResult;
  events: EventsTimelineData;
  ownership?: any;
  insiderRadar: InsiderClusterAnalysis;
  commodityLens: CommodityLensData;
  integrity?: RedFlagAnalysisResult;
  tradingPlan?: TradingPlanResult;
  segments?: any;
  providerError?: string;
  fundamentalUpdate?: FundamentalUpdate;
  dataLimitations: string[];
  evidenceRecords: EvidenceRecord[];
  creditsConsumed: number;
  toolCallTrace: CallLogEntry[];
}

export async function executeEvidencePlan(
  provider: MarketDataProvider,
  symbol: string,
  mode: AnalysisMode,
  intent: IntentType,
  claims: AtomicClaim[]
): Promise<EvidenceCollectionResult> {
  const clean = symbol.trim().toUpperCase().replace(".JK", "");
  const retrievedAt = new Date().toISOString();
  const evidenceRecords: EvidenceRecord[] = [];

  const hasCapability = (capability: import("../market/provider").MarketDataCapability) =>
    provider.capabilities.has(capability);

  // Determine needed modules based on mode, then gate by provider capability.
  // Flow and insider are part of the report canvas in every mode. Quick mode
  // may skip news/events, but it must not render an empty bandar/insider panel
  // while the provider can supply the data.
  const needFlow = hasCapability("brokerSummary") || hasCapability("foreignFlow");

  const needTechnical =
    mode === "full" ||
    intent === "market_technical" ||
    intent === "thesis_review" ||
    claims.some((c) => c.claimType === "price_technical");

  const needFinancials =
    mode === "full" ||
    intent === "company_overview" ||
    intent === "thesis_review" ||
    claims.some((c) => c.claimType === "financial" || c.claimType === "valuation");

  const needEvents =
    mode === "full" ||
    needFinancials ||
    intent === "news_event" ||
    claims.some((c) => c.claimType === "event" || c.claimType === "flow");

  // Plan sections for company report - always include overview & valuation for terminal metrics
  const reportSections: CompanyReportSection[] = ["overview", "valuation"];

  if (mode === "full") {
    reportSections.push("financials", "peers", "ownership", "management");
  } else {
    if (needFinancials) reportSections.push("financials");
  }

  // Pre-load broker registry from cache (0 credits)
  let brokerRegistry: import("../sectors/types").BrokerRegistryItem[];
  try {
    brokerRegistry = await provider.getBrokersRegistry();
  } catch {
    // Registry is optional; a missing file should not sink the report.
    brokerRegistry = [];
  }

  // Parallel asynchronous fetching with graceful fallbacks
  let companyReportPromise: Promise<CompanyReport | null> =
    hasCapability("companyProfile") || hasCapability("valuation") || hasCapability("peers")
      ? provider.getCompanyReport(clean, reportSections).catch((err) => {
          console.warn(`Company report fetch failed for ${clean}:`, err.message);
          return null;
        })
      : Promise.resolve(null);

  // Always fetch up to 90 days of daily transactions so SMA20, SMA50, MACD, and charts are fully populated
  const ninetyDaysAgo = new Date(Date.now() - 95 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  let dailyPromise: Promise<DailyTransaction[] | null> = hasCapability("dailyOHLCV")
    ? provider.getDailyTransactions(clean, ninetyDaysAgo).catch((err) => {
        console.warn(`Daily transactions fetch failed for ${clean}:`, err.message);
        return null;
      })
    : Promise.resolve(null);

  let brokerSummaryPromise: Promise<BrokerSummaryResponse | null> =
    needFlow && hasCapability("brokerSummary")
      ? provider.getBrokerSummary(clean).catch(() => null)
      : Promise.resolve(null);

  let foreignFlowPromise: Promise<ForeignFlowResponse | null> =
    needFlow && hasCapability("foreignFlow")
      ? provider.getForeignFlow(clean).catch(() => null)
      : Promise.resolve(null);

  let corporateActionsPromise: Promise<CorporateActionsResponse | null> =
    needEvents && hasCapability("corporateActions")
      ? provider.getCorporateActions(clean).catch(() => null)
      : Promise.resolve(null);

  let filingsPromise: Promise<{ results: FilingItem[] } | null> =
    hasCapability("insiderFilings")
      ? provider.getFilings(clean).catch(() => null)
      : Promise.resolve(null);

  let newsPromise: Promise<{ results: NewsItem[] } | null> =
    needEvents && hasCapability("news")
      ? provider.getNews(clean, 5).catch(() => null)
      : Promise.resolve(null);

  let suspensionsPromise: Promise<{ results: any[] } | null> =
    needEvents && hasCapability("suspensions")
      ? provider.getSuspensions(clean).catch(() => null)
      : Promise.resolve(null);

  let quarterlyPromise: Promise<QuarterlyFinancialMetrics[] | null> =
    needFinancials && hasCapability("quarterlyFinancials")
      ? provider.getQuarterlyFinancials(clean, mode === "full" ? 4 : 2).catch(() => null)
      : Promise.resolve(null);

  let segmentsPromise: Promise<any | null> = hasCapability("segments")
    ? provider.getCompanySegments(clean).catch(() => null)
    : Promise.resolve(null);

  // Await all parallel fetches
  const [
    companyReport,
    dailyTransactions,
    brokerSummary,
    foreignFlow,
    corporateActions,
    filingsRes,
    newsRes,
    suspensionsRes,
    quarterlyData,
    segmentsData,
  ] = await Promise.all([
    companyReportPromise,
    dailyPromise,
    brokerSummaryPromise,
    foreignFlowPromise,
    corporateActionsPromise,
    filingsPromise,
    newsPromise,
    suspensionsPromise,
    quarterlyPromise,
    segmentsPromise,
  ]);

  if (companyReport === null && dailyTransactions === null) {
    throw new MarketDataError(
      `Data inti pasar untuk ${clean} tidak tersedia dari provider ${provider.id}.`,
      provider.id,
      "provider"
    );
  }

  const companyName = companyReport?.company_name || `PT ${clean} Tbk`;
  const dataLimitations: string[] = [];

  if (!companyReport) {
    dataLimitations.push("Profil/valuasi emiten tidak tersedia.");
  }
  if (!dailyTransactions || dailyTransactions.length === 0) {
    dataLimitations.push("Data harga harian tidak tersedia.");
  }
  const supportsBroker = hasCapability("brokerSummary");
  const supportsForeignFlow = hasCapability("foreignFlow");
  if (!supportsBroker && !supportsForeignFlow) {
    dataLimitations.push(
      "Broker summary dan foreign flow tidak tersedia dari provider ini; FlowLens dinonaktifkan."
    );
  } else if (needFlow && !brokerSummary && !foreignFlow) {
    dataLimitations.push(
      "Broker summary dan foreign flow tidak tersedia; FlowLens dinonaktifkan."
    );
  } else if (needFlow && !brokerSummary && foreignFlow) {
    dataLimitations.push(
      "Broker summary tidak tersedia; FlowLens hanya menampilkan foreign flow."
    );
  }
  if (!hasCapability("insiderFilings")) {
    dataLimitations.push("Keterbukaan informasi insider tidak tersedia dari provider ini.");
  } else if (needEvents && filingsRes === null) {
    dataLimitations.push("Keterbukaan informasi insider tidak tersedia.");
  }
  if (!hasCapability("segments")) {
    dataLimitations.push("Rincian segmen pendapatan tidak tersedia dari sumber gratis.");
  }
  if (
    quarterlyData?.some(
      (period) => period.sourceCurrency && period.sourceCurrency !== "IDR"
    )
  ) {
    dataLimitations.push(
      "Laporan keuangan dikonversi ke IDR memakai kurs USD/IDR saat ini."
    );
  }

  const providerErrors = [
    !companyReport ? "Profil/valuasi emiten tidak tersedia." : null,
    !dailyTransactions || dailyTransactions.length === 0
      ? "Data harga harian tidak tersedia."
      : null,
    needFlow && !brokerSummary && !foreignFlow
      ? "Broker summary/foreign flow tidak tersedia."
      : null,
    needEvents && hasCapability("insiderFilings") && filingsRes === null
      ? "Keterbukaan informasi insider tidak tersedia."
      : null,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ") || undefined;

  // 1. Process Overview Evidence
  if (companyReport?.overview) {
    evidenceRecords.push({
      id: "ev_overview_01",
      module: "overview",
      sourceEndpoint: `/v2/company/report/${clean}/?sections=overview`,
      asOfDate: retrievedAt.split("T")[0],
      retrievedAt,
      summary: `Profil emiten ${clean}: Sektor ${companyReport.overview.sector || "N/A"}, Subsektor ${
        companyReport.overview.sub_sector || "N/A"
      }, Market Cap Rp ${((companyReport.overview.market_cap || 0) / 1e12).toFixed(2)}T (Peringkat #${
        companyReport.overview.market_cap_rank || "-"
      }).`,
      rawData: companyReport.overview,
    });
  }

  // 2. Process Financials Engine
  const financials = analyzeFinancialHealth(
    quarterlyData || [],
    companyReport?.financials
  );
  const fundamentalUpdate = getFundamentalUpdate(clean);

  if (financials.latestPeriodDate) {
    const expectedQuarterEnd = latestCompletedQuarterEnd();
    if (financials.latestPeriodDate < expectedQuarterEnd) {
      dataLimitations.push(
        `Data keuangan provider terakhir ${financials.latestPeriodDate} (${
          quarterLabel(financials.latestPeriodDate) ?? "kuartal"
        }); kuartal terbaru yang sudah selesai ${expectedQuarterEnd}. Laporan baru mungkin sudah dirilis tetapi belum masuk provider.`
      );
    }
  }

  if (
    fundamentalUpdate &&
    (!financials.latestPeriodDate ||
      fundamentalUpdate.periodEnd > financials.latestPeriodDate)
  ) {
    dataLimitations.push(
      `Ada pembaruan fundamental ${fundamentalUpdate.period} (${fundamentalUpdate.source}, ${fundamentalUpdate.asOf}) yang lebih baru dari data provider.`
    );
  }

  if (financials.status !== "unavailable" && financials.latest) {
    evidenceRecords.push({
      id: "ev_fin_01",
      module: "financials",
      sourceEndpoint: `/v2/financials/quarterly/${clean}/`,
      asOfDate: financials.latestPeriodDate || retrievedAt.split("T")[0],
      retrievedAt,
      summary: `Kinerja keuangan periode ${financials.latestPeriodDate}: Pendapatan Rp ${(
        (financials.latest.revenue || 0) / 1e12
      ).toFixed(2)}T, Laba Bersih Rp ${((financials.latest.netIncome || 0) / 1e12).toFixed(
        2
      )}T, NPM ${financials.latest.netMarginPct ?? "-"}%, Pertumbuhan Laba YoY ${
        financials.yoyGrowth.netIncomePct !== null ? financials.yoyGrowth.netIncomePct + "%" : "N/A"
      }.`,
      rawData: financials,
    });
  }

  // 3. Process FlowLens Engine
  const flowLens = analyzeFlowLens(brokerSummary, foreignFlow, brokerRegistry);
  if (flowLens.status !== "unavailable") {
    evidenceRecords.push({
      id: "ev_flow_01",
      module: "flowlens",
      sourceEndpoint: `/v2/broker-summary/${clean}/ & /v2/foreign-flow/${clean}/`,
      asOfDate: flowLens.endDate || retrievedAt.split("T")[0],
      retrievedAt,
      summary: `FlowLens (${flowLens.totalTradingDays} hari bursa): Arus dana asing 5H Rp ${(
        flowLens.foreignFlow.cumulative5d / 1e9
      ).toFixed(1)}M (${flowLens.foreignFlow.recentTrend}). Top net buyer: ${
        flowLens.topBuyers[0] ? `${flowLens.topBuyers[0].code} (Rp ${(flowLens.topBuyers[0].netValue / 1e9).toFixed(1)}M)` : "-"
      }. Top net seller: ${
        flowLens.topSellers[0] ? `${flowLens.topSellers[0].code} (Rp ${(Math.abs(flowLens.topSellers[0].netValue) / 1e9).toFixed(1)}M)` : "-"
      }.`,
      rawData: {
        cohortSummary: flowLens.cohortSummary,
        foreignCumulative5d: flowLens.foreignFlow.cumulative5d,
        topBuyers: flowLens.topBuyers.slice(0, 3),
        topSellers: flowLens.topSellers.slice(0, 3),
      },
    });
  }

  // 4. Process Technical Engine
  const technical = computeTechnicalIndicators(dailyTransactions || []);
  if (technical.trendAssessment !== "Data Terbatas") {
    evidenceRecords.push({
      id: "ev_tech_01",
      module: "technical",
      sourceEndpoint: `/v2/daily/${clean}/`,
      asOfDate: technical.lastDate,
      retrievedAt,
      summary: `Data teknikal per ${technical.lastDate}: Harga Rp ${technical.lastPrice} (${
        technical.dailyReturnPct >= 0 ? "+" : ""
      }${technical.dailyReturnPct}%), SMA20 Rp ${technical.sma20 ?? "-"}, RSI(14) ${
        technical.rsi14 ?? "-"
      }, Trend: ${technical.trendAssessment}, Relative Volume: ${
        technical.volume.relativeVolume ? technical.volume.relativeVolume + "x" : "-"
      }.`,
      rawData: {
        lastPrice: technical.lastPrice,
        sma20: technical.sma20,
        sma50: technical.sma50,
        rsi14: technical.rsi14,
        macd: technical.macd,
        volume: technical.volume,
      },
    });
  }

  // 5. Process Peer Lens
  let peerLens: PeerLensData = {
    status: "unavailable",
    basis: "Subsektor",
    peers: [],
  };

  if (companyReport?.peers && companyReport.peers.length > 0) {
    const rawPeers = companyReport.peers[0]?.peers_data?.companies || [];
    const group = companyReport.peers[0]?.peers_data?.group_name?.sub_sector || "Sektor Serupa";
    
    // Validate up to 5 comparable peers
    const validPeers = rawPeers
      .filter((p: any) => p.symbol.toUpperCase().replace(".JK", "") !== clean)
      .slice(0, 5)
      .map((p: any) => ({
        symbol: p.symbol.toUpperCase().replace(".JK", ""),
        companyName: p.company_name,
        marketCap: p.market_cap,
        pe: p.pe_ttm ?? p.pe ?? null,
        pb: p.pb_mrq ?? p.pb ?? null,
        dividendYield: p.dividend_yield ?? null,
        isTarget: false,
      }));

    if (validPeers.length > 0) {
      // Add target company to comparison list
      const multiples = extractValuationMultiples(companyReport?.valuation);
      const targetCompanyItem = {
        symbol: clean,
        companyName,
        marketCap: companyReport.overview?.market_cap || 0,
        pe: multiples.pe,
        pb: multiples.pb,
        dividendYield: null,
        isTarget: true,
      };

      peerLens = {
        status: "available",
        basis: group,
        peers: [targetCompanyItem, ...validPeers],
      };

      evidenceRecords.push({
        id: "ev_peers_01",
        module: "valuation",
        sourceEndpoint: `/v2/company/report/${clean}/?sections=peers,valuation`,
        asOfDate: retrievedAt.split("T")[0],
        retrievedAt,
        summary: `Peer Lens pembanding untuk subsektor ${group} dengan ${validPeers.length} emiten kompetitor.`,
        rawData: peerLens.peers,
      });
    }
  }

  if (companyReport?.valuation) {
    const multiples = extractValuationMultiples(companyReport.valuation);
    evidenceRecords.push({
      id: "ev_valuation_01",
      module: "valuation",
      sourceEndpoint: `/v2/company/report/${clean}/?sections=valuation`,
      asOfDate: retrievedAt.split("T")[0],
      retrievedAt,
      summary: `Valuasi ${clean}: PER ${
        multiples.pe ?? "-"
      }x, PBV ${multiples.pb ?? "-"}x${
        multiples.lastClosePrice ? `, harga Rp ${multiples.lastClosePrice}` : ""
      }.`,
      rawData: companyReport.valuation,
    });
  }

  // 6. Process Events & Timeline
  const normalizedActions = normalizeCorporateActions(corporateActions?.corporate_actions);
  const events: EventsTimelineData = {
    status:
      normalizedActions.length > 0 ||
      (filingsRes?.results && filingsRes.results.length > 0) ||
      (newsRes?.results && newsRes.results.length > 0)
        ? "available"
        : "partial",
    actions: normalizedActions,
    filings: filingsRes?.results || [],
    news: newsRes?.results || [],
    suspensions: suspensionsRes?.results || [],
  };

  if (events.status !== "partial" || events.news.length > 0 || events.actions.length > 0) {
    evidenceRecords.push({
      id: "ev_events_01",
      module: "events",
      sourceEndpoint: `/v2/company/corporate-actions/${clean}/, /v2/filings/, /v2/news/`,
      asOfDate: retrievedAt.split("T")[0],
      retrievedAt,
      summary: `Terdapat ${normalizedActions.length} aksi korporasi tercatat, ${events.filings.length} keterbukaan kepemilikan/insider, dan ${events.news.length} berita terbaru.`,
      rawData: {
        actionsCount: normalizedActions.length,
        filingsCount: events.filings.length,
        newsCount: events.news.length,
      },
    });
  }

  // 7. Process Whale & Insider Cluster Watch Engine
  const insiderRadar = analyzeInsiderCluster(
    events.filings,
    companyReport?.management,
    companyReport?.ownership,
    clean,
    technical.lastPrice,
    hasCapability("insiderFilings") && filingsRes !== null
  );

  if (insiderRadar.status !== "unavailable") {
    evidenceRecords.push({
      id: "ev_insider_01",
      module: "insider",
      sourceEndpoint: `/v2/filings/?symbol=${clean} & /v2/company/report/${clean}/?sections=management,ownership`,
      asOfDate: retrievedAt.split("T")[0],
      retrievedAt,
      summary: `Insider & Whale Radar: ${insiderRadar.summary}`,
      rawData: {
        signal: insiderRadar.signal,
        score: insiderRadar.score,
        clusterBuy: insiderRadar.clusterBuyDetected,
        clusterSell: insiderRadar.clusterSellDetected,
        totalBuyShares: insiderRadar.totalBuyShares,
        actors: insiderRadar.insiderActors,
      },
    });
  }

  // 8. Process Mining & Commodity Lens Engine
  const commodityLens = analyzeCommodityLens(clean, companyReport?.overview);
  if (commodityLens.isCommodityIssuer) {
    evidenceRecords.push({
      id: "ev_commodity_01",
      module: "commodity",
      sourceEndpoint: `/v2/mining/* & Acuan Komoditas Global (${commodityLens.primaryCommodity})`,
      asOfDate: retrievedAt.split("T")[0],
      retrievedAt,
      summary: `Commodity Lens: Emiten komoditas dengan eksposur utama ${commodityLens.primaryCommodity}. ${commodityLens.sensitivityEstimate.narrative}`,
      rawData: {
        primaryCommodity: commodityLens.primaryCommodity,
        benchmarks: commodityLens.benchmarks,
        operations: commodityLens.operations,
        sensitivity: commodityLens.sensitivityEstimate,
      },
    });
  }

  // 9. Process Segments Breakdown Engine
  if (segmentsData?.revenue_breakdown && Array.isArray(segmentsData.revenue_breakdown)) {
    const revSources = segmentsData.revenue_breakdown
      .filter((x: any) => x.target === "Total Revenue" && x.value > 0)
      .map((x: any) => `${x.source} (Rp ${(x.value / 1e12).toFixed(2)}T)`);

    if (revSources.length > 0) {
      evidenceRecords.push({
        id: "ev_segments_01",
        module: "segments",
        sourceEndpoint: `/v2/company/get-segments/${clean}/`,
        asOfDate: String(segmentsData.financial_year || retrievedAt.split("T")[0]),
        retrievedAt,
        summary: `Segmen Pendapatan Resmi (${segmentsData.financial_year}): ${revSources.join(", ")}`,
        rawData: segmentsData,
      });
    }
  }

  // 10. Process Deterministic Integrity & Red Flag Radar
  const finalValuation = companyReport?.valuation ? {
    ...companyReport.valuation,
    ...extractValuationMultiples(companyReport.valuation),
  } : undefined;

  const dcf = buildDcfFromReport({
    symbol: clean,
    sector: companyReport?.overview?.sector ?? null,
    industry: companyReport?.overview?.industry ?? null,
    companyName:
      companyReport?.overview?.company_name ??
      companyReport?.company_name ??
      getCompanyName(clean) ??
      companyName,
    financials,
    overview: companyReport?.overview,
    technical: { lastPrice: technical.lastPrice },
    valuation: finalValuation,
  });

  evidenceRecords.push({
    id: "ev_dcf_01",
    module: "valuation",
    sourceEndpoint: "Telaah Deterministic FCFF DCF Engine",
    asOfDate: dcf.asOfDate || retrievedAt.split("T")[0],
    retrievedAt,
    summary:
      dcf.status === "available"
        ? `DCF base case ${clean}: nilai intrinsik Rp ${dcf.scenarios!.base.intrinsicValuePerShare.toLocaleString(
            "id-ID",
            { maximumFractionDigits: 2 }
          )}/saham (${dcf.assumptions!.fcfBasis}, growth ${dcf.assumptions!.revenueGrowthPct.toFixed(
            1
          )}%, discount ${(dcf.assumptions!.discountRate * 100).toFixed(0)}%). Bear Rp ${dcf.scenarios!.bear.intrinsicValuePerShare.toLocaleString(
            "id-ID",
            { maximumFractionDigits: 2 }
          )}, bull Rp ${dcf.scenarios!.bull.intrinsicValuePerShare.toLocaleString(
            "id-ID",
            { maximumFractionDigits: 2 }
          )}.`
        : `DCF tidak tersedia: ${dcf.reason}`,
    rawData: dcf,
  });

  const integrity = calculateIntegrityScore({
    financials,
    flow: flowLens,
    technical,
    valuation: finalValuation,
    insiderRadar,
    currentPrice: technical.lastPrice,
  });

  evidenceRecords.push({
    id: "ev_integrity_01",
    module: "overview",
    sourceEndpoint: "Telaah Deterministic Integrity & Red Flag Engine",
    asOfDate: retrievedAt.split("T")[0],
    retrievedAt,
    summary: `Integritas Emiten: Skor ${integrity.score}/100 (${integrity.verdict}). ${integrity.headline}. Bahaya: ${integrity.riskCount.danger}, Peringatan: ${integrity.riskCount.warning}, Lolos: ${integrity.riskCount.pass}.`,
    rawData: integrity,
  });

  // 11. Process Multi-Horizon Trading & Risk Plan
  const tradingPlan = calculateTradingPlan({
    symbol: clean,
    technical,
    flow: flowLens,
    financials,
    valuation: finalValuation,
    integrity,
  });

  evidenceRecords.push({
    id: "ev_tradingplan_01",
    module: "technical",
    sourceEndpoint: "Telaah Multi-Horizon Quantitative Trading & Risk Engine",
    asOfDate: retrievedAt.split("T")[0],
    retrievedAt,
    summary: `Trading Plan: Rekomendasi Horizon ${tradingPlan.horizons[tradingPlan.bestFitHorizon].label} (RRR ${tradingPlan.horizons[tradingPlan.bestFitHorizon].rrr}x). Support S1: Rp ${tradingPlan.supports.s1}, Resistance R1: Rp ${tradingPlan.resistances.r1}.`,
    rawData: tradingPlan,
  });

  return {
    symbol: clean,
    companyName,
    overview: companyReport?.overview,
    valuation: finalValuation,
    financials,
    dcf,
    peerLens,
    flowLens,
    technical,
    events,
    ownership: companyReport?.ownership,
    insiderRadar,
    commodityLens,
    integrity,
    tradingPlan,
    segments: segmentsData,
    providerError: providerErrors,
    fundamentalUpdate: fundamentalUpdate ?? undefined,
    dataLimitations,
    evidenceRecords,
    creditsConsumed: provider.getCreditsUsed(),
    toolCallTrace: provider.getCallLog(),
  };
}
