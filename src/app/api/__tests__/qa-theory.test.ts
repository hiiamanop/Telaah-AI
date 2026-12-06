import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  signOwnerCookie,
  verifyOwnerCookie,
} from "@/lib/session/cookie";
import { deleteSession, getSession } from "@/lib/session/store";

const mocks = vi.hoisted(() => ({
  theory: vi.fn(async (question: string) => {
    if (question.includes("BBCA")) return null;
    if (question.includes("RSI")) {
      return {
        answer: "RSI mengukur momentum. [theory_test]",
        citations: ["theory_test"],
        hits: [],
        usedFallback: false,
      };
    }
    if (question.includes("rasio perbankan")) {
      return {
        answer: "Rasio perbankan mengukur profitabilitas dan risiko. [theory_bank]",
        citations: ["theory_bank"],
        hits: [],
        usedFallback: false,
      };
    }
    return null;
  }),
  model: vi.fn(async () => "Jawaban berbasis report"),
  mixed: vi.fn(async () => ({
    answer:
      "RSI BBCA 61,9 menunjukkan momentum [ev_mixed_technical]; RSI mengukur momentum [theory_rsi].",
    citations: ["ev_mixed_technical", "theory_rsi"],
    theoryCitations: ["theory_rsi"],
    factCitations: ["ev_mixed_technical"],
    usedFallback: false,
  })),
  mixedHits: [
    {
      score: 1,
      chunk: {
        id: "theory-rsi",
        evidenceId: "theory_rsi",
        documentId: "technical-rsi",
        domain: "technical",
        topic: "rsi",
        title: "RSI",
        section: "Interpretasi",
        text: "RSI mengukur momentum.",
        source: "Telaah research note",
        version: "theory-v1",
        language: "id",
        contentHash: "hash",
        ordinal: 0,
      },
    },
  ],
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
    const current = memoryCache.get(baseKey);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    for (const write of writes) memoryCache.set(write.key, write.value);
    return "ok";
  },
}));

vi.mock("@/lib/theory/answer", () => ({
  answerTheoryQuestion: mocks.theory,
}));

vi.mock("@/lib/theory/mixed", () => ({
  answerMixedQuestion: mocks.mixed,
}));

vi.mock("@/lib/theory/retrieval", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/theory/retrieval")>();
  return {
    ...actual,
    retrieveTheoryKnowledge: async () => mocks.mixedHits,
  };
});

vi.mock("@/lib/agent/openrouter", () => ({
  callOpenRouter: mocks.model,
}));

vi.mock("@/lib/screener/bank-screener", () => ({
  buildBankShortlistMessage: async () => "Bank shortlist",
}));

import { POST } from "../qa/route";

const OWNER = "33333333-3333-4333-8333-333333333333";
const SESSION = "chat_theory";
const SECRET = "test-secret";

process.env.SESSION_SECRET = SECRET;
process.env.OPENROUTER_API_KEY = "test-key";

function report(symbol = "BBCA") {
  return {
    symbol,
    companyName: `${symbol} Tbk`,
    overview: {
      sector: "Keuangan",
      sub_sector: "Bank",
      market_cap: 1_000_000_000_000,
      affiliates: [],
    },
    technical: { lastPrice: 1000, trendAssessment: "Bullish" },
    financials: {
      yoyGrowth: { netIncomePct: 10 },
      latest: { netMarginPct: 20 },
    },
    flowLens: { foreignFlow: { recentTrend: "Netral" } },
    valuation: {
      current_pe: 10,
      current_pb: 2,
      last_close_price: 1000,
    },
    peerLens: { peers: [] },
  } as any;
}

function request(
  question: string,
  owner?: string,
  sessionId = SESSION
): NextRequest {
  return new NextRequest("http://localhost/api/qa", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(owner
        ? {
            cookie: `${SESSION_COOKIE_NAME}=${signOwnerCookie(owner, SECRET)}`,
          }
        : {}),
    },
    body: JSON.stringify({
      question,
      report: report(),
      sessionId,
    }),
  });
}

function ownerFromResponse(response: Response): string {
  const header = response.headers.get("set-cookie") || "";
  const match = header.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  expect(match?.[1]).toBeTruthy();
  const owner = verifyOwnerCookie(match?.[1], SECRET);
  expect(owner).toBeTruthy();
  return owner as string;
}

beforeEach(async () => {
  mocks.theory.mockClear();
  mocks.model.mockClear();
  mocks.mixed.mockClear();
  await deleteSession(OWNER, SESSION);
});

describe("/api/qa theory integration", () => {
  it("returns a cited theory answer without calling the report model", async () => {
    const response = await POST(request("Apa itu RSI?"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toContain("RSI");
    expect(body.citations).toContain("theory_test");
    expect(mocks.theory).toHaveBeenCalledWith("Apa itu RSI?");
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("routes bank concepts through theory before the bank shortlist", async () => {
    const response = await POST(request("Apa itu rasio perbankan?"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toContain("Rasio perbankan");
    expect(body.answer).not.toContain("shortlist");
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("routes mixed interpretation questions through facts and theory", async () => {
    const response = await POST(request("RSI BBCA 72, apa artinya?"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toContain("RSI BBCA");
    expect(body.citations).toContain("theory_rsi");
    expect(body.theoryCitations).toEqual(["theory_rsi"]);
    expect(mocks.mixed).toHaveBeenCalled();
    expect(mocks.theory).toHaveBeenCalled();
    expect(mocks.model).not.toHaveBeenCalled();

    const owner = ownerFromResponse(response);
    const session = await getSession(owner, SESSION);
    expect(session?.messages.map((message) => message.text)).toEqual([
      "RSI BBCA 72, apa artinya?",
      "RSI BBCA 61,9 menunjukkan momentum [ev_mixed_technical]; RSI mengukur momentum [theory_rsi].",
    ]);
  });

  it("does not mix a report with a different issuer", async () => {
    const response = await POST(request("Apakah PER TLKM 14,2x murah?"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toContain("laporan aktif adalah BBCA");
    expect(mocks.mixed).not.toHaveBeenCalled();
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("keeps the bank shortlist ahead of the mixed path", async () => {
    const response = await POST(
      request("Saham bank apa yang murah menurut valuasi?")
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toBe("Bank shortlist");
    expect(mocks.mixed).not.toHaveBeenCalled();
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("refuses trading advice before theory or the report model", async () => {
    const response = await POST(
      request("Apa itu RSI dan sebaiknya saya beli?")
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.answer).toContain("tidak dapat memberikan rekomendasi");
    expect(mocks.theory).not.toHaveBeenCalled();
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("keeps issuer-specific questions on the report path", async () => {
    const response = await POST(request("Harga BBCA sekarang?"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toBe("Jawaban berbasis report");
    expect(mocks.theory).toHaveBeenCalledWith("Harga BBCA sekarang?");
    expect(mocks.model).toHaveBeenCalled();
  });

  it("appends the theory exchange to the server session", async () => {
    const response = await POST(request("Apa itu RSI?"));
    const owner = ownerFromResponse(response);
    const session = await getSession(owner, SESSION);
    expect(session?.messages.map((message) => message.text)).toEqual([
      "Apa itu RSI?",
      "RSI mengukur momentum. [theory_test]",
    ]);
  });
});
