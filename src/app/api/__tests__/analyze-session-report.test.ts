import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  signOwnerCookie,
  verifyOwnerCookie,
} from "@/lib/session/cookie";
import {
  createSession,
  deleteSession,
  getSession,
  listSessionSummaries,
  saveSession,
} from "@/lib/session/store";
import { getSessionReport } from "@/lib/session/report";

const report = {
  symbol: "BBCA",
  companyName: "Bank Central Asia",
  directAnswer: "Ringkasan BBCA",
  dataSource: "open-market",
  dataVersion: 1,
  technical: { lastPrice: 6100, trendAssessment: "Bullish" },
  financials: {},
  flowLens: { foreignFlow: { recentTrend: "Netral" } },
} as any;

const analysisMocks = vi.hoisted(() => ({
  inputs: [] as Array<{ sessionId?: string }>,
  result: null as any,
}));
const casState = vi.hoisted(() => ({ forceConflict: false }));

vi.mock("@/lib/agent/analysis-service", () => ({
  runAnalysis: async (input: { sessionId?: string }) => {
    analysisMocks.inputs.push(input);
    return analysisMocks.result ?? { type: "report", report };
  },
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
    if (casState.forceConflict) return "conflict";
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
    if (casState.forceConflict) return "conflict";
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
    if (casState.forceConflict) return "conflict";
        const current = memoryCache.get(baseKey);
    if (current === undefined) return "missing";
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "conflict";
    for (const write of writes) memoryCache.set(write.key, write.value);
    return "ok";
  },
}));

import { POST } from "../analyze/route";

const OWNER = "66666666-6666-4666-8666-666666666666";
const SESSION = "chat_active";
const SECRET = "test-secret";
process.env.SESSION_SECRET = SECRET;

function request(sessionId = SESSION): NextRequest {
  return new NextRequest("http://localhost/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      prompt: "Analisis BBCA",
      mode: "quick",
      confirmedSymbol: "BBCA",
      sessionId,
    }),
  });
}

function requestFor(
  prompt: string,
  symbol: string,
  owner?: string
): NextRequest {
  return new NextRequest("http://localhost/api/analyze", {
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
      prompt,
      mode: "quick",
      confirmedSymbol: symbol,
      sessionId: SESSION,
    }),
  });
}

function requestWithoutSession(): NextRequest {
  return new NextRequest("http://localhost/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      prompt: "Analisis BBCA",
      mode: "quick",
      confirmedSymbol: "BBCA",
    }),
  });
}

function ownerFrom(response: Response): string | null {
  const header = response.headers.get("set-cookie") || "";
  const match = header.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return verifyOwnerCookie(match?.[1], SECRET);
}

beforeEach(async () => {
  casState.forceConflict = false;
  analysisMocks.result = null;
  await deleteSession(OWNER, SESSION);
});

describe("/api/analyze active report", () => {
  it("stores the report and binds it to the owner session", async () => {
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.report.symbol).toBe("BBCA");
    expect(body.sessionId).toBe(SESSION);
    expect(analysisMocks.inputs.at(-1)?.sessionId).toBe(SESSION);

    const header = response.headers.get("set-cookie") || "";
    const match = header.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
    const owner = verifyOwnerCookie(match?.[1], SECRET);
    expect(owner).toBeTruthy();

    const session = await getSession(owner as string, SESSION);
    expect(session?.activeSymbol).toBe("BBCA");
    expect(session?.activeReportId).not.toBeNull();
    expect(session?.messages.map((message) => message.text)).toEqual([
      "Analisis BBCA",
      "Ringkasan BBCA",
    ]);
    expect(session?.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(await getSessionReport(owner as string, SESSION)).toEqual(report);
  });

  it("stores a conversational analysis turn", async () => {
    analysisMocks.result = {
      type: "message",
      message: "Halo, ada yang bisa dibantu?",
    };

    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessionId).toBe(SESSION);

    const owner = ownerFrom(response);
    const session = await getSession(owner as string, SESSION);
    expect(session?.messages.map((message) => message.text)).toEqual([
      "Analisis BBCA",
      "Halo, ada yang bisa dibantu?",
    ]);
  });

  it("does not index analysis sessions created without a client session id", async () => {
    const response = await POST(requestWithoutSession());
    const body = await response.json();
    const owner = ownerFrom(response);

    expect(await listSessionSummaries(owner as string)).toEqual([]);
    const session = await getSession(owner as string, body.sessionId);
    expect(session?.discoverable).toBe(false);
    expect(session?.messages).toHaveLength(2);
  });

  it("rejects an invalid session id", async () => {
    const response = await POST(request("../escape"));
    expect(response.status).toBe(400);
  });

  it("returns 409 when the session write keeps conflicting", async () => {
    casState.forceConflict = true;
    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.code).toBe("session_conflict");
  });

  it("keeps the transcript and display while clearing issuer state on a symbol switch", async () => {
    const created = await createSession(OWNER, SESSION);
    await saveSession({
      ...created,
      activeSymbol: "BBCA",
      activeReportId: "old-report",
      messages: [
        { role: "user", text: "Analisis BBCA", at: "2026-12-06T00:00:00.000Z" },
        { role: "assistant", text: "Ringkasan BBCA", at: "2026-12-06T00:01:00.000Z" },
      ],
      displayMessages: [
        {
          id: "old",
          sender: "assistant",
          text: "Kartu BBCA",
          timestamp: "13:55",
          stockCard: { symbol: "BBCA" },
        },
      ],
      displayEpoch: 0,
    });

    analysisMocks.result = {
      type: "report",
      report: {
        ...report,
        symbol: "BBRI",
        companyName: "Bank Rakyat Indonesia",
        directAnswer: "Ringkasan BBRI",
      },
    };

    const response = await POST(requestFor("Analisis BBRI", "BBRI", OWNER));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessionReset).toBe(true);
    expect(body.displayEpoch).toBe(0);

    const owner = ownerFrom(response);
    const session = await getSession(owner as string, SESSION);
    expect(session?.activeSymbol).toBe("BBRI");
    expect(session?.displayMessages).toHaveLength(1);
    expect(session?.displayMessages?.[0].stockCard?.symbol).toBe("BBCA");
    expect(session?.displayEpoch).toBe(0);
    expect(session?.messages.map((message) => message.text)).toEqual([
      "Analisis BBCA",
      "Ringkasan BBCA",
      "Analisis BBRI",
      "Ringkasan BBRI",
    ]);
  });
});
