import { afterEach, describe, expect, it, vi } from "vitest";
import { extractVisionData } from "../vision";

const originalBase = process.env.VISION_BASE_URL;
const originalModel = process.env.VISION_MODEL;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalBase === undefined) delete process.env.VISION_BASE_URL;
  else process.env.VISION_BASE_URL = originalBase;
  if (originalModel === undefined) delete process.env.VISION_MODEL;
  else process.env.VISION_MODEL = originalModel;
});

describe("local vision extraction", () => {
  it("posts images to local Ollama and parses JSON", async () => {
    process.env.VISION_BASE_URL = "http://127.0.0.1:11434";
    process.env.VISION_MODEL = "qwen3.5:9b-q4_K_M";
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            message: {
              content:
                '```json\n{"detectedTicker":"bbca","companyName":"Bank Central Asia","imageType":"candlestick_chart","extractedData":"RSI 60","summary":"Chart BBCA","detectedUrl":null,"newsHeadline":null,"needsWebFetch":false}\n```',
            },
          }),
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractVisionData(
      ["data:image/png;base64,AAAA"],
      "Apa isi chart ini?"
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:11434/api/chat");
    const body = JSON.parse(String((init as RequestInit).body));
    expect(body.model).toBe("qwen3.5:9b-q4_K_M");
    expect(body.messages[1].images).toEqual(["AAAA"]);
    expect(body.format).toBe("json");
    expect(result.detectedTicker).toBe("BBCA");
    expect(result.imageType).toBe("candlestick_chart");
    expect(result.extractedData).toContain("RSI 60");
  });

  it("does not call Ollama without images", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await extractVisionData([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.imageType).toBe("general");
    expect(result.extractedData).toBe("");
  });

  it("returns an empty extraction when Ollama fails", async () => {
    const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await extractVisionData([
      "data:image/png;base64,AAAA",
    ]);
    expect(result.detectedTicker).toBeNull();
    expect(result.extractedData).toBe("");
  });
});
