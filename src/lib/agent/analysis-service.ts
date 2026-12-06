import { classifyInputAndExtractClaims } from "./classifier";
import { executeEvidencePlan } from "./coordinator";
import { synthesizeIntelligenceReport } from "./synthesizer";
import { AnalysisMode, CompanyIntelligenceReport } from "./types";
import {
  ADVICE_REFUSAL,
  INJECTION_REFUSAL,
  NO_SYMBOL_MESSAGE,
  conversationalReply,
  detectConversationalIntent,
  detectSectorRequest,
  looksLikeAdviceRequest,
  looksLikePromptInjection,
  sanitizeUserPrompt,
} from "./conversation";
import { buildBankShortlistMessage } from "@/lib/screener/bank-screener";
import { answerTheoryQuestion } from "@/lib/theory/answer";
import { THEORY_VERSION } from "@/lib/theory/corpus";
import {
  extractIssuerMentions,
  retrieveTheoryKnowledge,
  routeMixedTheoryQuery,
} from "@/lib/theory/retrieval";
import { getMarketProvider } from "@/lib/market";
import { hasNewerFundamentalUpdate } from "@/lib/market/financial-overrides";
import {
  getTodayWIB,
  searchSemanticReportCache,
  upsertReportToVectorCache,
} from "@/lib/vector/qdrant";
import { cacheGet, cacheSet, hashKey } from "@/lib/storage/json-cache";
import { reportCacheScope } from "@/lib/vector/cache-scope";
import { searchHarmonicKnowledge } from "@/lib/vector/harmonic-knowledge";
import {
  getDocumentIndexVersion,
  retrieveDocumentEvidence,
} from "@/lib/rag/service";
import { routeDocumentQuery } from "@/lib/rag/retrieval";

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

export function exactTerminalKey(
  prompt: string,
  mode: AnalysisMode,
  symbol: string,
  ragVersion?: string,
  sessionId?: string
): string {
  return `terminal:exact:${getTodayWIB()}:${hashKey(
    `${prompt}|${mode}|${symbol}|${ragVersion ?? "static"}|${reportCacheScope(sessionId)}`
  )}`;
}

function documentCacheVersion(
  prompt: string,
  symbol?: string
): string | undefined {
  const parts: string[] = [];
  if (routeDocumentQuery(prompt, { symbol }).useDocuments) {
    parts.push(getDocumentIndexVersion());
  }
  if (routeMixedTheoryQuery(prompt, { reportActive: Boolean(symbol) }).useTheory) {
    parts.push(`theory:${THEORY_VERSION}`);
  }
  return parts.length > 0 ? parts.join("|") : undefined;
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
  sessionId?: string;
}

export async function runAnalysis(input: AnalysisInput): Promise<AnalysisResult> {
  const { text: prompt, tooLong } = sanitizeUserPrompt(input.prompt);
  const mode: AnalysisMode = input.mode === "quick" ? "quick" : "full";
  const sessionId =
    typeof input.sessionId === "string" && input.sessionId.trim()
      ? input.sessionId.trim()
      : undefined;
  const confirmedSymbol = String(input.confirmedSymbol || "")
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
  if (looksLikeAdviceRequest(prompt)) {
    return { type: "message", message: ADVICE_REFUSAL };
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

  if (!confirmedSymbol) {
    const theoryAnswer = await answerTheoryQuestion(prompt);
    if (theoryAnswer) {
      return { type: "message", message: theoryAnswer.answer };
    }
  }

  const sectorRequest = detectSectorRequest(prompt);
  if (sectorRequest) {
    return { type: "message", message: await buildBankShortlistMessage() };
  }

  const conversationalIntent = detectConversationalIntent(prompt);
  if (conversationalIntent) {
    return { type: "message", message: conversationalReply(conversationalIntent) };
  }

  // Exact prompt cache: avoids even the embedding call for a repeat prompt.
  if (confirmedSymbol && /^[A-Z]{4}$/.test(confirmedSymbol)) {
    const ragVersion = documentCacheVersion(prompt, confirmedSymbol);
    const exactKey = exactTerminalKey(
      prompt,
      mode,
      confirmedSymbol,
      ragVersion,
      sessionId
    );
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
      0.88,
      mode,
      ragVersion,
      sessionId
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

  if (!targetSymbol || !/^[A-Z]{4}$/.test(targetSymbol)) {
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
  const targetRagVersion = documentCacheVersion(prompt, targetSymbol);
  const exactKey = exactTerminalKey(
    prompt,
    mode,
    targetSymbol,
    targetRagVersion,
    sessionId
  );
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
    0.88,
    mode,
    targetRagVersion,
    sessionId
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

  // Step 3: Optional document evidence for narrative questions.
  const documentEvidence = await retrieveDocumentEvidence(prompt, {
    symbol: targetSymbol,
    intent: classification.intent,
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

  const questionTickers = extractIssuerMentions(prompt);
  const mixedRoute = routeMixedTheoryQuery(prompt, {
    reportActive: Boolean(targetSymbol),
  });
  const sameIssuer =
    questionTickers.length === 0 ||
    questionTickers.every((ticker) => ticker === targetSymbol);
  const theoryHits =
    mixedRoute.useTheory && sameIssuer
      ? await retrieveTheoryKnowledge(prompt, {
          limit: 3,
          domains: mixedRoute.domains,
        })
      : [];
  if (mixedRoute.useTheory && !sameIssuer) {
    evidence.dataLimitations.push(
      "Pertanyaan menyebut emiten lain; konteks teori tidak dicampur dengan laporan emiten aktif."
    );
  } else if (mixedRoute.useTheory && theoryHits.length === 0) {
    evidence.dataLimitations.push(
      "Materi teori yang relevan belum tersedia; jawaban dibatasi pada fakta emiten."
    );
  }

  // Step 4: Synthesis Guard & Final Report Generation
  const report = await synthesizeIntelligenceReport(
    evidence,
    prompt,
    mode,
    classification.intent,
    classification.claims,
    documentEvidence.documents,
    theoryHits
  );

  // Step 5: Save the exact prompt result and asynchronously update Qdrant.
  await cacheSet(exactKey, report, 18 * 3600);
  upsertReportToVectorCache(
    prompt,
    targetSymbol,
    report,
    mode,
    targetRagVersion,
    sessionId
  )
    .then((ok) => {
      if (!ok) console.warn("Qdrant vector cache upsert did not complete.");
    })
    .catch((err) => {
      console.warn("Failed to async upsert report to Qdrant:", err);
    });

  return { type: "report", report };
}
