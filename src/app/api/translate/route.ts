import { NextRequest, NextResponse } from "next/server";
import { callOpenRouter } from "@/lib/agent/openrouter";
import { getCachedTranslation, setCachedTranslation } from "@/lib/storage/redis";
import {
  RATE_LIMIT_RULES,
  guardRateLimit,
} from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const limited = await guardRateLimit(
    req,
    "translate",
    RATE_LIMIT_RULES.translate
  );
  if (limited) return limited;

  try {
    const { text, targetLang } = await req.json();

    if (!text || !targetLang) {
      return NextResponse.json({ error: "Missing text or targetLang" }, { status: 400 });
    }

    if (targetLang === "id") {
      return NextResponse.json({ translatedText: text, cached: true });
    }

    // 1. Cek cache Redis / memory
    const cached = await getCachedTranslation(text, targetLang);
    if (cached) {
      return NextResponse.json({ translatedText: cached, cached: true });
    }

    // 2. Translate through the configured LLM provider.
    const langName = targetLang === "zh" ? "Simplified Chinese (简体中文)" : "English";
    let translatedText = text;

    try {
      translatedText = await callOpenRouter<string>({
        systemPrompt: `You are a financial stock market translator. Translate the following Indonesian IDX stock analysis into ${langName}.
CRITICAL RULES:
1. Preserve Indonesian IDX stock tickers (e.g. BBCA, BBRI, DEWA, TLKM, ADRO) exactly as they are.
2. Keep numbers, currencies (Rp, IDR, $, T, B, M), and technical ratio abbreviations (PER, PBV, DER, RSI, WAP, SL, TP, RRR) standard.
3. Keep the tone natural, sharp, and professional for retail traders.
4. Output ONLY the translated text, nothing else.`,
        userPrompt: text,
        responseFormat: "text",
        temperature: 0.1,
        operation: "translate",
      });
    } catch (error) {
      console.warn("Translation model unavailable:", error);
      return NextResponse.json({ translatedText: text, cached: false });
    }

    // Strip leading/trailing triple quotes if the model wraps its output.
    if (translatedText.startsWith('"""') && translatedText.endsWith('"""')) {
      translatedText = translatedText.slice(3, -3).trim();
    }

    // 3. Simpan ke Redis cache permanen
    await setCachedTranslation(text, targetLang, translatedText);

    return NextResponse.json({ translatedText, cached: false });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to translate" }, { status: 500 });
  }
}
