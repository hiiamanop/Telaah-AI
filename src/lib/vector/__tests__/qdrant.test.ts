import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../embeddings", () => ({
  getEmbedding: async () => [0.1, 0.2],
}));

import {
  CACHE_DATA_SOURCE,
  CACHE_DATA_VERSION,
  isVectorCacheFresh,
  searchSemanticReportCache,
  upsertReportToVectorCache,
} from "../qdrant";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("vector cache TTL", () => {
  it("keeps terminal answers for seven days and rejects older ones", () => {
    expect(isVectorCacheFresh("2026-11-20", "2026-11-27")).toBe(true);
    expect(isVectorCacheFresh("2026-11-19", "2026-11-27")).toBe(false);
    expect(isVectorCacheFresh("2026-11-28", "2026-11-27")).toBe(false);
    expect(isVectorCacheFresh("not-a-date", "2026-11-27")).toBe(false);
  });
});

describe("semantic cache versioning", () => {
  it("filters search results by data source and version", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: [] }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    await searchSemanticReportCache(
      "BBCA prospek",
      "BBCA",
      0.88,
      "full",
      "rag-v1",
      "session-1"
    );

    const searchCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes("/points/search")
    );
    const body = JSON.parse(String(searchCall?.[1]?.body));
    expect(body.filter.must).toEqual(
      expect.arrayContaining([
        { key: "dataSource", match: { value: CACHE_DATA_SOURCE } },
        { key: "dataVersion", match: { value: CACHE_DATA_VERSION } },
        { key: "ragVersion", match: { value: "rag-v1" } },
        { key: "sessionId", match: { value: "session:session-1" } },
      ])
    );
  });

  it("uses the global scope when no session is supplied", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: [] }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    await searchSemanticReportCache("BBCA prospek", "BBCA", 0.88, "full");

    const searchCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes("/points/search")
    );
    const body = JSON.parse(String(searchCall?.[1]?.body));
    expect(body.filter.must).toEqual(
      expect.arrayContaining([
        { key: "sessionId", match: { value: "global" } },
      ])
    );
  });

  it("does not let different sessions overwrite each other's point IDs", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await upsertReportToVectorCache(
      "BBCA prospek",
      "BBCA",
      { symbol: "BBCA" } as any,
      "full",
      "rag-v1",
      "session-1"
    );
    await upsertReportToVectorCache(
      "BBCA prospek",
      "BBCA",
      { symbol: "BBCA" } as any,
      "full",
      "rag-v1",
      "session-2"
    );

    const upserts = fetchMock.mock.calls.filter(
      (call) => String(call[0]).endsWith("/points")
    );
    const first = JSON.parse(String(upserts[0]?.[1]?.body)).points[0];
    const second = JSON.parse(String(upserts[1]?.[1]?.body)).points[0];
    expect(first.id).not.toBe(second.id);
    expect(first.payload.sessionId).toBe("session:session-1");
    expect(second.payload.sessionId).toBe("session:session-2");
  });

  it("does not cache a fallback report whose synthesis failed", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const ok = await upsertReportToVectorCache(
      "BBCA prospek",
      "BBCA",
      { symbol: "BBCA", synthesisFailed: true } as any,
      "full"
    );

    expect(ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("writes the version into the cached report payload", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await upsertReportToVectorCache(
      "BBCA prospek",
      "BBCA",
      { symbol: "BBCA" } as any,
      "full",
      "rag-v1",
      "session-1"
    );

    const upsertCall = fetchMock.mock.calls.find(
      (call) => String(call[0]).includes("/collections/") && String(call[0]).endsWith("/points")
    );
    const body = JSON.parse(String(upsertCall?.[1]?.body));
    expect(body.points[0].payload.dataSource).toBe(CACHE_DATA_SOURCE);
    expect(body.points[0].payload.dataVersion).toBe(CACHE_DATA_VERSION);
    expect(body.points[0].payload.ragVersion).toBe("rag-v1");
    expect(body.points[0].payload.sessionId).toBe("session:session-1");
  });
});
