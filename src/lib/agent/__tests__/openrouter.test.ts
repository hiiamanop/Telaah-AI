import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callOpenRouter } from "../openrouter";

describe("local Ollama provider", () => {
  beforeEach(() => {
    vi.stubEnv("LLM_PROVIDER", "local");
    vi.stubEnv("LLM_API_STYLE", "ollama");
    vi.stubEnv("LLM_BASE_URL", "http://ollama.test");
    vi.stubEnv("LLM_API_KEY", "ollama");
    vi.stubEnv("LLM_MODEL", "qwen3:8b");
    vi.stubEnv("LLM_FALLBACK_BASE_URL", "");
    vi.stubEnv("LLM_FALLBACK_MODEL", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("calls the native Ollama chat endpoint with thinking disabled", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            model: "qwen3:8b",
            message: { role: "assistant", content: '{"ok":true}' },
            done: true,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await callOpenRouter<{ ok: boolean }>({
      systemPrompt: "system",
      userPrompt: "user",
      responseFormat: "json",
    });

    expect(result.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://ollama.test/api/chat");
    const body = JSON.parse(String(init?.body)) as {
      think: boolean;
      format: string;
      messages: Array<{ role: string; content: string }>;
      options: { num_predict: number };
    };
    expect(body.think).toBe(false);
    expect(body.format).toBe("json");
    expect(body.messages[0]).toEqual({ role: "system", content: "system" });
    expect(body.messages[1]).toEqual({ role: "user", content: "user" });
    expect(body.options.num_predict).toBe(4000);
  });

  it("strips a trailing /v1 before the native /api/chat path", async () => {
    vi.stubEnv("LLM_BASE_URL", "http://ollama.test/v1");
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            message: { role: "assistant", content: '{"ok":true}' },
          }),
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", fetchMock);

    await callOpenRouter({
      systemPrompt: "s",
      userPrompt: "u",
      responseFormat: "json",
    });

    expect(fetchMock.mock.calls[0][0]).toBe("http://ollama.test/api/chat");
  });
});
