function sanitizeLingArtifacts(raw: string): string {
  // 1. Konversi tanda baca fullwidth / Chinese ke tanda baca standar
  let s = raw
    .replace(/，/g, ",")
    .replace(/：/g, ":")
    .replace(/“|”/g, "\"")
    .replace(/‘|’/g, "'")
    .replace(/【/g, "[")
    .replace(/】/g, "]")
    .replace(/；/g, ";");

  // 2. Bersihkan karakter kanji / Hanzi yang bocor dari tokenizer Ling
  s = s.replace(/[\u4e00-\u9fa5]/g, "");

  // 3. Bersihkan koma ganda atau koma sebelum kurung kurawal
  s = s.replace(/,\s*,/g, ",");
  s = s.replace(/,\s*([}\]])/g, "$1");

  return s;
}

function sanitizeJsonControlChars(raw: string): string {
  let inString = false;
  let escape = false;
  let out = "";

  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === "\\" && inString) {
      escape = !escape;
      out += c;
      continue;
    }
    if (c === "\"" && !escape) {
      inString = !inString;
      out += c;
      continue;
    }
    if (inString) {
      if (c === "\n") {
        out += "\\n";
      } else if (c === "\r") {
        out += "\\r";
      } else if (c === "\t") {
        out += "\\t";
      } else if (c.charCodeAt(0) < 32) {
        out += " ";
      } else {
        out += c;
      }
    } else {
      out += c;
    }
    escape = false;
  }
  return out;
}

function cleanRepetitiveLoops(text: string): string {
  if (!text) return "";
  // 1. Potong jika ada pengulangan kata/token apa pun (termasuk karakter unicode/vietnam/simbol) lebih dari 3x berurutan
  // Contoh: "bersih bersih bersih..." atau "bất bất bất..." atau token aneh
  let cleaned = text.replace(/([^\s]+)(?:\s+\1){3,}/gu, "$1");

  // 2. Jika di akhir string terdapat pola stutter berulang, potong tuntas
  cleaned = cleaned.replace(/(?:\s+[^\s]+){10,}$/u, (tail) => {
    const words = tail.trim().split(/\s+/);
    const unique = new Set(words);
    if (unique.size <= 2 && words.length >= 6) {
      return "";
    }
    return tail;
  });

  return cleaned.trim();
}

function cleanAndParseJson<T = any>(rawContent: string, selectedModel: string): T {
  // 1. Ekstrak dari blok markdown ```json ... ``` bila ada (ambil yang terakhir)
  const regex = /```(?:json)?\s*([\s\S]*?)\s*```/g;
  let match;
  let lastBlock: string | null = null;
  while ((match = regex.exec(rawContent)) !== null) {
    lastBlock = match[1];
  }

  let text = lastBlock || rawContent;

  // 2. Bersihkan tag <think>...</think> jika tersisa
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  // 3. Bersihkan artifak tokenizer Ling
  text = sanitizeLingArtifacts(text);

  // 4. Ambil mulai dari kurung kurawal pertama {
  const firstBrace = text.indexOf("{");
  if (firstBrace === -1) {
    throw new Error(`Tidak ditemukan objek JSON dalam respons model ${selectedModel}`);
  }
  text = text.slice(firstBrace);

  // 5. Potong teks apa pun setelah kurung kurawal terakhir }
  const lastBrace = text.lastIndexOf("}");
  if (lastBrace !== -1) {
    text = text.slice(0, lastBrace + 1);
  }

  // 6. Bersihkan karakter kontrol (newline/tab tanpa escape di dalam string JSON)
  text = sanitizeJsonControlChars(text);
  text = text.replace(/,\s*([}\]])/g, "$1");

  // Coba parse
  try {
    const parsed = JSON.parse(text) as any;
    if (parsed && typeof parsed === "object") {
      if (typeof parsed.directAnswer === "string") {
        parsed.directAnswer = cleanRepetitiveLoops(parsed.directAnswer);
      }
      if (typeof parsed.executiveSummary === "string") {
        parsed.executiveSummary = cleanRepetitiveLoops(parsed.executiveSummary);
      }
    }
    return parsed as T;
  } catch (err1) {
    // 7. Jika masih ada unclosed braces atau quotes, seimbangkan
    let s = text;
    let openBraces = 0;
    let inString = false;
    let escape = false;

    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "\\" && inString) {
        escape = !escape;
        continue;
      }
      if (c === "\"" && !escape) {
        inString = !inString;
      }
      if (!inString) {
        if (c === "{") openBraces++;
        else if (c === "}") openBraces--;
      }
      escape = false;
    }

    if (inString) s += "\"";
    while (openBraces > 0) {
      s += "}";
      openBraces--;
    }

    s = s.replace(/,\s*([}\]])/g, "$1");

    try {
      return JSON.parse(s) as T;
    } catch (err2: any) {
      console.error("Gagal parse JSON setelah repair. Snippet:", s.slice(0, 300));
      throw new Error(`Gagal mem-parsing format JSON dari model ${selectedModel}: ${err2.message}`);
    }
  }
}

