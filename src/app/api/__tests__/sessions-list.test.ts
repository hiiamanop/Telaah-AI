import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, signOwnerCookie } from "@/lib/session/cookie";
import {
  appendSessionMessages,
  createSession,
  deleteSession,
} from "@/lib/session/store";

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

import { DELETE, GET } from "../sessions/route";

const OWNER = "55555555-5555-4555-8555-555555555555";
const OTHER_OWNER = "66666666-6666-4666-8666-666666666666";
const SECRET = "test-secret";
process.env.SESSION_SECRET = SECRET;

function request(owner?: string): NextRequest {
  return new NextRequest("http://localhost/api/sessions", {
    method: "GET",
    headers: owner
      ? { cookie: `${SESSION_COOKIE_NAME}=${signOwnerCookie(owner, SECRET)}` }
      : undefined,
  });
}

function deleteRequest(owner?: string): NextRequest {
  return new NextRequest("http://localhost/api/sessions", {
    method: "DELETE",
    headers: owner
      ? { cookie: `${SESSION_COOKIE_NAME}=${signOwnerCookie(owner, SECRET)}` }
      : undefined,
  });
}

beforeEach(async () => {
  for (const id of ["chat_a", "chat_b"]) {
    await deleteSession(OWNER, id);
    await deleteSession(OTHER_OWNER, id);
  }
});

describe("GET /api/sessions", () => {
  it("returns safe, owner-scoped summaries newest first", async () => {
    await createSession(OWNER, "chat_a");
    await appendSessionMessages(OWNER, "chat_a", [
      { role: "user", text: "Analisis BBCA", at: "2026-12-06T00:00:00.000Z" },
    ]);
    await createSession(OWNER, "chat_b");
    await createSession(OTHER_OWNER, "chat_a");

    const response = await GET(request(OWNER));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessions.map((session: { id: string }) => session.id)).toEqual([
      "chat_b",
      "chat_a",
    ]);
    expect(body.sessions[1].title).toBe("Analisis BBCA");
    expect(body.sessions[0]).not.toHaveProperty("messages");
    expect(body.sessions[0]).not.toHaveProperty("displayMessages");
    expect(body.sessions[0]).not.toHaveProperty("ownerId");
    expect(body.sessions[0]).not.toHaveProperty("expiresAt");
    expect(body.sessions[0]).not.toHaveProperty("claims");
    expect(body.sessions[0]).not.toHaveProperty("preferences");
  });

  it("returns an empty list without an owner cookie", async () => {
    await createSession(OWNER, "chat_a");
    const response = await GET(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sessions).toEqual([]);
  });

  it("deletes all sessions for one owner without touching another", async () => {
    await createSession(OWNER, "chat_a");
    await createSession(OTHER_OWNER, "chat_a");

    const response = await DELETE(deleteRequest(OWNER));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.deleted).toBe(1);
    expect((await GET(request(OWNER))).status).toBe(200);
    expect((await (await GET(request(OWNER))).json()).sessions).toEqual([]);
    expect(
      (await (await GET(request(OTHER_OWNER))).json()).sessions.map(
        (session: { id: string }) => session.id
      )
    ).toEqual(["chat_a"]);
  });
});
