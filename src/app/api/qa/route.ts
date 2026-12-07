import { NextRequest, NextResponse } from "next/server";
import { callOpenRouter, isLlmConfigured } from "@/lib/agent/openrouter";
import { extractVisionDataWithClaude } from "@/lib/agent/vision";
import {
  INJECTION_REFUSAL,
  detectSectorRequest,
  looksLikePromptInjection,
  sanitizeUserPrompt,
} from "@/lib/agent/conversation";
import { buildBankShortlistMessage } from "@/lib/screener/bank-screener";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { CompanyIntelligenceReport } from "@/lib/agent/types";
import { getReport } from "@/lib/storage/report-store";
import { ensureOwner, getOwnerId, setOwnerCookie } from "@/lib/security/owner";
import {
  bodyTooLarge,
  qaRequestSchema,
  validationMessage,
} from "@/lib/security/api-schemas";
import { buildQaPrompts } from "@/lib/agent/qa";
import { extractValidTickers } from "@/lib/agent/chat-router";

export async function POST(req: NextRequest) {
  const limited = await guardRateLimit(
    req,
    "qa",
    RATE_LIMIT_RULES.qa,
    getOwnerId(req) ?? undefined
  );
  if (limited) return limited;

  try {
    if (bodyTooLarge(req)) {
      return NextResponse.json({ error: "Request terlalu besar." }, { status: 413 });
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: "Body JSON tidak valid." }, { status: 400 });
    }

    const parsed = qaRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: validationMessage(parsed.error) },
        { status: 400 }
      );
    }

    const { text: question } = sanitizeUserPrompt(parsed.data.question);
    const history: Array<{ role: "user" | "assistant"; text: string }> =
      parsed.data.history ?? [];
    const images: string[] = parsed.data.images ?? [];

    const { ownerId, isNew } = ensureOwner(req);
    const report: CompanyIntelligenceReport | null = await getReport(
      ownerId,
      parsed.data.reportId
    );
    if (!report) {
      return NextResponse.json(
        {
          error:
            "Laporan tidak ditemukan atau sudah kedaluwarsa. Muat ulang emiten.",
          code: "report_expired",
        },
        { status: 409 }
      );
    }

    if (
      (!question && images.length === 0) ||
      !report.symbol ||
      !report.technical ||
      !report.financials ||
      !report.flowLens
    ) {
      return NextResponse.json(
        {
          error:
            "Pertanyaan dan laporan lengkap harus disertakan. Laporan mungkin kedaluwarsa; muat ulang emiten.",
        },
        { status: 400 }
      );
    }

    if (looksLikePromptInjection(question)) {
      return NextResponse.json({ success: true, answer: INJECTION_REFUSAL });
    }

    const mentionedTickers = extractValidTickers(question);
    const foreignTicker = mentionedTickers.find(
      (ticker) => ticker !== report.symbol.toUpperCase()
    );
    if (foreignTicker) {
      return NextResponse.json({
        success: true,
        answer:
          `Pertanyaan menyebut ${foreignTicker}, sedangkan laporan aktif adalah ${report.symbol}. ` +
          `Buka laporan ${foreignTicker} terlebih dahulu agar fakta emiten tidak tercampur.`,
        sessionReset: false,
      });
    }

    if (detectSectorRequest(question)) {
      return NextResponse.json({
        success: true,
        answer: await buildBankShortlistMessage(),
      });
    }

    let visionContext = "";
    if (images.length > 0) {
      const visionResult = await extractVisionDataWithClaude(images, question);
      visionContext = `[Temuan Visual Gambar Terlampir (${visionResult.imageType})]:\n${visionResult.summary}\n${visionResult.extractedData}\n\n`;
    }

    const { systemPrompt, userPrompt } = buildQaPrompts({
      report,
      question,
      history,
      visionContext,
    });

    const fallbackAnswer =
      `**Berdasarkan data pasar yang tersedia untuk ${report.symbol} (${report.companyName})**:\n\n` +
      `• **Ringkasan:** ${report.directAnswer}\n` +
      `• **Harga & Tren:** Rp ${report.technical.lastPrice.toLocaleString("id-ID")} (${report.technical.trendAssessment})\n` +
      `• **Foreign Flow (Asing):** ${report.flowLens.foreignFlow.recentTrend}\n\n` +
      `*Catatan:* Gunakan menu Studio 360° jika ingin melihat grafik candlestick dan broker summary detail.`;

    let answer = fallbackAnswer;
    if (isLlmConfigured()) {
      try {
        answer = await callOpenRouter<string>({
          systemPrompt,
          userPrompt,
          responseFormat: "text",
          temperature: 0.2,
          operation: "qa",
        });
      } catch (error) {
        console.warn("QA model unavailable; using report summary fallback:", error);
      }
    }

    const response = NextResponse.json({ success: true, answer });
    if (isNew) setOwnerCookie(response, ownerId);
    return response;
  } catch (error: any) {
    console.error("Error in /api/qa:", error);
    return NextResponse.json(
      { error: "Gagal memproses pertanyaan lanjutan." },
      { status: 500 }
    );
  }
}