export function isLlmConfigured(): boolean {
  const provider = (process.env.LLM_PROVIDER || "openrouter").toLowerCase();
  const style = (
    process.env.LLM_API_STYLE ||
    (provider === "local" || provider === "ollama" ? "ollama" : "openai")
  ).toLowerCase();
  if (style === "ollama") return true;
  return Boolean(process.env.LLM_API_KEY || process.env.OPENROUTER_API_KEY);
}

import { recordLlmUsage } from "@/lib/observability/llm-usage";

type ApiStyle = "ollama" | "openai";

interface LlmConfig {
  style: ApiStyle;
  baseUrl: string;
  apiKey: string;
  model: string;
  label: string;
  timeoutMs: number;
}

interface CallOptions {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  responseFormat?: "json" | "text";
  temperature?: number;
  maxTokens?: number;
  operation?: string;
  onUsage?: (usage: LlmUsage) => void;
}

export interface LlmUsage {
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  totalDurationMs?: number | null;
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function readStyle(value: string | undefined, provider: string): ApiStyle {
  const raw = (value || "").toLowerCase();
  if (raw === "ollama" || raw === "openai") return raw;
  return provider === "local" || provider === "ollama" ? "ollama" : "openai";
}

function primaryConfig(modelOverride?: string): LlmConfig {
  const provider = (process.env.LLM_PROVIDER || "openrouter").toLowerCase();
  const style = readStyle(process.env.LLM_API_STYLE, provider);
  const defaultBase =
    style === "ollama" ? "http://127.0.0.1:11434" : "https://openrouter.ai/api/v1";
  return {
    style,
    baseUrl: normalizeBaseUrl(process.env.LLM_BASE_URL || defaultBase),
    apiKey:
      process.env.LLM_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      "",
    model:
      modelOverride ||
      process.env.LLM_MODEL ||
      process.env.OPENROUTER_MODEL ||
      "qwen/qwen3.5-397b-a17b",
    label: provider,
    timeoutMs:
      Number(process.env.LLM_TIMEOUT_MS || 0) ||
      (style === "ollama" ? 300_000 : 45_000),
  };
}

function fallbackConfig(primary: LlmConfig): LlmConfig | null {
  const baseUrl = process.env.LLM_FALLBACK_BASE_URL?.trim();
  const model = process.env.LLM_FALLBACK_MODEL?.trim();
  if (baseUrl && model) {
    const rawStyle = (
      process.env.LLM_FALLBACK_API_STYLE ||
      (baseUrl.includes("ollama") ? "ollama" : primary.style)
    ).toLowerCase();
    return {
      style: rawStyle === "ollama" ? "ollama" : "openai",
      baseUrl: normalizeBaseUrl(baseUrl),
      apiKey:
        process.env.LLM_FALLBACK_API_KEY ||
        process.env.OPENROUTER_API_KEY ||
        "",
      model,
      label: "fallback",
      timeoutMs:
        Number(process.env.LLM_FALLBACK_TIMEOUT_MS || 0) ||
        (rawStyle === "ollama" ? 300_000 : 45_000),
    };
  }

  // Preserve the historical OpenRouter safety net, but never route a local
  // request to a paid API the operator did not configure.
  if (primary.label === "openrouter" && primary.style === "openai") {
    return {
      ...primary,
      model: "openai/gpt-4o-mini",
      label: "fallback",
    };
  }
  return null;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  let lastError = "";
  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;
      lastStatus = response.status;
      lastError = await response.text().catch(() => response.statusText);
      if (
        attempt === 0 &&
        (response.status === 429 || response.status >= 500)
      ) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      throw new Error(`LLM request failed [${lastStatus}]: ${lastError}`);
    } catch (error: any) {
      if (error instanceof Error && error.message.startsWith("LLM request failed")) {
        throw error;
      }
      lastStatus = 0;
      lastError = error?.message || "request failed";
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
    }
  }
  throw new Error(`LLM request failed [${lastStatus}]: ${lastError}`);
}

