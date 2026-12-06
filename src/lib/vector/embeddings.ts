/**
 * Configurable text embedding client.
 *
 * Defaults to OpenRouter for backward compatibility. Set
 * EMBEDDING_BASE_URL/MODEL/API_KEY to use OpenCode Go or a local
 * OpenAI-compatible embedding server.
 */

export type EmbeddingKind = "query" | "document";

export interface EmbeddingOptions {
  kind?: EmbeddingKind;
}

export type EmbeddingFn = (
  text: string,
  options?: EmbeddingOptions
) => Promise<number[] | null>;

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "openai/text-embedding-3-small";
const DEFAULT_QUERY_INSTRUCTION =
  "Given an Indonesian financial research question, retrieve relevant IDX filing passages.";

interface EmbeddingConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  dimensions?: number;
  queryInstruction: string;
}

function readConfig(): EmbeddingConfig {
  const dimensions = Number(process.env.EMBEDDING_DIMENSIONS || 0);
  return {
    baseUrl: (
      process.env.EMBEDDING_BASE_URL ||
      DEFAULT_BASE_URL
    )
      .trim()
      .replace(/\/+$/, ""),
    apiKey:
      process.env.OPENCODE_GO_API_KEY ||
      process.env.EMBEDDING_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      "",
    model: process.env.EMBEDDING_MODEL || DEFAULT_MODEL,
    dimensions: Number.isFinite(dimensions) && dimensions > 0 ? dimensions : undefined,
    queryInstruction:
      process.env.EMBEDDING_QUERY_INSTRUCTION || DEFAULT_QUERY_INSTRUCTION,
  };
}

function prepareInput(
  text: string,
  kind: EmbeddingKind,
  model: string,
  queryInstruction: string
): string {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 8000);
  if (!clean) return "";
  if (kind === "query" && /qwen3-embedding/i.test(model)) {
    return `Instruct: ${queryInstruction}\nQuery:${clean}`;
  }
  return clean;
}

export async function getEmbedding(
  text: string,
  options: EmbeddingOptions = {}
): Promise<number[] | null> {
  const { baseUrl, apiKey, model, dimensions, queryInstruction } =
    readConfig();

  if (!apiKey) {
    console.warn("getEmbedding warning: embedding API key not configured.");
    return null;
  }

  const input = prepareInput(
    text,
    options.kind ?? "document",
    model,
    queryInstruction
  );
  if (!input) return null;

  const configuredAttempts = Number(process.env.EMBEDDING_MAX_ATTEMPTS);
  const configuredDelay = Number(process.env.EMBEDDING_RETRY_BASE_MS);
  const maxAttempts = Number.isFinite(configuredAttempts)
    ? Math.max(1, configuredAttempts)
    : 4;
  const baseDelayMs = Number.isFinite(configuredDelay)
    ? Math.max(1, configuredDelay)
    : 500;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(`${baseUrl}/embeddings`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://telaah360.internal",
          "X-Title": "Telaah 360 Embeddings",
        },
        body: JSON.stringify({
          model,
          input,
          ...(dimensions ? { dimensions } : {}),
        }),
        signal: AbortSignal.timeout(
          Number(process.env.EMBEDDING_TIMEOUT_MS || 60_000)
        ),
      });

      if (res.ok) {
        const json = await res.json();
        const embedding = json?.data?.[0]?.embedding;
        if (Array.isArray(embedding)) {
          if (dimensions && embedding.length !== dimensions) {
            console.warn(
              `Embedding dimension mismatch: expected ${dimensions}, got ${embedding.length}`
            );
          }
          return embedding as number[];
        }
        return null;
      }

      const errText = await res.text().catch(() => "");
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        const retryAfter = Number(res.headers.get("retry-after") || 0);
        const delay = Math.min(
          30_000,
          retryAfter > 0
            ? retryAfter * 1000
            : baseDelayMs * 2 ** (attempt - 1)
        );
        console.warn(
          `Embedding API returned status ${res.status}; retrying in ${delay}ms.`
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      console.warn(`Embedding API returned status ${res.status}: ${errText}`);
      return null;
    } catch (err: unknown) {
      if (attempt < maxAttempts) {
        const delay = Math.min(30_000, baseDelayMs * 2 ** (attempt - 1));
        console.warn(
          `Embedding request failed; retrying in ${delay}ms.`,
          err instanceof Error ? err.message : String(err)
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      console.warn(
        "Failed to generate embedding:",
        err instanceof Error ? err.message : String(err)
      );
      return null;
    }
  }
  return null;
}
