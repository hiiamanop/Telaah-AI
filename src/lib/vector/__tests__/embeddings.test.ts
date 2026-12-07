import { afterEach, describe, expect, it, vi } from "vitest";
import { getEmbedding } from "../embeddings";

const originalFetch = global.fetch;

afterEach(() => {
  vi.unstubAllEnvs();
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("configurable embeddings", () => {
  it("uses the configured provider, model, dimensions, and query instruction", async () => {
    vi.stubEnv("EMBEDDING_BASE_URL", "https://embed.example/v1");
    vi.stubEnv("EMBEDDING_MODEL", "qwen3-embedding-8b");
    vi.stubEnv("EMBEDDING_DIMENSIONS", "4096");
    vi.stubEnv("EMBEDDING_API_KEY", "test-key");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENCODE_GO_API_KEY", "");

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe("qwen3-embedding-8b");
      expect(body.dimensions).toBe(4096);
      expect(body.input).toContain("Instruct:");
      expect(body.input).toContain("Analisis BBCA");
      return new Response(
        JSON.stringify({ data: [{ embedding: [0.1, 0.2, 0.3] }] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const vector = await getEmbedding("Analisis BBCA", { kind: "query" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://embed.example/v1/embeddings");
    expect(vector).toEqual([0.1, 0.2, 0.3]);
  });

  it("falls back to OPENROUTER_API_KEY when no dedicated embedding key is set", async () => {
    vi.stubEnv("EMBEDDING_BASE_URL", "https://openrouter.ai/api/v1");
    vi.stubEnv("EMBEDDING_MODEL", "openai/text-embedding-3-small");
    vi.stubEnv("EMBEDDING_DIMENSIONS", "1536");
    vi.stubEnv("EMBEDDING_API_KEY", "");
    vi.stubEnv("OPENCODE_GO_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "openrouter-key");

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer openrouter-key");
      return new Response(JSON.stringify({ data: [{ embedding: [1, 2] }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const vector = await getEmbedding("ringkasan pasar");

    expect(vector).toEqual([1, 2]);
  });

  it("returns null when no embedding key is configured", async () => {
    vi.stubEnv("EMBEDDING_API_KEY", "");
    vi.stubEnv("OPENCODE_GO_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    await expect(getEmbedding("test")).resolves.toBeNull();
  });
});
