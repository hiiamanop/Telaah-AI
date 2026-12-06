import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEmbedding } from "../embeddings";

function embeddingResponse(dimensions = 4096): Response {
  return new Response(
    JSON.stringify({
      data: [
        {
          embedding: Array.from({ length: dimensions }, (_, index) =>
            index / dimensions
          ),
        },
      ],
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

describe("configurable embeddings", () => {
  beforeEach(() => {
    vi.stubEnv("EMBEDDING_BASE_URL", "https://opencode.test/v1");
    vi.stubEnv("OPENCODE_GO_API_KEY", "test-key");
    vi.stubEnv("EMBEDDING_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("EMBEDDING_MODEL", "qwen3-embedding-8b");
    vi.stubEnv("EMBEDDING_DIMENSIONS", "4096");
    vi.stubEnv("EMBEDDING_QUERY_INSTRUCTION", "Retrieve IDX filing passages.");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uses the configured OpenCode Go endpoint and model", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => embeddingResponse()
    );
    vi.stubGlobal("fetch", fetchMock);

    const vector = await getEmbedding("Kenapa margin turun?", {
      kind: "query",
    });

    expect(vector).toHaveLength(4096);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://opencode.test/v1/embeddings");
    const body = JSON.parse(String(init?.body)) as {
      model: string;
      input: string;
      dimensions: number;
    };
    expect(body.model).toBe("qwen3-embedding-8b");
    expect(body.dimensions).toBe(4096);
    expect(body.input).toContain("Instruct:");
    expect(body.input).toContain("Query:Kenapa margin turun?");
  });

  it("does not add a query instruction to document embeddings", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => embeddingResponse()
    );
    vi.stubGlobal("fetch", fetchMock);

    await getEmbedding("Laporan keuangan 9M 2026", { kind: "document" });

    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init?.body)) as { input: string };
    expect(body.input).not.toContain("Instruct:");
    expect(body.input).toBe("Laporan keuangan 9M 2026");
  });

  it("retries a transient 429 and then succeeds", async () => {
    vi.stubEnv("EMBEDDING_RETRY_BASE_MS", "1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("overloaded", { status: 429 })
      )
      .mockResolvedValueOnce(embeddingResponse());
    vi.stubGlobal("fetch", fetchMock);

    const vector = await getEmbedding("test", { kind: "document" });
    expect(vector).toHaveLength(4096);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null after exhausting retries", async () => {
    vi.stubEnv("EMBEDDING_RETRY_BASE_MS", "1");
    vi.stubEnv("EMBEDDING_MAX_ATTEMPTS", "2");
    const fetchMock = vi.fn(async () =>
      new Response("overloaded", { status: 503 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getEmbedding("test")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null when no embedding key is configured", async () => {
    vi.stubEnv("OPENCODE_GO_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const vector = await getEmbedding("test", { kind: "document" });
    expect(vector).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
