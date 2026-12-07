import { classifyInputAndExtractClaims } from "./classifier";
import { executeEvidencePlan } from "./coordinator";
import { synthesizeIntelligenceReport } from "./synthesizer";
import {
  AnalysisMode,
  CompanyIntelligenceReport,
  REPORT_DATA_VERSION,
} from "./types";
import {
  INJECTION_REFUSAL,
  NO_SYMBOL_MESSAGE,
  conversationalReply,
  detectConversationalIntent,
  looksLikePromptInjection,
  sanitizeUserPrompt,
} from "./conversation";
import { buildBankShortlistMessage } from "@/lib/screener/bank-screener";
import { buildStockIdeasMessage } from "@/lib/screener/stock-ideas";
import { answerGeneralQuestion, compareGuidance } from "./general-answer";
import { routeInput } from "./router";
import { getMarketProvider } from "@/lib/market";
import { isKnownTicker } from "@/lib/market/ticker-registry";
import { hasNewerFundamentalUpdate } from "@/lib/market/financial-overrides";
import {
  SEMANTIC_CACHE_THRESHOLD,
  getTodayWIB,
  searchSemanticReportCache,
  upsertReportToVectorCache,
} from "@/lib/vector/qdrant";
import { cacheGet, cacheSet, hashKey } from "@/lib/storage/json-cache";
import { searchHarmonicKnowledge } from "@/lib/vector/harmonic-knowledge";

const HARMONIC_TERMS =
  /harmonic|prz|gartley|bat|butterfly|crab|shark|cypher/i;
const HARMONIC_LEARNING_TERMS =
  /apa itu|jelaskan|cara|aturan|pengertian|definisi|ratio|invalidasi|invalidation|entry|risk|belajar|mitos/i;

function harmonicKnowledgeReply(
  prompt: string,
  hits: Awaited<ReturnType<typeof searchHarmonicKnowledge>>
): string | null {
  if (hits.length === 0) return null;
  const top = hits.slice(0, 3);
  return [
    "📚 **Harmonic knowledge**",
    ...top.map(
      (hit) =>
        `**${hit.doc.pattern} · ${hit.doc.title}**\n${hit.doc.content}\nSumber: ${hit.doc.source}`
    ),
  ].join("\n\n");
}

function exactTerminalKey(
  prompt: string,
  mode: AnalysisMode,
  symbol: string,
  ownerId?: string
): string {
  const model = process.env.LLM_MODEL || process.env.OPENROUTER_MODEL || "qwen/qwen3.5-397b-a17b";
  return `terminal:exact:v2:${getTodayWIB()}:${hashKey(
    `${prompt}|${mode}|${symbol}|${REPORT_DATA_VERSION}|${model}|${ownerId ?? "public"}`
  )}`;
}

export type AnalysisResult =
  | { type: "error"; status: number; message: string }
  | { type: "message"; message: string }
  | {
      type: "confirmation";
      candidateSymbol: string;
      message: string;
      classification: unknown;
    }
  | { type: "report"; report: CompanyIntelligenceReport };

export interface AnalysisInput {
  prompt: unknown;
  mode?: AnalysisMode | string;
  confirmedSymbol?: unknown;
  ownerId?: string;
}

