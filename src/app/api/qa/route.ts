import { NextRequest, NextResponse } from "next/server";
import { callOpenRouter } from "@/lib/agent/openrouter";
import { extractVisionDataWithClaude } from "@/lib/agent/vision";
import {
  ADVICE_REFUSAL,
  INJECTION_REFUSAL,
  detectSectorRequest,
  looksLikeAdviceRequest,
  looksLikePromptInjection,
  sanitizeUserPrompt,
} from "@/lib/agent/conversation";
import { buildBankShortlistMessage } from "@/lib/screener/bank-screener";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { CompanyIntelligenceReport } from "@/lib/agent/types";
import { extractValuationMultiples } from "@/lib/sectors/types";
import { getOwnerId, setOwnerCookie } from "@/lib/session/cookie";
import {
  deleteSessionReport,
  getSessionReport,
  reportIdFor,
  storeSessionReport,
} from "@/lib/session/report";
import { answerTheoryQuestion } from "@/lib/theory/answer";
import { answerMixedQuestion } from "@/lib/theory/mixed";
import {
  extractIssuerMentions,
  retrieveTheoryKnowledge,
  routeMixedTheoryQuery,
} from "@/lib/theory/retrieval";
import {
  SessionConflictError,
  appendSessionMessages,
  applyActiveSymbol,
  createSession,
  getSession,
  mutateSession,
  newOwnerId,
  newSessionId,
} from "@/lib/session/store";

function normalizeSymbol(value: string): string {
  return value.toUpperCase().replace(/\.JK$/, "");
}

function isReportEnvelope(
  value: unknown
): value is CompanyIntelligenceReport {
  const report = value as CompanyIntelligenceReport | null;
  return Boolean(
    report &&
      report.symbol &&
      report.technical &&
      report.financials &&
      report.flowLens
  );
}

