import { describe, expect, it } from "vitest";
import {
  buildQdrantFilter,
  chunkToPayload,
  payloadToChunk,
  QdrantDocumentStore,
} from "../dense";
import { makeChunk } from "./helpers";

function response(ok: boolean, body: unknown = {}): Response {
  return {
    ok,
    status: ok ? 200 : 500,
    json: async () => body,
  } as unknown as Response;
}

function makeFetch(searchPayload: unknown[] = []) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = (async (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => {
    const url = String(input);
    calls.push({ url, init });
    if (
      url.endsWith("/collections/telaah_document_chunks") &&
      (!init?.method || init.method === "GET")
    ) {
      return response(false);
    }
    if (
      url.endsWith("/collections/telaah_document_chunks") &&
      init?.method === "PUT"
    ) {
      return response(true);
    }
    if (
      url.endsWith("/collections/telaah_document_chunks") &&
      init?.method === "DELETE"
    ) {
      return response(true);
    }
    if (url.endsWith("/index")) return response(true);
    if (url.endsWith("/points/search")) {
      return response(true, { result: searchPayload });
    }
    if (url.endsWith("/points") && init?.method === "PUT") {
      return response(true);
    }
    if (url.endsWith("/points/delete")) return response(true);
    return response(false);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe("Qdrant filter builder", () => {
  it("builds symbol, kind, source, period, and date filters", () => {
    const filter = buildQdrantFilter({
      symbol: "bbca.jk",
      kinds: ["filing", "announcement"],
      sources: ["IDX"],
      periodEnd: "2026-09-30",
      publishedFrom: "2026-10-01",
      publishedTo: "2026-11-30",
    });
    expect(filter).toBeDefined();
    const must = (filter as { must: Array<Record<string, unknown>> }).must;
    expect(must).toContainEqual({
      key: "symbol",
      match: { value: "BBCA" },
    });
    expect(must).toContainEqual({
      key: "kind",
      match: { any: ["filing", "announcement"] },
    });
    expect(must).toContainEqual({
      key: "source",
      match: { any: ["IDX"] },
    });
    expect(must).toContainEqual({
      key: "periodEnd",
      match: { value: "2026-09-30" },
    });
    expect(must).toContainEqual({
      key: "publishedAtTs",
      range: {
        gte: Date.parse("2026-10-01"),
        lte: Date.parse("2026-11-30"),
      },
    });
  });

  it("returns undefined for an empty filter", () => {
    expect(buildQdrantFilter({})).toBeUndefined();
    expect(buildQdrantFilter(undefined)).toBeUndefined();
  });
});

describe("Qdrant payload mapping", () => {
  it("round-trips a document chunk", () => {
    const chunk = makeChunk({
      id: "chunk-rt",
      text: "Pendapatan tumbuh 12%.",
      page: 3,
      tableId: "t1",
    });
    const restored = payloadToChunk(chunkToPayload(chunk));
    expect(restored).not.toBeNull();
    expect(restored?.id).toBe(chunk.id);
    expect(restored?.symbol).toBe(chunk.symbol);
    expect(restored?.text).toBe(chunk.text);
    expect(restored?.page).toBe(3);
    expect(restored?.tableId).toBe("t1");
    expect(restored?.metadata.documentHash).toBe(chunk.metadata.documentHash);
    expect(restored?.metadata.contentHash).toBe(chunk.metadata.contentHash);
  });

  it("rejects malformed payloads", () => {
    expect(payloadToChunk(null)).toBeNull();
    expect(payloadToChunk({ chunkId: "x" })).toBeNull();
  });
});

describe("Qdrant document store", () => {
  it("creates the collection, upserts points, and searches with a filter", async () => {
    const chunk = makeChunk({ id: "chunk-store" });
    const { fetchImpl, calls } = makeFetch([
      { score: 0.91, payload: chunkToPayload(chunk) },
    ]);
    const store = new QdrantDocumentStore({
      baseUrl: "http://qdrant.test",
      fetchImpl,
    });

    expect(await store.upsert([chunk], [[0.1, 0.2, 0.3]])).toBe(1);
    const search = await store.search([0.1, 0.2, 0.3], { symbol: "BBCA" }, 5);
    expect(search).toHaveLength(1);
    expect(search[0].chunk.id).toBe("chunk-store");
    expect(search[0].score).toBe(0.91);

    const pointsCall = calls.find(
      (call) =>
        call.url.endsWith("/points") && call.init?.method === "PUT"
    );
    expect(pointsCall).toBeDefined();
    const pointsBody = JSON.parse(String(pointsCall?.init?.body)) as {
      points: Array<{ id: string; vector: number[]; payload: { chunkId: string } }>;
    };
    expect(pointsBody.points).toHaveLength(1);
    expect(pointsBody.points[0].vector).toEqual([0.1, 0.2, 0.3]);
    expect(pointsBody.points[0].payload.chunkId).toBe("chunk-store");
    expect(pointsBody.points[0].id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );

    const searchCall = calls.find((call) =>
      call.url.endsWith("/points/search")
    );
    const searchBody = JSON.parse(String(searchCall?.init?.body)) as {
      filter: { must: Array<Record<string, unknown>> };
    };
    expect(searchBody.filter.must).toContainEqual({
      key: "symbol",
      match: { value: "BBCA" },
    });
  });

  it("deletes the whole collection for a clean rebuild", async () => {
    const { fetchImpl, calls } = makeFetch();
    const store = new QdrantDocumentStore({
      baseUrl: "http://qdrant.test",
      fetchImpl,
    });
    expect(await store.deleteCollection()).toBe("deleted");
    expect(
      calls.some(
        (call) =>
          call.url.endsWith("/collections/telaah_document_chunks") &&
          call.init?.method === "DELETE"
      )
    ).toBe(true);
  });

  it("reports an absent collection and a failed delete", async () => {
    const absent = new QdrantDocumentStore({
      baseUrl: "http://qdrant.test",
      fetchImpl: (async () =>
        ({ ok: false, status: 404 } as Response)) as typeof fetch,
    });
    expect(await absent.deleteCollection()).toBe("absent");

    const failed = new QdrantDocumentStore({
      baseUrl: "http://qdrant.test",
      fetchImpl: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    });
    expect(await failed.deleteCollection()).toBe("failed");
  });

  it("deletes points by document hash", async () => {
    const { fetchImpl, calls } = makeFetch();
    const store = new QdrantDocumentStore({
      baseUrl: "http://qdrant.test",
      fetchImpl,
    });
    expect(await store.deleteByDocumentHash("doc-1")).toBe(true);
    const deleteCall = calls.find((call) =>
      call.url.endsWith("/points/delete")
    );
    const body = JSON.parse(String(deleteCall?.init?.body)) as {
      filter: { must: Array<Record<string, unknown>> };
    };
    expect(body.filter.must[0]).toEqual({
      key: "documentHash",
      match: { value: "doc-1" },
    });
  });
});
