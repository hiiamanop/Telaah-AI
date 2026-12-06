import { beforeEach, describe, expect, it, vi } from "vitest";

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
  deleteSessionReport,
  getSessionReport,
  reportIdFor,
  storeSessionReport,
} from "../report";

const OWNER = "44444444-4444-4444-8444-444444444444";
const OTHER_OWNER = "55555555-5555-4555-8555-555555555555";
const SESSION = "chat_report_1";
const report = {
  symbol: "BBCA",
  companyName: "Bank Central Asia",
  dataSource: "open-market",
  dataVersion: 1,
} as any;

beforeEach(async () => {
  await deleteSessionReport(OWNER, SESSION);
  await deleteSessionReport(OTHER_OWNER, SESSION);
});

describe("session report store", () => {
  it("stores and retrieves a report under owner/session", async () => {
    const id = await storeSessionReport(OWNER, SESSION, report);
    expect(id).toBe(reportIdFor(report));
    expect(await getSessionReport(OWNER, SESSION)).toEqual(report);
  });

  it("does not leak a report across owners", async () => {
    await storeSessionReport(OWNER, SESSION, report);
    expect(await getSessionReport(OTHER_OWNER, SESSION)).toBeNull();
  });

  it("does not leak a report across conversations", async () => {
    await storeSessionReport(OWNER, SESSION, report);
    expect(await getSessionReport(OWNER, "chat_other")).toBeNull();
  });

  it("deletes only the selected owner/session report", async () => {
    await storeSessionReport(OWNER, SESSION, report);
    await storeSessionReport(OWNER, "chat_report_2", report);
    await deleteSessionReport(OWNER, SESSION);
    expect(await getSessionReport(OWNER, SESSION)).toBeNull();
    expect(await getSessionReport(OWNER, "chat_report_2")).not.toBeNull();
  });

  it("produces a stable report ID for the same report", () => {
    expect(reportIdFor(report)).toBe(reportIdFor({ ...report }));
  });
});
