import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  signOwnerCookie,
} from "@/lib/session/cookie";
import {
  createSession,
  deleteSession,
  getSession,
  saveSession,
} from "@/lib/session/store";
import {
  deleteSessionReport,
  getSessionReport,
  storeSessionReport,
} from "@/lib/session/report";

const mocks = vi.hoisted(() => ({
  prompts: [] as string[],
}));
const casState = vi.hoisted(() => ({ forceConflict: false }));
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

vi.mock("@/lib/agent/openrouter", () => ({
  callOpenRouter: async ({ userPrompt }: { userPrompt: string }) => {
    mocks.prompts.push(userPrompt);
    return "Report answer";
  },
}));

import { POST } from "../qa/route";

const OWNER = "77777777-7777-4777-8777-777777777777";
const OTHER_OWNER = "88888888-8888-4888-8888-888888888888";
const SESSION = "chat_report";
const SECRET = "test-secret";
process.env.SESSION_SECRET = SECRET;
process.env.OPENROUTER_API_KEY = "test-key";

function report(symbol: string, companyName = `${symbol} Tbk`) {
  return {
    symbol,
    companyName,
    directAnswer: "stored answer",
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
  owner: string,
  bodyReport?: unknown
): NextRequest {
  return new NextRequest("http://localhost/api/qa", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `${SESSION_COOKIE_NAME}=${signOwnerCookie(owner, SECRET)}`,
    },
    body: JSON.stringify({
      question,
      sessionId: SESSION,
      ...(bodyReport === undefined ? {} : { report: bodyReport }),
    }),
  });
}

async function bindReport(
  owner: string,
  value: ReturnType<typeof report>
): Promise<void> {
  const session = await createSession(owner, SESSION);
  const activeReportId = await storeSessionReport(owner, SESSION, value);
  await saveSession({
    ...session,
    activeSymbol: value.symbol.toUpperCase(),
    activeReportId,
  });
}

beforeEach(async () => {
  mocks.prompts.length = 0;
  casState.forceConflict = false;
  await deleteSession(OWNER, SESSION);
  await deleteSession(OTHER_OWNER, SESSION);
  await deleteSessionReport(OWNER, SESSION);
  await deleteSessionReport(OTHER_OWNER, SESSION);
});

describe("/api/qa active report", () => {
  it("answers without a client report when the session owns one", async () => {
    await bindReport(OWNER, report("BBCA"));

    const response = await POST(request("Harga BBCA sekarang?", OWNER));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.answer).toBe("Report answer");
  });

  it("does not use another owner's session report", async () => {
    await bindReport(OWNER, report("BBCA"));

    const response = await POST(request("Harga BBCA sekarang?", OTHER_OWNER));
    expect(response.status).toBe(400);
  });

  it("lets the session report win over a same-symbol client report", async () => {
    await bindReport(OWNER, report("BBCA", "Stored Bank"));

    await POST(
      request("Harga BBCA sekarang?", OWNER, report("BBCA", "Client Bank"))
    );

    expect(mocks.prompts[0]).toContain("Stored Bank");
    expect(mocks.prompts[0]).not.toContain("Client Bank");
  });

  it("normalizes lowercase and .JK symbols before comparing", async () => {
    await bindReport(OWNER, report("BBCA", "Stored Bank"));

    await POST(
      request("Harga BBCA sekarang?", OWNER, report("bbca", "Client Bank"))
    );

    expect(mocks.prompts[0]).toContain("Stored Bank");
    expect(mocks.prompts[0]).not.toContain("Client Bank");
  });

  it("rebinds a new symbol with a client report", async () => {
    await bindReport(OWNER, report("BBCA"));

    const response = await POST(
      request("Harga BBRI sekarang?", OWNER, report("BBRI"))
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessionReset).toBe(true);
    expect(body.displayEpoch).toBe(1);
    const session = await getSession(OWNER, SESSION);
    const active = await getSessionReport(OWNER, SESSION);
    expect(session?.activeSymbol).toBe("BBRI");
    expect(active?.symbol).toBe("BBRI");
  });

  it("returns 409 when session history keeps conflicting", async () => {
    await bindReport(OWNER, report("BBCA"));
    casState.forceConflict = true;

    const response = await POST(request("Harga BBCA sekarang?", OWNER));
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.code).toBe("session_conflict");
  });
});
