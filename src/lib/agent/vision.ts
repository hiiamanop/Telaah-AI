import { fetchArticleFromUrl, searchLiveWebNews } from "./web-fetcher";

export interface VisionExtractionResult {
  detectedTicker: string | null;
  companyName: string | null;
  imageType: "candlestick_chart" | "broker_summary" | "financial_report" | "news_rumor" | "general";
  extractedData: string;
  summary: string;
  detectedUrl?: string | null;
  newsHeadline?: string | null;
  webArticleContent?: string | null;
}

const SYSTEM_PROMPT = `You are a high-precision Indonesian Stock Exchange (IDX) Vision OCR Analyst.
Your task is to analyze the provided image(s) related to Indonesian stocks (IDX) and extract all factual data.

Carefully inspect the image for:
1. IDX Stock Ticker: Look for 4-letter uppercase tickers (e.g. BBCA, BBRI, ANII, BMRI, TLKM, ASII, DEWA, ADRO, GOTO, BREN, ANTM, CUAN, etc.) or company names.
2. If it's a Candlestick / Technical Chart: Identify the stock ticker, timeframe (1D, 1H, 15m), current price, key support & resistance levels, indicators (RSI value, MACD, Moving Averages like MA20/MA50).
3. If it's a Broker Summary / Done Detail: Identify the stock ticker, date, top buyer brokers (e.g. CC, YP, PD, BK, AK, RX) with volume/value and average price (WAP), top seller brokers, net foreign flow.
4. If it's a Financial Statement / Ratio table: Identify revenue, net profit, YoY/QoQ growth, PER, PBV, DER, EPS.
5. If it's a News Article, Media Screenshot, or Rumor/Post:
   - Identify the exact news headline / title.
   - Look for any visible URL, website link, or media source.
   - Extract all numbers, corporate actions (e.g. suspensi, UMA, tender offer, rights issue, dividen).
   - If the article body is cropped, incomplete, or only shows a headline/preview, set "needsWebFetch": true.

You MUST respond strictly in valid JSON matching this schema:
{
  "detectedTicker": "4-letter ticker string or null if none visible",
  "companyName": "Company name string or null",
  "imageType": "candlestick_chart | broker_summary | financial_report | news_rumor | general",
  "extractedData": "Detailed structured bullet points of all numbers, prices, brokers, or claims read from the image",
  "summary": "Concise 2-3 sentence overview of what the image shows in Indonesian",
  "detectedUrl": "Full URL string if visible in image, or null",
  "newsHeadline": "Exact news headline or article title if present, or null",
  "needsWebFetch": true or false
}`;

interface VisionConfig {
  baseUrl: string;
  model: string;
}

function visionConfig(): VisionConfig {
  const baseUrl = (
    process.env.VISION_BASE_URL ||
    process.env.LLM_BASE_URL ||
    "http://127.0.0.1:11434"
  )
    .trim()
    .replace(/\/v1$/i, "")
    .replace(/\/+$/, "");
  return {
    baseUrl,
    model:
      process.env.VISION_MODEL ||
      process.env.LLM_MODEL ||
      "qwen3.5:9b-q4_K_M",
  };
}

function stripDataUrl(image: string): string {
  return image.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
}

function parseVisionJson(raw: string): Record<string, unknown> {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) text = fenced[1].trim();
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first === -1 || last <= first) {
    throw new Error("Vision response did not contain a JSON object.");
  }
  return JSON.parse(text.slice(first, last + 1)) as Record<string, unknown>;
}

async function extractWithLocalVision(
  images: string[],
  userText: string
): Promise<Record<string, unknown>> {
  const config = visionConfig();
  const response = await fetch(`${config.baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      stream: false,
      think: false,
      format: "json",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: userText,
          images: images.slice(0, 4).map(stripDataUrl),
        },
      ],
      options: {
        temperature: 0.1,
        num_predict: Number(process.env.VISION_MAX_TOKENS || 4000),
        num_ctx: Number(process.env.VISION_CONTEXT_LENGTH || 16384),
      },
    }),
    signal: AbortSignal.timeout(
      Number(process.env.VISION_TIMEOUT_MS || 300_000)
    ),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`Ollama vision error [${response.status}]: ${detail}`);
  }
  const data = (await response.json()) as {
    message?: { content?: string };
  };
  if (!data.message?.content) {
    throw new Error("Ollama vision returned an empty response.");
  }
  return parseVisionJson(data.message.content);
}

/**
 * Vision analysis runs on the local Ollama instance. It never calls OpenRouter.
 */
export async function extractVisionData(
  images: string[],
  userPrompt?: string
): Promise<VisionExtractionResult> {
  if (!images || images.length === 0) {
    return {
      detectedTicker: null,
      companyName: null,
      imageType: "general",
      extractedData: "",
      summary: "",
    };
  }

  const userText = userPrompt?.trim()
    ? `Catatan/Pertanyaan Pengguna: "${userPrompt}"\n\nEkstrak seluruh informasi pasar modal dari gambar terlampir.`
    : "Ekstrak seluruh informasi pasar modal dari gambar terlampir.";

  let parsed: Record<string, unknown>;
  try {
    parsed = await extractWithLocalVision(images, userText);
  } catch (error) {
    console.warn("Local vision extraction failed:", error);
    return {
      detectedTicker: null,
      companyName: null,
      imageType: "general",
      extractedData: "",
      summary: "",
    };
  }

  try {
    const detectedTicker = parsed.detectedTicker
      ? String(parsed.detectedTicker).toUpperCase().trim()
      : null;
    const companyName = parsed.companyName
      ? String(parsed.companyName)
      : null;
    const imageType =
      (parsed.imageType as VisionExtractionResult["imageType"]) ||
      "general";
    let extractedData = String(parsed.extractedData || "");
    const summary = String(parsed.summary || "");
    const detectedUrl = parsed.detectedUrl
      ? String(parsed.detectedUrl)
      : null;
    const newsHeadline = parsed.newsHeadline
      ? String(parsed.newsHeadline)
      : null;
    const needsWebFetch =
      parsed.needsWebFetch === true ||
      (!extractedData && Boolean(newsHeadline));

    let webArticleContent: string | null = null;
    if (detectedUrl) {
      webArticleContent = await fetchArticleFromUrl(detectedUrl);
    }
    if (!webArticleContent && (needsWebFetch || newsHeadline)) {
      webArticleContent = await searchLiveWebNews(
        newsHeadline || summary,
        detectedTicker
      );
    }
    if (webArticleContent) {
      extractedData += `\n\n[Hasil Web Fetch Berita Lengkap Terkini]:\n${webArticleContent}`;
    }

    return {
      detectedTicker,
      companyName,
      imageType,
      extractedData,
      summary,
      detectedUrl,
      newsHeadline,
      webArticleContent,
    };
  } catch (error) {
    console.warn("Vision parsing error:", error);
    return {
      detectedTicker: null,
      companyName: null,
      imageType: "general",
      extractedData: "",
      summary: "",
    };
  }
}

/** @deprecated Use extractVisionData; kept for route compatibility. */
export const extractVisionDataWithClaude = extractVisionData;
