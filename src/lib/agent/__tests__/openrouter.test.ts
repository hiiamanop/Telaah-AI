import { afterEach, describe, expect, it, vi } from "vitest";
import { callOpenRouter, isLlmConfigured } from "../openrouter";

const originalFetch = global.fetch;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("LLM provider routing", () => {
  it("uses native Ollama chat with deterministic options", async () => {
    vi.stubEnv("LLM_PROVIDER", "local");
    vi.stubEnv("LLM_API_STYLE", "ollama");
    vi.stubEnv("LLM_BASE_URL", "http://ollama.internal:11434");
    vi.stubEnv("LLM_MODEL", "qwen3.5:9b-q4_K_M");
    vi.stubEnv("LLM_TIMEOUT_MS", "5000");
    vi.stubEnv("LLM_API_KEY", "ollama");
    vi.stubEnv("LLM_CONTEXT_LENGTH", "16384");

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("http://ollama.internal:11434/api/chat");
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe("qwen3.5:9b-q4_K_M");
      expect(body.stream).toBe(false);
      expect(body.think).toBe(false);
      expect(body.format).toBe("json");
      expect(body.options.num_predict).toBe(3000);
      expect(body.options.num_ctx).toBe(16384);
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBeUndefined();
      return jsonResponse({ message: { content: '{"answer":"ok"}' } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callOpenRouter<{ answer: string }>({
      systemPrompt: "system",
      userPrompt: "user",
    });

    expect(result).toEqual({ answer: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(isLlmConfigured()).toBe(true);
  });

  it("keeps the OpenAI-compatible OpenRouter path", async () => {
    vi.stubEnv("LLM_PROVIDER", "openrouter");
    vi.stubEnv("LLM_API_STYLE", "openai");
    vi.stubEnv("LLM_BASE_URL", "https://openrouter.ai/api/v1");
    vi.stubEnv("LLM_MODEL", "qwen/qwen3.5-397b-a17b");
    vi.stubEnv("LLM_API_KEY", "or-key");
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe("qwen/qwen3.5-397b-a17b");
      expect(body.reasoning).toEqual({ effort: "none" });
      expect(body.response_format).toEqual({ type: "json_object" });
      return jsonResponse({
        choices: [{ message: { content: '{"answer":"ok"}' } }],
        usage: { total_tokens: 12 },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callOpenRouter<{ answer: string }>({
      systemPrompt: "system",
      userPrompt: "user",
    });

    expect(result).toEqual({ answer: "ok" });
  });

  it("falls back to the configured local model after a provider failure", async () => {
    vi.stubEnv("LLM_PROVIDER", "local");
    vi.stubEnv("LLM_API_STYLE", "ollama");
    vi.stubEnv("LLM_BASE_URL", "http://ollama.internal:11434");
    vi.stubEnv("LLM_MODEL", "qwen3.5:9b-q4_K_M");
    vi.stubEnv("LLM_FALLBACK_BASE_URL", "http://ollama.internal:11434");
    vi.stubEnv("LLM_FALLBACK_MODEL", "qwen3:8b");
    vi.stubEnv("LLM_FALLBACK_API_STYLE", "ollama");
    vi.stubEnv("LLM_TIMEOUT_MS", "5000");

    const seenModels: string[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      seenModels.push(body.model);
      if (body.model === "qwen3.5:9b-q4_K_M") {
        return new Response("overloaded", { status: 500 });
      }
      return jsonResponse({ message: { content: '{"answer":"fallback"}' } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callOpenRouter<{ answer: string }>({
      systemPrompt: "system",
      userPrompt: "user",
    });

    expect(result).toEqual({ answer: "fallback" });
    expect(seenModels).toEqual([
      "qwen3.5:9b-q4_K_M",
      "qwen3.5:9b-q4_K_M",
      "qwen3:8b",
    ]);
  });

  it("parses JSON even when the model emits think tags", async () => {
    vi.stubEnv("LLM_PROVIDER", "local");
    vi.stubEnv("LLM_API_STYLE", "ollama");
    vi.stubEnv("LLM_BASE_URL", "http://ollama.internal:11434");
    vi.stubEnv("LLM_MODEL", "qwen3.5:9b-q4_K_M");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          message: {
            content: '<think>hidden</think>\n{"answer":"cleaned"}',
          },
        })
      )
    );

    const result = await callOpenRouter<{ answer: string }>({
      systemPrompt: "system",
      userPrompt: "user",
    });
    expect(result).toEqual({ answer: "cleaned" });
  });
});
