import { TechnicalAnalysisResult } from "../quant/indicators";
import { FinancialHealthAnalysis } from "../quant/financials";
import { FlowLensAnalysis } from "../quant/flow";
import { RedFlagAnalysisResult } from "../quant/integrity";
import { TradingPlanResult, HorizonPlan, TimeHorizonKey } from "../quant/tradingPlan";
import type { DcfResult } from "../quant/dcf";
import {
  CompanyOverview,
  ValuationData,
  PeerCompany,
  CorporateActionItem,
  FilingItem,
  NewsItem,
  OwnershipData,
  InsiderClusterAnalysis,
  CommodityLensData,
} from "../sectors/types";
import type { GroundingReport } from "./grounding";
import type { RetrievedDocument } from "../rag/types";
import type { TheoryDomain } from "../theory/types";

export type AnalysisMode = "quick" | "full";

export const REPORT_DATA_SOURCE = "open-market";
export const REPORT_DATA_VERSION = 10;

/**
 * Manual update for a period the provider has not ingested yet. This is a
 * safety valve for late filings; it never replaces the provider's quarterly
 * series, it only adds a clearly-sourced newer-period note.
 */
export interface FundamentalUpdate {
  period: string;
  periodEnd: string;
  periodType: "cumulative" | "quarter";
  summary: string;
  source: string;
  sourceUrl?: string;
  asOf: string;
  notes?: string;
}

export type IntentType =
  | "claim_check"
  | "news_event"
  | "company_overview"
  | "thesis_review"
  | "market_technical";

export type ClaimVerdict =
  | "Didukung"
  | "Bertentangan"
  | "Perlu konteks"
  | "Tidak dapat diverifikasi"
  | "Opini/prediksi";

export interface AtomicClaim {
  id: string;
  originalText: string;
  claimType: "financial" | "flow" | "price_technical" | "event" | "valuation" | "general";
  targetMetric?: string;
  statedPeriod?: string;
}

export interface ClaimEvaluation {
  claimId: string;
  originalText: string;
  verdict: ClaimVerdict;
  confidence: number; // 0 - 1
  reasoning: string;
  factualMetricValue?: string;
  evidenceIds: string[];
}

export interface EvidenceRecord {
  id: string;
  module: "overview" | "financials" | "valuation" | "flowlens" | "technical" | "events" | "ownership" | "insider" | "commodity" | "segments";
  sourceEndpoint: string;
  asOfDate: string;
  retrievedAt: string;
  summary: string;
  rawData?: any;
}

export interface PeerComparisonItem {
  symbol: string;
  companyName: string;
  marketCap: number;
  pe?: number | null;
  pb?: number | null;
  dividendYield?: number | null;
  isTarget?: boolean;
}

export interface PeerLensData {
  status: "available" | "partial" | "unavailable";
  basis: string;
  peers: PeerComparisonItem[];
}

export interface EventsTimelineData {
  status: "available" | "partial" | "unavailable";
  actions: CorporateActionItem[];
  filings: FilingItem[];
  news: NewsItem[];
  suspensions: any[];
}

export interface ReportTheorySource {
  evidenceId: string;
  title: string;
  section: string;
  domain: TheoryDomain;
  text: string;
  source: string;
  sourceUrl?: string;
}

export interface CompanyIntelligenceReport {
  id: string;
  symbol: string;
  companyName: string;
  userPrompt: string;
  mode: AnalysisMode;
  intent: IntentType;
  generatedAt: string;
  dataAsOf: string;

  // Direct Answer & Executive Summary
  directAnswer: string;
  executiveSummary: string;
  
  // Claim Intelligence
  claims: ClaimEvaluation[];

  // Evidence Modules
  overview?: CompanyOverview;
  financials: FinancialHealthAnalysis;
  valuation?: ValuationData;
  dcf?: DcfResult;
  peerLens?: PeerLensData;
  flowLens: FlowLensAnalysis;
  technical: TechnicalAnalysisResult;
  events: EventsTimelineData;
  ownership?: OwnershipData;
  insiderRadar?: InsiderClusterAnalysis;
  commodityLens?: CommodityLensData;
  integrity?: RedFlagAnalysisResult;
  tradingPlan?: TradingPlanResult;
  segments?: any;
  providerError?: string;
  fundamentalUpdate?: FundamentalUpdate;
  dataSource: "open-market" | "sectors";
  dataVersion: number;
  dataLimitations: string[];
  documents?: RetrievedDocument[];
  theory?: ReportTheorySource[];
  grounding?: GroundingReport;
  synthesisFailed?: boolean;
  synthesisError?: string;

  // Synthesis, Open Questions, Audit
  openQuestions: string[];
  limitations: string[];
  evidenceRecords: EvidenceRecord[];
  creditsConsumed: number;
  toolCallTrace: Array<{ endpoint: string; params: any; credits: number; timestamp: string }>;

  // Vector Semantic Cache Metadata
  fromVectorCache?: boolean;
  cacheScore?: number;
  cacheDate?: string;
}
