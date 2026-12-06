import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, signOwnerCookie } from "@/lib/session/cookie";
import { createSession, deleteSession, getSession } from "@/lib/session/store";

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
}));

import { GET, PUT } from "../sessions/current/display/route";

const OWNER = "88888888-8888-4888-8888-888888888888";
const OTHER_OWNER = "99999999-9999-4999-8999-999999999999";
const SESSION = "chat_display";
const SECRET = "test-secret";
process.env.SESSION_SECRET = SECRET;

function cookie(owner: string): string {
  return `${SESSION_COOKIE_NAME}=${signOwnerCookie(owner, SECRET)}`;
}

function getRequest(owner?: string): NextRequest {
  return new NextRequest(
    `http://localhost/api/sessions/current/display?sessionId=${SESSION}`,
    {
      method: "GET",
      headers: owner ? { cookie: cookie(owner) } : undefined,
    }
  );
}

function putRequest(
  owner: string | undefined,
  displayMessages: unknown
): NextRequest {
  return new NextRequest("http://localhost/api/sessions/current/display", {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      ...(owner ? { cookie: cookie(owner) } : {}),
    },
    body: JSON.stringify({ sessionId: SESSION, displayMessages }),
  });
}

function display(text = "Halo") {
  return {
    id: "m1",
    sender: "assistant",
    text,
    timestamp: "13:55",
    stockCard: { symbol: "BBCA", companyName: "Bank Central Asia", highlights: [] },
  };
}

beforeEach(async () => {
  await deleteSession(OWNER, SESSION);
  await deleteSession(OTHER_OWNER, SESSION);
  await createSession(OWNER, SESSION);
});

describe("/api/sessions/current/display", () => {
  it("returns an empty display without an owner cookie", async () => {
    const response = await GET(getRequest());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.displayMessages).toEqual([]);
  });

  it("stores and returns the owner display", async () => {
    const put = await PUT(putRequest(OWNER, [display()]));
    expect(put.status).toBe(200);

    const response = await GET(getRequest(OWNER));
    const body = await response.json();
    expect(body.displayMessages[0].stockCard.symbol).toBe("BBCA");
    const session = await getSession(OWNER, SESSION);
    expect(session?.displayMessages?.[0].text).toBe("Halo");
  });

  it("does not leak display across owners", async () => {
    await PUT(putRequest(OWNER, [display("secret")]));
    const response = await GET(getRequest(OTHER_OWNER));
    const body = await response.json();
    expect(body.displayMessages).toEqual([]);
  });

  it("rejects an oversized display with 413", async () => {
    const messages = Array.from({ length: 20 }, (_, index) => ({
      ...display(`m${index}`),
      stockCard: { payload: "x".repeat(150_000) },
    }));
    const response = await PUT(putRequest(OWNER, messages));
    expect(response.status).toBe(413);
  });

  it("rejects a session id that is not owned", async () => {
    const response = await PUT(putRequest(OTHER_OWNER, [display()]));
    expect(response.status).toBe(404);
  });
});