export async function POST(req: NextRequest) {
  const limited = await guardRateLimit(req, "qa", RATE_LIMIT_RULES.qa);
  if (limited) return limited;

  try {
    const body = await req.json();
    const { text: question } = sanitizeUserPrompt(body.question);
    let report = body.report as CompanyIntelligenceReport | null;
    const history: Array<{ role: "user" | "assistant"; text: string }> = Array.isArray(body.history) ? body.history : [];
    const images: string[] = Array.isArray(body.images) ? body.images : [];

    if (!question && images.length === 0) {
      return NextResponse.json(
        {
          error:
            "Pertanyaan dan laporan lengkap harus disertakan. Laporan mungkin kedaluwarsa; muat ulang emiten.",
        },
        { status: 400 }
      );
    }

    const requestedSessionId =
      typeof body.sessionId === "string" ? body.sessionId : undefined;
    if (
      requestedSessionId !== undefined &&
      !/^[A-Za-z0-9_-]{1,64}$/.test(requestedSessionId)
    ) {
      return NextResponse.json(
        { error: "sessionId tidak valid." },
        { status: 400 }
      );
    }

    if (looksLikePromptInjection(question)) {
      return NextResponse.json({ success: true, answer: INJECTION_REFUSAL });
    }
    if (looksLikeAdviceRequest(question)) {
      return NextResponse.json({ success: true, answer: ADVICE_REFUSAL });
    }

    const ownerId = getOwnerId(req) ?? newOwnerId();
    const sessionId = requestedSessionId ?? newSessionId();
    const storedSession = await getSession(ownerId, sessionId);
    let session =
      storedSession ??
      (await createSession(ownerId, sessionId, {
        discoverable: requestedSessionId !== undefined,
      }));

    const rawStoredReport = await getSessionReport(ownerId, sessionId);
    const storedReport =
      rawStoredReport &&
      isReportEnvelope(rawStoredReport) &&
      session.activeReportId === reportIdFor(rawStoredReport)
        ? rawStoredReport
        : null;
    if (rawStoredReport && !storedReport) {
      await deleteSessionReport(ownerId, sessionId);
    }

    const clientReport = isReportEnvelope(report) ? report : null;
    const storedSymbol = storedReport
      ? normalizeSymbol(storedReport.symbol)
      : null;
    const clientSymbol = clientReport
      ? normalizeSymbol(clientReport.symbol)
      : null;
    if (storedReport && (!clientReport || clientSymbol === storedSymbol)) {
      report = storedReport;
    } else if (clientReport) {
      report = clientReport;
    }

    if (!isReportEnvelope(report)) {
      return NextResponse.json(
        {
          error:
            "Pertanyaan dan laporan lengkap harus disertakan. Laporan mungkin kedaluwarsa; muat ulang emiten.",
        },
        { status: 400 }
      );
    }

    const symbol = normalizeSymbol(report.symbol);
    report = { ...report, symbol };
    let sessionReset = false;
    const bound = await mutateSession(ownerId, sessionId, (current) => {
      const symbolChanged =
        Boolean(current.activeSymbol) && current.activeSymbol !== symbol;
      if (symbolChanged) sessionReset = true;
      return applyActiveSymbol(current, symbol);
    });
    if (!bound) throw new SessionConflictError(sessionId);
    session = bound;

    if (
      !storedReport ||
      normalizeSymbol(storedReport.symbol) !== symbol ||
      session.activeReportId === null
    ) {
      const activeReportId = await storeSessionReport(
        ownerId,
        sessionId,
        report
      );
      const updated = await mutateSession(ownerId, sessionId, (current) => ({
        ...applyActiveSymbol(current, symbol),
        activeReportId,
      }));
      if (!updated) throw new SessionConflictError(sessionId);
      session = updated;
    }

    const safeHistory = history
      .filter(
        (message) =>
          message &&
          (message.role === "user" || message.role === "assistant") &&
          typeof message.text === "string"
      )
      .slice(-6)
      .map((message) => ({
        role: message.role,
        text: message.text.slice(0, 4000),
        at: new Date().toISOString(),
        symbol,
      }));

    if (!sessionReset && session.messages.length === 0 && safeHistory.length > 0) {
      const seeded = await appendSessionMessages(
        ownerId,
        sessionId,
        safeHistory
      );
      if (seeded) session = seeded;
    }

    if (images.length === 0) {
      const theoryAnswer = await answerTheoryQuestion(question);
      if (theoryAnswer) {
        const now = new Date().toISOString();
        await appendSessionMessages(ownerId, sessionId, [
          {
            role: "user",
            text: question || "Pertanyaan teori",
            at: now,
            symbol,
          },
          { role: "assistant", text: theoryAnswer.answer, at: now, symbol },
        ]);
        const response = NextResponse.json({
          success: true,
          answer: theoryAnswer.answer,
          citations: theoryAnswer.citations,
          sessionId,
          sessionReset,
          displayEpoch: session.displayEpoch ?? 0,
        });
        setOwnerCookie(response, ownerId);
        return response;
      }
    }

    if (detectSectorRequest(question)) {
      const response = NextResponse.json({
        success: true,
        answer: await buildBankShortlistMessage(),
        sessionId,
        sessionReset,
        displayEpoch: session.displayEpoch ?? 0,
      });
      setOwnerCookie(response, ownerId);
      return response;
    }

    if (images.length === 0) {
      const questionTickers = extractIssuerMentions(question);
      const mixedRoute = routeMixedTheoryQuery(question, { reportActive: true });
      const sameIssuer =
        questionTickers.length === 0 ||
        questionTickers.every((ticker) => ticker === symbol);
      if (mixedRoute.useTheory && !sameIssuer) {
        const foreign = questionTickers.find((ticker) => ticker !== symbol);
        const answer =
          `Pertanyaan menyebut ${foreign ?? "emiten lain"}, sedangkan laporan aktif adalah ${symbol}. ` +
          `Buka laporan ${foreign ?? "emiten tersebut"} terlebih dahulu agar fakta emiten dan teori tidak tercampur.`;
        const now = new Date().toISOString();
        await appendSessionMessages(ownerId, sessionId, [
          { role: "user", text: question, at: now, symbol },
          { role: "assistant", text: answer, at: now, symbol },
        ]);
        const response = NextResponse.json({
          success: true,
          answer,
          citations: [],
          theoryCitations: [],
          factCitations: [],
          usedFallback: true,
          sessionId,
          sessionReset,
          displayEpoch: session.displayEpoch ?? 0,
        });
        setOwnerCookie(response, ownerId);
        return response;
      }
      if (mixedRoute.useTheory && sameIssuer) {
        const theoryHits = await retrieveTheoryKnowledge(question, {
          limit: 3,
          domains: mixedRoute.domains,
        });
        const mixed = await answerMixedQuestion({
          question,
          report,
          theoryHits,
        });
        const now = new Date().toISOString();
        await appendSessionMessages(ownerId, sessionId, [
          { role: "user", text: question, at: now, symbol },
          { role: "assistant", text: mixed.answer, at: now, symbol },
        ]);
        const response = NextResponse.json({
          success: true,
          answer: mixed.answer,
          citations: mixed.citations,
          theoryCitations: mixed.theoryCitations,
          factCitations: mixed.factCitations,
          usedFallback: mixed.usedFallback,
          sessionId,
          sessionReset,
          displayEpoch: session.displayEpoch ?? 0,
        });
        setOwnerCookie(response, ownerId);
        return response;
      }
    }

    let visionContext = "";
    if (images.length > 0) {
      const visionResult = await extractVisionDataWithClaude(images, question);
      visionContext = `[Temuan Visual Gambar Terlampir (${visionResult.imageType})]:\n${visionResult.summary}\n${visionResult.extractedData}\n\n`;
    }

    const systemPrompt = `Anda adalah Telaah-AI, asisten riset pasar modal Bursa Efek Indonesia (IDX) yang serba tahu, cerdas, mengalir luwes, dan berbasis data.

KEPRIBADIAN & CARA MENJAWAB:
1. LUWES, MENGALIR, DAN TIDAK KAKU:
   - Anda BUKAN bot kaku yang terjebak pada satu emiten saja. Anda adalah analis riset ekosistem pasar modal Indonesia secara utuh.
   - Ketika pengguna menanyakan saham lain yang berhubungan (misal: anak usaha, perusahaan satu grup konglomerasi, rekan satu sektor/industri, atau ekosistem bisnis seperti SCMA, BUKA, GOTO, SAME untuk EMTK; atau BUMI, BRMS untuk Bakrie; atau ASII, UNTR untuk Astra):
     WAJIB ANDA JELASKAN SECARA MENDALAM! Paparkan hubungan kepemilikannya, bandingkan performa masing-masing emiten (valuasi PER/PBV, skala bisnis, pendapatan, laba, kapitalisasi pasar), sajikan tabel komparasi jika perlu, dan berikan wawasan ekosistem bisnis yang komprehensif. DILARANG KERAS menolak, membatasi diri, atau mengatakan "saya hanya memiliki akses satu emiten" / "aturan isolasi konteks".
2. GROUNDING DATA:
   - Jika pengguna menanyakan emiten yang sedang dibuka (${report.symbol}), padukan dengan data pasar modal yang disediakan di bawah.
   - Jika pengguna bertanya konsep investasi umum atau tips trading, jawab secara ramah dan profesional.
3. OBJEKTIF & BERWAWASAN INSTITUSIONAL:
   - Jaga gaya bahasa tetap santai, tajam, profesional, ramah ritel, dan berwawasan institusional tanpa rekomendasi beli/jual ilegal.`;

    const multiples = extractValuationMultiples(report.valuation);
    const recentHistoryText = session.messages
      .filter((message) => message.symbol === symbol)
      .slice(-6)
      .map((message) => `${message.role === "user" ? "Pengguna" : "Copilot"}: ${message.text}`)
      .join("\n");

    const userPrompt = `Konteks Ringkasan Pasar Modal ${report.symbol} (${report.companyName}):
- Sektor / Subsektor: ${report.overview?.sector || "N/A"} / ${report.overview?.sub_sector || "N/A"}
- Harga Terakhir: Rp ${report.technical?.lastPrice || multiples.lastClosePrice || "-"}
- Valuasi: PER ${multiples.pe ? multiples.pe.toFixed(1) + "x" : "-"}, PBV ${multiples.pb ? multiples.pb.toFixed(2) + "x" : "-"}
- Kapitalisasi Pasar: Rp ${((report.overview?.market_cap || 0) / 1e12).toFixed(1)}T
- Pertumbuhan Laba YoY: ${report.financials?.yoyGrowth?.netIncomePct ? report.financials.yoyGrowth.netIncomePct.toFixed(1) + "%" : "-"}
- Net Margin (NPM): ${report.financials?.latest?.netMarginPct ? report.financials.latest.netMarginPct.toFixed(1) + "%" : "-"}
- Arus Broker 5H: ${report.flowLens?.foreignFlow?.recentTrend || "Netral"}
${report.overview?.affiliates?.length ? `- Afiliasi / Grup Konglomerasi: ${report.overview.affiliates.join(", ")}` : ""}
${report.peerLens?.peers?.length ? `- Rekan Sektor Tercatat: ${report.peerLens.peers.map((p) => `${p.symbol} (${p.pe ? p.pe.toFixed(1) + "x" : "-"} PER)`).join(", ")}` : ""}

${visionContext}${recentHistoryText ? `Riwayat Percakapan Sebelumnya:\n${recentHistoryText}\n\n` : ""}Pertanyaan Pengguna: "${question || "Tolong analisis terkait emiten ini."}"`;

    let answer = "";
    if (process.env.OPENROUTER_API_KEY) {
      answer = await callOpenRouter<string>({
        systemPrompt,
        userPrompt,
        responseFormat: "text",
        temperature: 0.2,
      });
    } else {
      // Fallback ringkasan edukatif berbasis data laporan langsung
      answer = `**Berdasarkan data pasar yang tersedia untuk ${report.symbol} (${report.companyName})**:\n\n` +
        `• **Ringkasan:** ${report.directAnswer}\n` +
        `• **Harga & Tren:** Rp ${report.technical.lastPrice.toLocaleString("id-ID")} (${report.technical.trendAssessment})\n` +
        `• **Foreign Flow (Asing):** ${report.flowLens.foreignFlow.recentTrend}\n\n` +
        `*Catatan:* Gunakan menu Studio 360° jika ingin melihat grafik candlestick dan broker summary detail.`;
    }

    const now = new Date().toISOString();
    await appendSessionMessages(ownerId, sessionId, [
      {
        role: "user",
        text: question || "Tolong analisis terkait emiten ini.",
        at: now,
        symbol,
      },
      { role: "assistant", text: answer, at: now, symbol },
    ]);

    const response = NextResponse.json({
      success: true,
      answer,
      sessionId,
      sessionReset,
      displayEpoch: session.displayEpoch ?? 0,
    });
    setOwnerCookie(response, ownerId);
    return response;
  } catch (error: any) {
    if (error instanceof SessionConflictError) {
      return NextResponse.json(
        {
          error: "Sesi sedang diperbarui. Silakan coba lagi.",
          code: "session_conflict",
        },
        { status: 409 }
      );
    }
    console.error("Error in /api/qa:", error);
    return NextResponse.json(
      { error: error.message || "Gagal memproses pertanyaan lanjutan." },
      { status: 500 }
    );
  }
}
