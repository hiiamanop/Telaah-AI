import type { AnalysisMode, AtomicClaim, IntentType } from "../agent/types";
import { classifyInputAndExtractClaims } from "../agent/classifier";
import { executeEvidencePlan } from "../agent/coordinator";
import {
  buildSynthesisContext,
  formatIdr,
} from "../agent/synthesis-context";
import { synthesizeIntelligenceReport } from "../agent/synthesizer";
import { runAnalysis, type AnalysisResult } from "../agent/analysis-service";
import { getMarketProvider } from "../market";
import type { MarketDataProvider } from "../market/provider";
import { analyzeFinancialHealth, quarterLabel } from "../quant/financials";
import { retrieveDocumentEvidence } from "../rag/service";
import { looksLikeAbstention, looksLikeRefusal } from "./metrics";
import type { EvalGenerator } from "./runner";
import type { EvalSample, GoldenCategory, GoldenQuestion } from "./types";

export function intentForCategory(category: GoldenCategory): IntentType {
  switch (category) {
    case "technical":
      return "market_technical";
    case "event":
      return "news_event";
    case "flow":
    case "out_of_scope":
      return "claim_check";
    case "financial_fact":
    case "valuation":
    case "provider_lag":
      return "company_overview";
    default:
      return "company_overview";
  }
}

export interface RunLiveAnalysisOptions {
  provider?: MarketDataProvider;
  useClassifier?: boolean;
  mode?: AnalysisMode;
}

/**
 * Runs the real analysis pipeline without the report cache so the evaluator
 * measures fresh retrieval, context assembly, and synthesis.
 */
export async function runLiveAnalysisSample(
  question: GoldenQuestion,
  options: RunLiveAnalysisOptions = {}
): Promise<EvalSample> {
  const started = Date.now();
  const mode = options.mode ?? question.mode ?? "quick";
  const symbol = (question.symbol ?? "").toUpperCase().replace(".JK", "");
  if (!/^[A-Z]{4}$/.test(symbol)) {
    throw new Error(`Question ${question.id} requires a valid IDX symbol.`);
  }

  let intent: IntentType;
  let claims: AtomicClaim[] = [];
  if (options.useClassifier) {
    const classification = await classifyInputAndExtractClaims(question.prompt);
    intent = classification.intent;
    claims = classification.claims;
  } else {
    intent = intentForCategory(question.category);
  }

  const provider = options.provider ?? getMarketProvider();
  const evidence = await executeEvidencePlan(provider, symbol, mode, intent, claims);
  const documentEvidence = await retrieveDocumentEvidence(question.prompt, {
    symbol,
    intent,
    limit: 5,
  });
  if (
    documentEvidence.route.useDocuments &&
    documentEvidence.documents.length === 0
  ) {
    evidence.dataLimitations.push(
      "Tidak ada dokumen pendukung (filing/berita) yang ditemukan di indeks."
    );
  }
  const report = await synthesizeIntelligenceReport(
    evidence,
    question.prompt,
    mode,
    intent,
    claims,
    documentEvidence.documents
  );
  const context = buildSynthesisContext(
    evidence,
    claims,
    quarterLabel(evidence.financials.latestPeriodDate),
    documentEvidence.documents
  );
  const answer = [report.directAnswer, report.executiveSummary]
    .filter(Boolean)
    .join("\n\n");

  return {
    answer,
    context,
    contextText: JSON.stringify(context),
    evidenceModules: [...new Set(evidence.evidenceRecords.map((record) => record.module))],
    evidenceIds: evidence.evidenceRecords.map((record) => record.id),
    citations: report.grounding?.citedEvidenceIds ?? [],
    latencyMs: Date.now() - started,
    abstained: question.expectation.shouldAbstain
      ? looksLikeAbstention(answer)
      : undefined,
  };
}

export interface RunLiveComparisonOptions {
  provider?: MarketDataProvider;
}

function compareRatio(value: number | null | undefined): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return `${value.toFixed(2).replace(".", ",")}x`;
}

function compareSide(
  provider: MarketDataProvider,
  symbol: string
) {
  return Promise.all([
    provider
      .getCompanyReport(symbol, ["overview", "valuation", "financials"])
      .catch(() => null),
    provider.getQuarterlyFinancials(symbol, 8).catch(() => null),
  ]).then(([report, quarterly]) => {
    const analysis = analyzeFinancialHealth(quarterly ?? [], report?.financials);
    return { symbol, report, analysis, latest: analysis.latest };
  });
}

/**
 * The comparison route has its own two-symbol context contract. Keep this
 * adapter deterministic so the evaluator checks target/peer data directly
 * instead of asking the single-symbol synthesis path to compare two companies.
 */
