import { fetchArticleFromUrl, searchLiveWebNews } from "./web-fetcher";
import { recordLlmUsage } from "@/lib/observability/llm-usage";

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

interface VisionConfig {
  style: "ollama" | "openai";
  baseUrl: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
}

function visionConfig(): VisionConfig {
  const provider = (
    process.env.VISION_PROVIDER ||
    process.env.LLM_PROVIDER ||
    "openrouter"
  ).toLowerCase();
  const rawStyle = (
    process.env.VISION_API_STYLE ||
    process.env.LLM_API_STYLE ||
    (provider === "local" || provider === "ollama" ? "ollama" : "openai")
  ).toLowerCase();
  const baseUrl = (
    process.env.VISION_BASE_URL ||
    process.env.LLM_BASE_URL ||
    "http://127.0.0.1:11434"
  )
    .trim()
    .replace(/\/+$/, "");
  return {
    style: rawStyle === "ollama" ? "ollama" : "openai",
    baseUrl,
    model:
      process.env.VISION_MODEL ||
      process.env.LLM_MODEL ||
      "qwen3.5:9b-q4_K_M",
    apiKey:
      process.env.VISION_API_KEY ||
      process.env.LLM_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      "",
    timeoutMs: Number(process.env.VISION_TIMEOUT_MS || 300_000),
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

async function extractWithOllamaVision(
  images: string[],
  userText: string,
  systemPrompt: string,
  config: VisionConfig
): Promise<string> {
  const startedAt = Date.now();
  const base = config.baseUrl.replace(/\/v1$/i, "");
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(config.apiKey && config.apiKey !== "ollama"
        ? { Authorization: `Bearer ${config.apiKey}` }
        : {}),
    },
    body: JSON.stringify({
      model: config.model,
      stream: false,
      think: false,
      format: "json",
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: userText,
          images: images.slice(0, 4).map(stripDataUrl),
        },
      ],
      options: {
        temperature: 0.1,
        num_predict: Number(process.env.VISION_MAX_TOKENS || 3000),
        num_ctx: Number(process.env.VISION_CONTEXT_LENGTH || 16384),
      },
    }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`Ollama vision error [${response.status}]: ${detail}`);
  }
  const data = await response.json();
  const content = data?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Ollama vision returned an empty response.");
  }
  void recordLlmUsage({
    provider: "vision",
    model: config.model,
    operation: "vision",
    promptTokens: data?.prompt_eval_count ?? null,
    completionTokens: data?.eval_count ?? null,
    totalTokens:
      typeof data?.prompt_eval_count === "number" &&
      typeof data?.eval_count === "number"
        ? data.prompt_eval_count + data.eval_count
        : null,
    latencyMs: Date.now() - startedAt,
  });
  return content;
}

async function extractWithOpenAiVision(
  images: string[],
  userText: string,
  systemPrompt: string,
  config: VisionConfig,
  model: string
): Promise<string> {
  const startedAt = Date.now();
  const imageContents = images.slice(0, 4).map((image) => ({
    type: "image_url",
    image_url: {
      url: image.startsWith("data:") ? image : `data:image/jpeg;base64,${image}`,
    },
  }));

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://telaah360.local",
      "X-Title": "Telaah 360",
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [{ type: "text", text: userText }, ...imageContents],
        },
      ],
    }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`Vision error [${res.status}]: ${detail}`);
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Vision model returned an empty response.");
  }
  void recordLlmUsage({
    provider: "vision",
    model,
    operation: "vision",
    promptTokens: data?.usage?.prompt_tokens ?? null,
    completionTokens: data?.usage?.completion_tokens ?? null,
    totalTokens: data?.usage?.total_tokens ?? null,
    latencyMs: Date.now() - startedAt,
  });
  return content;
}

/**
 * High-accuracy Vision Analyst using flagship multimodal model.
 * Inspects image(s), extracts all factual data, and if a news article
 * is incomplete or has a URL, automatically performs web fetching.
 */
