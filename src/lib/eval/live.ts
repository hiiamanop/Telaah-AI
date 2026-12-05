import type { AnalysisMode, AtomicClaim, IntentType } from "../agent/types";
import { classifyInputAndExtractClaims } from "../agent/classifier";
import { executeEvidencePlan } from "../agent/coordinator";
import { buildSynthesisContext } from "../agent/synthesis-context";
import { synthesizeIntelligenceReport } from "../agent/synthesizer";
import { runAnalysis, type AnalysisResult } from "../agent/analysis-service";
import { getMarketProvider } from "../market";
import type { MarketDataProvider } from "../market/provider";
import { quarterLabel } from "../quant/financials";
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

export interface LiveEvalOptions {
  analyze?: (input: {
    prompt: string;
    mode?: AnalysisMode;
    confirmedSymbol?: string;
  }) => Promise<AnalysisResult>;
  analyzeSample?: (question: GoldenQuestion) => Promise<EvalSample>;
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

  return async (question) => {
    if (question.route === "comparison") {
      throw new Error(
        "The comparison route is not wired into the live evaluator yet."
      );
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