function trace(
  event: string,
  model: string,
  startedAt: number,
  usage: unknown,
  extra: Record<string, unknown> = {}
): void {
  if (process.env.LLM_TRACE === "0") return;
  console.info(
    JSON.stringify({
      event,
      model,
      latencyMs: Date.now() - startedAt,
      usage,
      ...extra,
    })
  );
}

function parseContent<T>(
  rawContent: string,
  model: string,
  responseFormat: "json" | "text"
): T {
  const cleaned = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (!cleaned) {
    throw new Error(`Model ${model} mengembalikan respons kosong.`);
  }
  if (responseFormat === "json") {
    return cleanAndParseJson<T>(cleaned, model);
  }
  return cleaned as unknown as T;
}

async function makeOllamaRequest<T>(
  config: LlmConfig,
  options: CallOptions
): Promise<T> {
  const startedAt = Date.now();
  const base = normalizeBaseUrl(config.baseUrl).replace(/\/v1$/i, "");
  const responseFormat = options.responseFormat ?? "json";
  const maxTokens =
    options.maxTokens ?? Number(process.env.LLM_MAX_TOKENS || 3000);

  const payload: Record<string, unknown> = {
    model: config.model,
    stream: false,
    think: false,
    messages: [
      { role: "system", content: options.systemPrompt },
      { role: "user", content: options.userPrompt },
    ],
    options: {
      temperature: options.temperature ?? 0.1,
      num_predict: maxTokens,
      num_ctx: Number(process.env.LLM_CONTEXT_LENGTH || 16384),
      repeat_penalty: 1.05,
    },
  };
  if (responseFormat === "json") payload.format = "json";

  const response = await fetchWithRetry(
    `${base}/api/chat`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(config.apiKey && config.apiKey !== "ollama"
          ? { Authorization: `Bearer ${config.apiKey}` }
          : {}),
      },
      body: JSON.stringify(payload),
    },
    config.timeoutMs
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`Ollama error [${response.status}]: ${detail}`);
  }

  const data = await response.json();
  const usage: LlmUsage = {
    promptTokens: data.prompt_eval_count ?? null,
    completionTokens: data.eval_count ?? null,
    totalTokens:
      typeof data.prompt_eval_count === "number" &&
      typeof data.eval_count === "number"
        ? data.prompt_eval_count + data.eval_count
        : null,
    totalDurationMs: data.total_duration
      ? Math.round(data.total_duration / 1_000_000)
      : null,
  };
  trace("llm_call", config.model, startedAt, usage);
  options.onUsage?.(usage);
  void recordLlmUsage({
    provider: config.label,
    model: config.model,
    operation: options.operation ?? "llm",
    promptTokens: usage.promptTokens ?? null,
    completionTokens: usage.completionTokens ?? null,
    totalTokens: usage.totalTokens ?? null,
    latencyMs: Date.now() - startedAt,
  });

  const rawContent = data?.message?.content;
  if (typeof rawContent !== "string" || !rawContent.trim()) {
    throw new Error(`Ollama mengembalikan respons kosong dari model ${config.model}.`);
  }
  return parseContent<T>(rawContent, config.model, responseFormat);
}