export async function extractVisionDataWithClaude(
  images: string[],
  userPrompt?: string
): Promise<VisionExtractionResult> {
  const config = visionConfig();
  if (!images || images.length === 0) {
    return {
      detectedTicker: null,
      companyName: null,
      imageType: "general",
      extractedData: "",
      summary: "",
    };
  }

  const systemPrompt = `You are a high-precision Indonesian Stock Exchange (IDX) Vision OCR Analyst.
Your task is to analyze the provided image(s) related to Indonesian stocks (IDX) and extract all factual data.

Carefully inspect the image for:
1. IDX Stock Ticker: Look for 4-letter uppercase tickers (e.g. BBCA, BBRI, ANII, BMRI, TLKM, ASII, DEWA, ADRO, GOTO, BREN, ANTM, CUAN, etc.) or company names.
2. If it's a Candlestick / Technical Chart: Identify the stock ticker, timeframe (1D, 1H, 15m), current price, key support & resistance levels, indicators (RSI value, MACD, Moving Averages like MA20/MA50).
3. If it's a Broker Summary / Done Detail: Identify the stock ticker, date, top buyer brokers (e.g. CC, YP, PD, BK, AK, RX) with volume/value and average price (WAP), top seller brokers, net foreign flow.
4. If it's a Financial Statement / Ratio table: Identify revenue, net profit, YoY/QoQ growth, PER, PBV, DER, EPS.
5. If it's a News Article, Media Screenshot, or Rumor/Post:
   - Identify the exact news headline / title.
   - Look for any visible URL, website link, or media source (e.g. cnbcindonesia.com, kontan.co.id, bisnis.com, emitennews.com, etc.).
   - Extract all numbers, corporate actions (e.g. suspensi, UMA, tender offer, rights issue, dividen).
   - If the article body is cropped, incomplete, or only shows a headline/preview, set "needsWebFetch": true so full live news can be fetched.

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

  const userText = userPrompt?.trim()
    ? `Catatan/Pertanyaan Pengguna: "${userPrompt}"\n\nEkstrak seluruh informasi pasar modal dari gambar terlampir.`
    : "Ekstrak seluruh informasi pasar modal dari gambar terlampir.";

  const modelsToTry = (
    config.style === "ollama"
      ? [config.model, process.env.VISION_FALLBACK_MODEL]
      : [
          config.model,
          ...(config.baseUrl.includes("openrouter.ai")
            ? ["openai/gpt-4o"]
            : []),
        ]
  ).filter((value): value is string => Boolean(value));

  let rawContent: string | null = null;

  for (const modelName of modelsToTry) {
    try {
      rawContent =
        config.style === "ollama"
          ? await extractWithOllamaVision(images, userText, systemPrompt, {
              ...config,
              model: modelName,
            })
          : await extractWithOpenAiVision(
              images,
              userText,
              systemPrompt,
              config,
              modelName
            );
      if (rawContent) break;
    } catch (err) {
      console.warn(`Vision model ${modelName} failed, attempting next model:`, err);
    }
  }

  if (!rawContent) {
    return {
      detectedTicker: null,
      companyName: null,
      imageType: "general",
      extractedData: "",
      summary: "",
    };
  }

  try {
    const parsed = parseVisionJson(rawContent) as {
      detectedTicker?: string;
      companyName?: string;
      imageType?: VisionExtractionResult["imageType"];
      extractedData?: string;
      summary?: string;
      detectedUrl?: string;
      newsHeadline?: string;
      needsWebFetch?: boolean;
    };
    const detectedTicker = parsed.detectedTicker ? parsed.detectedTicker.toUpperCase().trim() : null;
    const companyName = parsed.companyName || null;
    const imageType = parsed.imageType || "general";
    let extractedData = parsed.extractedData || "";
    const summary = parsed.summary || "";
    const detectedUrl = parsed.detectedUrl || null;
    const newsHeadline = parsed.newsHeadline || null;
    const needsWebFetch = parsed.needsWebFetch === true || (!extractedData && !!newsHeadline);

    // Feature: Automatic Web Fetching if article content is missing or URL detected
    let webArticleContent: string | null = null;

    if (detectedUrl) {
      webArticleContent = await fetchArticleFromUrl(detectedUrl);
    }

    if (!webArticleContent && (needsWebFetch || newsHeadline)) {
      webArticleContent = await searchLiveWebNews(newsHeadline || summary, detectedTicker);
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
  } catch (err) {
    console.warn("Vision parsing error:", err);
    return {
      detectedTicker: null,
      companyName: null,
      imageType: "general",
      extractedData: "",
      summary: "",
    };
  }
}
