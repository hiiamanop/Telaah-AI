import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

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

import {
  SESSION_COOKIE_NAME,
  signOwnerCookie,
} from "@/lib/session/cookie";
import {
  createSession,
  deleteSession,
  getSession,
} from "@/lib/session/store";
import {
  getSessionReport,
  storeSessionReport,
} from "@/lib/session/report";
import { DELETE, GET, POST } from "../sessions/current/route";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER_OWNER = "22222222-2222-4222-8222-222222222222";
const SECRET = "test-secret";

process.env.SESSION_SECRET = SECRET;

function cookie(owner: string): string {
  return `${SESSION_COOKIE_NAME}=${signOwnerCookie(owner, SECRET)}`;
}

function request(
  method: string,
  url: string,
  owner?: string,
  body?: unknown
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(owner ? { cookie: cookie(owner) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function ownerFromSetCookie(response: Response): string | null {
  const header = response.headers.get("set-cookie") || "";
  const match = header.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return match?.[1] ?? null;
}

beforeEach(async () => {
  await deleteSession(OWNER, "chat_api_1");
  await deleteSession(OWNER, "chat_api_2");
  await deleteSession(OTHER_OWNER, "chat_api_1");
});

describe("/api/sessions/current", () => {
  it("creates a session and returns the owner cookie", async () => {
    const response = await POST(
      request("POST", "http://localhost/api/sessions/current", undefined, {})
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.session.id).toMatch(/^chat_/);
    expect(body.session.messages).toEqual([]);
    expect(ownerFromSetCookie(response)).not.toBeNull();
  });

  it("reads the same session with the returned owner cookie", async () => {
    const created = await POST(
      request("POST", "http://localhost/api/sessions/current", undefined, {
        sessionId: "chat_api_1",
      })
    );
    const cookieValue = ownerFromSetCookie(created);
    expect(cookieValue).not.toBeNull();

    const response = await GET(
      new NextRequest(
        "http://localhost/api/sessions/current?sessionId=chat_api_1",
        {
          headers: {
            cookie: `${SESSION_COOKIE_NAME}=${cookieValue}`,
          },
        }
      )
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.session.id).toBe("chat_api_1");
  });

  it("returns null without an owner cookie", async () => {
    const response = await GET(
      request("GET", "http://localhost/api/sessions/current?sessionId=chat_api_1")
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toEqual({ success: true, session: null });
  });

  it("does not expose a session to another owner", async () => {
    await createSession(OWNER, "chat_api_1");
    const response = await GET(
      request(
        "GET",
        "http://localhost/api/sessions/current?sessionId=chat_api_1",
        OTHER_OWNER
      )
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.session).toBeNull();
  });

  it("deletes the session report with the session", async () => {
    await createSession(OWNER, "chat_api_1");
    await storeSessionReport(OWNER, "chat_api_1", { symbol: "BBCA" } as any);

    const response = await DELETE(
      request(
        "DELETE",
        "http://localhost/api/sessions/current?sessionId=chat_api_1",
        OWNER
      )
    );
    expect(response.status).toBe(200);
    expect(await getSessionReport(OWNER, "chat_api_1")).toBeNull();
  });

  it("rejects a cookie signed with the wrong secret", async () => {
    await createSession(OWNER, "chat_api_1");
    const forged = signOwnerCookie(OWNER, "wrong-secret");
    const response = await GET(
      new NextRequest(
        "http://localhost/api/sessions/current?sessionId=chat_api_1",
        {
          headers: {
            cookie: `${SESSION_COOKIE_NAME}=${forged}`,
          },
        }
      )
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.session).toBeNull();
  });

  it("deletes only the requested owner/session", async () => {
    await createSession(OWNER, "chat_api_1");
    await createSession(OTHER_OWNER, "chat_api_1");

    const response = await DELETE(
      request(
        "DELETE",
        "http://localhost/api/sessions/current?sessionId=chat_api_1",
        OWNER
      )
    );
    expect(response.status).toBe(200);
    expect(await getSession(OWNER, "chat_api_1")).toBeNull();
    expect(await getSession(OTHER_OWNER, "chat_api_1")).not.toBeNull();
  });

  it("rejects malformed session IDs", async () => {
    const response = await POST(
      request("POST", "http://localhost/api/sessions/current", undefined, {
        sessionId: "../escape",
      })
    );
    expect(response.status).toBe(400);
  });
});
