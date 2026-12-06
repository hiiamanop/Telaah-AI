import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
} from "@/lib/session/store";

const mocks = vi.hoisted(() => ({
  prompts: [] as string[],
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

vi.mock("@/lib/agent/openrouter", () => ({
  callOpenRouter: async (options: { userPrompt: string }) => {
    mocks.prompts.push(options.userPrompt);
    return `Jawaban ${mocks.prompts.length}`;
  },
}));

import { POST } from "../qa/route";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER_OWNER = "22222222-2222-4222-8222-222222222222";
const SESSION = "chat_1";
const SECRET = "test-secret";

process.env.SESSION_SECRET = SECRET;
process.env.OPENROUTER_API_KEY = "test-key";

function report(symbol: string) {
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
  sessionId: string,
  owner?: string,
  history?: Array<{ role: "user" | "assistant"; text: string }>,
  symbol = "BBCA"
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
      sessionId,
      report: report(symbol),
      history,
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
  mocks.prompts.length = 0;
  await deleteSession(OWNER, SESSION);
  await deleteSession(OWNER, "chat_2");
  await deleteSession(OTHER_OWNER, SESSION);
});

afterEach(async () => {
  await deleteSession(OWNER, SESSION);
  await deleteSession(OWNER, "chat_2");
  await deleteSession(OTHER_OWNER, SESSION);
});

describe("/api/qa server sessions", () => {
  it("creates a session and sets the owner cookie on the first request", async () => {
    const response = await POST(request("Apa risiko BBCA?", SESSION));
    const body = await response.json();
    const owner = ownerFromResponse(response);

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    const session = await getSession(owner, SESSION);
    expect(session?.activeSymbol).toBe("BBCA");
  });

  it("includes the same conversation history on the next request", async () => {
    const first = await POST(request("Apa risiko BBCA?", SESSION));
    const owner = ownerFromResponse(first);

    const second = await POST(
      request("Bagaimana prospeknya?", SESSION, owner)
    );
    expect(second.status).toBe(200);
    expect(mocks.prompts[1]).toContain("Apa risiko BBCA?");
    expect(mocks.prompts[1]).toContain("Jawaban 1");
  });

  it("does not share history with another conversation", async () => {
    const first = await POST(request("Apa risiko BBCA?", SESSION));
    const owner = ownerFromResponse(first);

    await POST(request("Bagaimana prospeknya?", "chat_2", owner));
    expect(mocks.prompts[1]).not.toContain("Apa risiko BBCA?");
    expect(mocks.prompts[1]).not.toContain("Jawaban 1");
  });

  it("does not share history with another owner", async () => {
    const first = await POST(request("Apa risiko BBCA?", SESSION));
    ownerFromResponse(first);

    await POST(request("Bagaimana prospeknya?", SESSION, OTHER_OWNER));
    expect(mocks.prompts[1]).not.toContain("Apa risiko BBCA?");
    expect(mocks.prompts[1]).not.toContain("Jawaban 1");
  });

  it("starts a new session without history", async () => {
    const session = await createSession(OWNER, SESSION);
    expect(session.messages).toEqual([]);
    expect(session.activeSymbol).toBeNull();
  });

  it("resets history when the active symbol changes", async () => {
    const first = await POST(request("Apa risiko BBCA?", SESSION));
    const owner = ownerFromResponse(first);

    await POST(request("Apa risiko BBRI?", SESSION, owner, undefined, "BBRI"));
    expect(mocks.prompts[1]).not.toContain("Apa risiko BBCA?");
    expect(mocks.prompts[1]).not.toContain("Jawaban 1");
    const session = await getSession(owner, SESSION);
    expect(session?.activeSymbol).toBe("BBRI");
  });

  it("does not let client history override an existing server session", async () => {
    const first = await POST(request("Apa risiko BBCA?", SESSION));
    const owner = ownerFromResponse(first);

    await POST(
      request("Bagaimana prospeknya?", SESSION, owner, [
        { role: "user", text: "Pertanyaan palsu" },
        { role: "assistant", text: "Jawaban palsu" },
      ])
    );
    expect(mocks.prompts[1]).toContain("Apa risiko BBCA?");
    expect(mocks.prompts[1]).toContain("Jawaban 1");
    expect(mocks.prompts[1]).not.toContain("Pertanyaan palsu");
  });
});