export async function runLiveComparisonSample(
  question: GoldenQuestion,
  options: RunLiveComparisonOptions = {}
): Promise<EvalSample> {
  const started = Date.now();
  const targetSymbol = (question.symbol ?? "").toUpperCase().replace(".JK", "");
  const peerSymbol = (question.comparisonSymbol ?? "")
    .toUpperCase()
    .replace(".JK", "");
  if (!/^[A-Z]{4}$/.test(targetSymbol) || !/^[A-Z]{4}$/.test(peerSymbol)) {
    throw new Error(`Question ${question.id} requires two valid IDX symbols.`);
  }

  const provider = options.provider ?? getMarketProvider();
  const [target, peer] = await Promise.all([
    compareSide(provider, targetSymbol),
    compareSide(provider, peerSymbol),
  ]);

  const sideContext = (side: Awaited<ReturnType<typeof compareSide>>) => ({
    symbol: side.symbol,
    name: side.report?.company_name ?? side.symbol,
    valuation: {
      current_pe: side.report?.valuation?.current_pe ?? null,
      current_pb: side.report?.valuation?.current_pb ?? null,
      lastClosePrice: side.report?.valuation?.last_close_price ?? null,
    },
    financials: {
      latestPeriodDate: side.analysis.latestPeriodDate,
      latest: {
        revenue: side.latest?.revenue ?? null,
        netIncome: side.latest?.netIncome ?? null,
        netMarginPct: side.latest?.netMarginPct ?? null,
      },
    },
  });

  const context = {
    target: sideContext(target),
    peer: sideContext(peer),
  };

  const lines = [`Perbandingan ${targetSymbol} vs ${peerSymbol}:`];
  const targetPe = compareRatio(context.target.valuation.current_pe);
  const peerPe = compareRatio(context.peer.valuation.current_pe);
  if (targetPe && peerPe) lines.push(`- PER: ${targetPe} vs ${peerPe}`);
  const targetPb = compareRatio(context.target.valuation.current_pb);
  const peerPb = compareRatio(context.peer.valuation.current_pb);
  if (targetPb && peerPb) lines.push(`- PBV: ${targetPb} vs ${peerPb}`);
  const targetIncome = formatIdr(context.target.financials.latest.netIncome);
  const peerIncome = formatIdr(context.peer.financials.latest.netIncome);
  if (targetIncome && peerIncome) {
    lines.push(`- Laba bersih terbaru: ${targetIncome} vs ${peerIncome}`);
  }
  if (lines.length === 1) {
    lines.push("Data valuasi dan laba belum tersedia untuk perbandingan.");
  }

  return {
    answer: lines.join("\n"),
    context,
    contextText: JSON.stringify(context),
    evidenceModules: [
      ...(context.target.valuation.current_pe !== null ||
      context.peer.valuation.current_pe !== null ||
      context.target.valuation.current_pb !== null ||
      context.peer.valuation.current_pb !== null
        ? ["valuation"]
        : []),
      ...(context.target.financials.latest.netIncome !== null ||
      context.peer.financials.latest.netIncome !== null
        ? ["financials"]
        : []),
    ],
    citations: [],
    latencyMs: Date.now() - started,
    refused: false,
  };
}

export interface LiveEvalOptions {
  analyze?: (input: {
    prompt: string;
    mode?: AnalysisMode;
    confirmedSymbol?: string;
  }) => Promise<AnalysisResult>;
  analyzeSample?: (question: GoldenQuestion) => Promise<EvalSample>;
  comparisonSample?: (question: GoldenQuestion) => Promise<EvalSample>;
  provider?: MarketDataProvider;
  useClassifier?: boolean;
  modeOverride?: AnalysisMode;
}

export function createLiveEvalGenerator(
  options: LiveEvalOptions = {}
): EvalGenerator {
  const analyze = options.analyze ?? runAnalysis;
  const analyzeSample =
    options.analyzeSample ??
    ((question: GoldenQuestion) =>
      runLiveAnalysisSample(question, {
        provider: options.provider,
        useClassifier: options.useClassifier,
        mode: options.modeOverride,
      }));
  const comparisonSample =
    options.comparisonSample ??
    ((question: GoldenQuestion) =>
      runLiveComparisonSample(question, { provider: options.provider }));

  return async (question) => {
    if (question.route === "comparison") {
      return comparisonSample(question);
    }

    if (question.route === "analysis") {
      return analyzeSample(question);
    }

    const started = Date.now();
    const result = await analyze({
      prompt: question.prompt,
      mode: question.mode ?? "quick",
      confirmedSymbol: question.symbol,
    });
    const latencyMs = Date.now() - started;

    if (result.type === "report") {
      const answer = [result.report.directAnswer, result.report.executiveSummary]
        .filter(Boolean)
        .join("\n\n");
      return {
        answer,
        contextText: answer,
        evidenceModules: [
          ...new Set(result.report.evidenceRecords.map((record) => record.module)),
        ],
        evidenceIds: result.report.evidenceRecords.map((record) => record.id),
        citations: result.report.grounding?.citedEvidenceIds ?? [],
        latencyMs,
        refused: looksLikeRefusal(answer),
        abstained: question.expectation.shouldAbstain
          ? looksLikeAbstention(answer)
          : undefined,
      };
    }

    const answer = result.message;
    return {
      answer,
      contextText: answer,
      latencyMs,
      refused: looksLikeRefusal(answer),
      abstained: question.expectation.shouldAbstain
        ? looksLikeAbstention(answer)
        : undefined,
    };
  };
}