export async function runAnalysis(input: AnalysisInput): Promise<AnalysisResult> {
  const { text: prompt, tooLong } = sanitizeUserPrompt(input.prompt);
  const mode: AnalysisMode = input.mode === "quick" ? "quick" : "full";
  const ownerId = input.ownerId;
  let confirmedSymbol = String(input.confirmedSymbol || "")
    .trim()
    .toUpperCase()
    .replace(".JK", "");

  if (!prompt) {
    return {
      type: "error",
      status: 400,
      message: "Prompt atau teks analisis tidak boleh kosong.",
    };
  }
  if (tooLong) {
    return {
      type: "error",
      status: 400,
      message: "Prompt terlalu panjang (maksimal 4000 karakter).",
    };
  }
  if (looksLikePromptInjection(prompt)) {
    return { type: "message", message: INJECTION_REFUSAL };
  }

  if (
    !confirmedSymbol &&
    HARMONIC_TERMS.test(prompt) &&
    HARMONIC_LEARNING_TERMS.test(prompt)
  ) {
    const hits = await searchHarmonicKnowledge(prompt, { limit: 3 });
    const reply = harmonicKnowledgeReply(prompt, hits);
    if (reply) return { type: "message", message: reply };
  }

  const route = await routeInput(prompt, confirmedSymbol);

  if (route.intent === "injection") {
    return { type: "message", message: INJECTION_REFUSAL };
  }
  if (route.intent === "sector_screen") {
    return { type: "message", message: await buildBankShortlistMessage() };
  }
  if (route.intent === "stock_ideas") {
    return { type: "message", message: await buildStockIdeasMessage() };
  }
  if (route.intent === "smalltalk") {
    const intent = detectConversationalIntent(prompt) ?? "greeting";
    return { type: "message", message: conversationalReply(intent) };
  }
  if (route.intent === "company_compare") {
    return { type: "message", message: compareGuidance(route.symbols) };
  }
  if (
    route.intent === "education" ||
    route.intent === "market_overview" ||
    route.intent === "portfolio_review" ||
    route.intent === "general_finance" ||
    route.intent === "out_of_scope"
  ) {
    return {
      type: "message",
      message: await answerGeneralQuestion({
        intent: route.intent,
        question: prompt,
      }),
    };
  }
  if (
    route.intent === "company_analysis" &&
    !confirmedSymbol &&
    route.symbols[0]
  ) {
    confirmedSymbol = route.symbols[0];
  }

  // Exact prompt cache: avoids even the embedding call for a repeat prompt.
  if (confirmedSymbol && /^[A-Z]{4}$/.test(confirmedSymbol)) {
    const exactKey = exactTerminalKey(prompt, mode, confirmedSymbol, ownerId);
    const exact = await cacheGet<CompanyIntelligenceReport>(exactKey);
    if (
      exact &&
      !hasNewerFundamentalUpdate(confirmedSymbol, exact.fundamentalUpdate?.periodEnd)
    ) {
      return {
        type: "report",
        report: {
          ...exact,
          fromVectorCache: true,
          cacheScore: 1,
          cacheDate: getTodayWIB(),
        },
      };
    }
    const cacheCheck = await searchSemanticReportCache(
      prompt,
      confirmedSymbol,
      SEMANTIC_CACHE_THRESHOLD,
      mode,
      ownerId
    );
    if (
      cacheCheck.isMatch &&
      cacheCheck.isFresh &&
      cacheCheck.payload?.report &&
      !hasNewerFundamentalUpdate(
        confirmedSymbol,
        cacheCheck.payload.report.fundamentalUpdate?.periodEnd
      )
    ) {
      await cacheSet(exactKey, cacheCheck.payload.report, 18 * 3600);
      return {
        type: "report",
        report: {
          ...cacheCheck.payload.report,
          fromVectorCache: true,
          cacheScore: Number(cacheCheck.score.toFixed(3)),
          cacheDate: cacheCheck.payload.capturedDate,
        },
      };
    }
  }

  // Step 1: Input Classification & Claim Extraction
  // Fast-path: Jika confirmedSymbol sudah valid dan prompt hanya berupa lookup emiten standar, bypass LLM classifier
  let classification: any;
  const isDirectLookup =
    confirmedSymbol &&
    /^[A-Z]{4}$/.test(confirmedSymbol) &&
    (prompt.includes("Analisis komprehensif emiten") || prompt.trim() === confirmedSymbol);

  if (isDirectLookup) {
    classification = {
      symbol: confirmedSymbol,
      intent: "company_overview",
      isAmbiguous: false,
      claims: [],
      explanation: `Direct lookup for ${confirmedSymbol}`,
    };
  } else {
    classification = await classifyInputAndExtractClaims(prompt);
  }

  const targetSymbol = confirmedSymbol || classification.symbol;

  if (
    !targetSymbol ||
    !/^[A-Z]{4}$/.test(targetSymbol) ||
    !isKnownTicker(targetSymbol)
  ) {
    const candidateSymbol = String(classification.symbol || "")
      .toUpperCase()
      .replace(".JK", "");
    if (/^[A-Z]{4}$/.test(candidateSymbol)) {
      return {
        type: "confirmation",
        candidateSymbol,
        message:
          "Tidak dapat mendeteksi kode saham IDX 4 huruf secara pasti. Silakan konfirmasi kode saham.",
        classification,
      };
    }
    return { type: "message", message: NO_SYMBOL_MESSAGE };
  }

  // Step 1b: Exact cache, then semantic vector cache with targetSymbol.
  const exactKey = exactTerminalKey(prompt, mode, targetSymbol, ownerId);
  const exact = await cacheGet<CompanyIntelligenceReport>(exactKey);
  if (
    exact &&
    !hasNewerFundamentalUpdate(targetSymbol, exact.fundamentalUpdate?.periodEnd)
  ) {
    return {
      type: "report",
      report: {
        ...exact,
        fromVectorCache: true,
        cacheScore: 1,
        cacheDate: getTodayWIB(),
      },
    };
  }
  const cacheHit = await searchSemanticReportCache(
    prompt,
    targetSymbol,
    SEMANTIC_CACHE_THRESHOLD,
    mode,
    ownerId
  );
  if (
    cacheHit.isMatch &&
    cacheHit.isFresh &&
    cacheHit.payload?.report &&
    !hasNewerFundamentalUpdate(
      targetSymbol,
      cacheHit.payload.report.fundamentalUpdate?.periodEnd
    )
  ) {
    await cacheSet(exactKey, cacheHit.payload.report, 18 * 3600);
    return {
      type: "report",
      report: {
        ...cacheHit.payload.report,
        fromVectorCache: true,
        cacheScore: Number(cacheHit.score.toFixed(3)),
        cacheDate: cacheHit.payload.capturedDate,
      },
    };
  }

  // Step 2: Coordinator & Evidence Collection (Cache Miss / Stale Day)
  const provider = getMarketProvider();
  const evidence = await executeEvidencePlan(
    provider,
    targetSymbol,
    mode,
    classification.intent,
    classification.claims
  );

  // Step 3: Synthesis Guard & Final Report Generation
  const report = await synthesizeIntelligenceReport(
    evidence,
    prompt,
    mode,
    classification.intent,
    classification.claims
  );

  // Step 4: Save the exact prompt result and asynchronously update Qdrant.
  await cacheSet(exactKey, report, 18 * 3600);
  upsertReportToVectorCache(prompt, targetSymbol, report, mode, ownerId)
    .then((ok) => {
      if (!ok) console.warn("Qdrant vector cache upsert did not complete.");
    })
    .catch((err) => {
      console.warn("Failed to async upsert report to Qdrant:", err);
    });

  return { type: "report", report };
}