async function makeOpenAiRequest<T>(
  config: LlmConfig,
  options: CallOptions
): Promise<T> {
  const startedAt = Date.now();
  const isOpenRouter =
    config.baseUrl.includes("openrouter.ai") || config.label === "openrouter";
  if (!config.apiKey && !isOpenRouter) {
    throw new Error("LLM_API_KEY tidak ditemukan di environment.");
  }
  if (!config.apiKey && isOpenRouter) {
    throw new Error("OPENROUTER_API_KEY tidak ditemukan di environment.");
  }

  const responseFormat = options.responseFormat ?? "json";
  const maxTokens =
    options.maxTokens ?? Number(process.env.LLM_MAX_TOKENS || 1800);
  const modelToUse = config.model;
  const isReasoningModel = modelToUse.includes("r1");

  const payload: any = {
    model: modelToUse,
    temperature: options.temperature ?? 0.1,
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: options.systemPrompt },
      { role: "user", content: options.userPrompt },
    ],
  };

  if (isOpenRouter) {
    payload.reasoning = { effort: "none" };
    payload.frequency_penalty = 0.3;
    payload.presence_penalty = 0.2;
  }
  if (responseFormat === "json" && !isReasoningModel) {
    payload.response_format = { type: "json_object" };
  }

  const response = await fetchWithRetry(
    `${config.baseUrl}/chat/completions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        ...(isOpenRouter
          ? {
              "HTTP-Referer": "https://telaah360.local",
              "X-Title": "Telaah 360",
            }
          : {}),
      },
      body: JSON.stringify(payload),
    },
    config.timeoutMs
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`${config.label} error [${response.status}]: ${detail}`);
  }

  const data = await response.json();
  const usage: LlmUsage = {
    promptTokens: data.usage?.prompt_tokens ?? null,
    completionTokens: data.usage?.completion_tokens ?? null,
    totalTokens: data.usage?.total_tokens ?? null,
  };
  trace("llm_call", modelToUse, startedAt, usage);
  options.onUsage?.(usage);
  void recordLlmUsage({
    provider: config.label,
    model: modelToUse,
    operation: options.operation ?? "llm",
    promptTokens: usage.promptTokens ?? null,
    completionTokens: usage.completionTokens ?? null,
    totalTokens: usage.totalTokens ?? null,
    latencyMs: Date.now() - startedAt,
  });

  const rawContent = data.choices?.[0]?.message?.content;
  if (typeof rawContent !== "string" || !rawContent.trim()) {
    throw new Error(
      `${config.label} mengembalikan respons kosong dari model ${modelToUse}.`
    );
  }
  return parseContent<T>(rawContent, modelToUse, responseFormat);
}

async function makeRequest<T>(
  config: LlmConfig,
  options: CallOptions
): Promise<T> {
  return config.style === "ollama"
    ? makeOllamaRequest<T>(config, options)
    : makeOpenAiRequest<T>(config, options);
}

export async function callOpenRouter<T = any>(
  options: CallOptions
): Promise<T> {
  const primary = primaryConfig(options.model);
  try {
    return await makeRequest<T>(primary, options);
  } catch (primaryError: any) {
    const fallback = fallbackConfig(primary);
    if (!fallback || fallback.model === primary.model) throw primaryError;
    console.warn(
      `[LLM] ${primary.label}/${primary.model} gagal (${primaryError.message}). ` +
        `Mencoba fallback ${fallback.label}/${fallback.model}...`
    );
    return await makeRequest<T>(fallback, options);
  }
}

