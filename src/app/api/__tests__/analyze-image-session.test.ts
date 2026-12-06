import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifyOwnerCookie } from "@/lib/session/cookie";
import { getSession } from "@/lib/session/store";
import { getSessionReport, reportIdFor } from "@/lib/session/report";

const mocks = vi.hoisted(() => ({
  report: {
    symbol: "BBCA",
    companyName: "Bank Central Asia",
    directAnswer: "Ringkasan",
    technical: { lastPrice: 6100, trendAssessment: "Bullish" },
    financials: {},
    flowLens: { foreignFlow: { recentTrend: "Netral" } },
  } as any,
  cacheMatch: null as any,
  evidenceCalls: 0,
  upserts: [] as unknown[][],
  casConflict: false,
}));

vi.mock("@/lib/agent/analysis-service", () => ({
  runAnalysis: vi.fn(),
}));

vi.mock("@/lib/agent/vision", () => ({
  extractVisionDataWithClaude: async () => ({
    imageType: "chart",
    summary: "Ringkasan gambar",
    extractedData: "Data gambar",
    detectedTicker: null,
  }),
}));

vi.mock("@/lib/agent/classifier", () => ({
  classifyInputAndExtractClaims: async () => ({
    symbol: "BBCA",
    intent: "company_overview",
    isAmbiguous: false,
    claims: [],
    explanation: "image",
  }),
}));

vi.mock("@/lib/agent/coordinator", () => ({
  executeEvidencePlan: async () => {
    mocks.evidenceCalls += 1;
    return {};
  },
}));

vi.mock("@/lib/agent/synthesizer", () => ({
  synthesizeIntelligenceReport: async () => mocks.report,
}));

vi.mock("@/lib/market", () => ({
  getMarketProvider: () => ({}),
}));

vi.mock("@/lib/vector/qdrant", () => ({
  searchSemanticReportCache: async () => mocks.cacheMatch ?? { isMatch: false },
  upsertReportToVectorCache: async (...args: unknown[]) => {
    mocks.upserts.push(args);
    return true;
  },
  getTodayWIB: () => "2026-12-06",
}));

const memoryCache = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/storage/json-cache", () => ({
  cacheGet: async (key: string) => memoryCache.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => {
    memoryCache.set(key, value);
  },
  cacheDel: async (key: string) => {
    memoryCache.delete(key);
  },
  cacheSetIfAbsent: async (key: string, value: unknown) => {
    if (memoryCache.has(key)) return false;
    memoryCache.set(key, value);
    return true;
  },
  cacheCompareAndSet: async (
    key: string,
    expected: unknown,
    next: unknown
  ) => {
    if (mocks.casConflict) return "conflict";
    const current = memoryCache.get(key);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    memoryCache.set(key, next);
    return "ok";
  },
  cacheSetManyIfAbsent: async (
    writes: Array<{ key: string; value: unknown }>
  ) => {
    if (writes.length === 0 || memoryCache.has(writes[0].key)) return false;
    for (const write of writes) memoryCache.set(write.key, write.value);
    return true;
  },
  cacheCompareAndSetAndDelete: async (
    baseKey: string,
    expected: unknown,
    writes: Array<{ key: string; value: unknown }>
  ) => {
    if (mocks.casConflict) return "conflict";
            const current = memoryCache.get(baseKey);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    memoryCache.delete(baseKey);
    for (const write of writes) memoryCache.set(write.key, write.value);
    return "ok";
  },
  cacheCompareAndSetMany: async (
    baseKey: string,
    expected: unknown,
    writes: Array<{ key: string; value: unknown }>
  ) => {
    if (mocks.casConflict) return "conflict";
        const current = memoryCache.get(baseKey);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    for (const write of writes) memoryCache.set(write.key, write.value);
    return "ok";
  },
}));

import { POST } from "../analyze/route";

const SESSION = "chat_image";
const SECRET = "test-secret";
process.env.SESSION_SECRET = SECRET;

function request(confirmedSymbol?: string): NextRequest {
  return new NextRequest("http://localhost/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      prompt: "Analisis gambar ini",
      mode: "quick",
      ...(confirmedSymbol === undefined ? {} : { confirmedSymbol }),
      sessionId: SESSION,
      images: ["data:image/png;base64,AAAA"],
    }),
  });
}

function ownerFrom(response: Response): string | null {
  const header = response.headers.get("set-cookie") || "";
  const match = header.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return verifyOwnerCookie(match?.[1], SECRET);
}

beforeEach(() => {
  mocks.cacheMatch = null;
  mocks.evidenceCalls = 0;
  mocks.upserts.length = 0;
  mocks.casConflict = false;
});

function cachedMatch(): void {
  mocks.cacheMatch = {
    isMatch: true,
    isFresh: true,
    score: 0.95,
    payload: {
      report: { ...mocks.report, companyName: "Cached Bank" },
      capturedDate: "2026-12-05",
    },
  };
}

describe("/api/analyze image report ownership", () => {
  it("stores the final image report under the owner session", async () => {
    const response = await POST(request("BBCA"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessionId).toBe(SESSION);

    const owner = ownerFrom(response);
    expect(owner).toBeTruthy();
    const session = await getSession(owner as string, SESSION);
    expect(session?.activeSymbol).toBe("BBCA");
    const stored = await getSessionReport(owner as string, SESSION);
    expect(stored).toEqual(mocks.report);
    expect(session?.activeReportId).toBe(reportIdFor(stored!));
    expect(session?.messages.map((message) => message.text)).toEqual([
      "Analisis gambar ini",
      "Ringkasan",
    ]);
  });

  it("stores an early cache-hit report under the owner session", async () => {
    cachedMatch();

    const response = await POST(request("BBCA"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessionId).toBe(SESSION);
    expect(body.report.fromVectorCache).toBe(true);
    expect(body.report.cacheScore).toBe(0.95);
    expect(body.report.cacheDate).toBe("2026-12-05");
    expect(mocks.evidenceCalls).toBe(0);

    const owner = ownerFrom(response);
    expect(owner).toBeTruthy();
    const session = await getSession(owner as string, SESSION);
    const stored = await getSessionReport(owner as string, SESSION);
    expect(stored?.companyName).toBe("Cached Bank");
    expect(stored?.fromVectorCache).toBe(true);
    expect(stored?.cacheDate).toBe("2026-12-05");
    expect(session?.activeSymbol).toBe("BBCA");
    expect(session?.activeReportId).toBe(reportIdFor(stored!));
  });

  it("stores a post-classification cache hit when no symbol was supplied", async () => {
    cachedMatch();

    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessionId).toBe(SESSION);
    expect(body.report.fromVectorCache).toBe(true);
    expect(body.report.cacheDate).toBe("2026-12-05");
    expect(mocks.evidenceCalls).toBe(0);

    const owner = ownerFrom(response);
    expect(owner).toBeTruthy();
    const session = await getSession(owner as string, SESSION);
    const stored = await getSessionReport(owner as string, SESSION);
    expect(stored?.companyName).toBe("Cached Bank");
    expect(session?.activeSymbol).toBe("BBCA");
    expect(session?.activeReportId).toBe(reportIdFor(stored!));
  });

  it("returns 409 on a post-classification cache-hit session conflict", async () => {
    cachedMatch();
    mocks.casConflict = true;

    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.code).toBe("session_conflict");
    expect(mocks.evidenceCalls).toBe(0);
  });
});
