import { describe, expect, it, vi } from "vitest";
import { chunkTheoryDocument } from "../chunk";
import { THEORY_DOCUMENTS } from "../corpus";
import {
  QdrantTheoryStore,
  THEORY_COLLECTION,
  type TheoryStore,
} from "../store";

const chunk = chunkTheoryDocument(THEORY_DOCUMENTS[0])[0];

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeStore(fetchImpl: typeof fetch) {
  return new QdrantTheoryStore({
    baseUrl: "http://qdrant.test",
    fetchImpl,
    vectorSize: 4096,
  });
}

describe("QdrantTheoryStore", () => {
  it("creates the collection with the configured vector size and indexes", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith(`/collections/${THEORY_COLLECTION}`)) {
        return calls.length === 1 ? response({}, 404) : response({});
      }
      return response({});
    }) as unknown as typeof fetch;

    const store = makeStore(fetchImpl);
    await store.upsert([chunk], [[0.1, 0.2]]);

    const create = calls.find(
      (call) =>
        call.init?.method === "PUT" &&
        call.url.endsWith(`/collections/${THEORY_COLLECTION}`)
    );
    expect(create).toBeDefined();
    const body = JSON.parse(String(create?.init?.body));
    expect(body.vectors.size).toBe(4096);

    const indexFields = calls
      .filter((call) => call.url.endsWith("/index"))
      .map((call) => JSON.parse(String(call.init?.body)).field_name);
    expect(indexFields).toEqual(
      expect.arrayContaining(["domain", "topic", "version", "language"])
    );
  });

  it("upserts points with theory payload metadata", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith(`/collections/${THEORY_COLLECTION}`)) {
        return calls.length === 1 ? response({}, 404) : response({});
      }
      return response({});
    }) as unknown as typeof fetch;

    const store = makeStore(fetchImpl);
    await store.upsert([chunk], [[0.1, 0.2]]);

    const upsert = calls.find(
      (call) =>
        call.url.endsWith(`/collections/${THEORY_COLLECTION}/points`) &&
        call.init?.method === "PUT"
    );
    expect(upsert).toBeDefined();
    const body = JSON.parse(String(upsert?.init?.body));
    expect(body.points).toHaveLength(1);
    expect(body.points[0].payload.chunkId).toBe(chunk.id);
    expect(body.points[0].payload.domain).toBe("fundamental");
    expect(body.points[0].payload.version).toBe(chunk.version);
  });

  it("applies a domain filter and maps valid payloads", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith(`/collections/${THEORY_COLLECTION}`)) {
        return response({});
      }
      if (String(url).endsWith("/points/search")) {
        return response({
          result: [
            {
              score: 0.91,
              payload: {
                ...chunk,
                chunkId: chunk.id,
              },
            },
          ],
        });
      }
      return response({});
    }) as unknown as typeof fetch;

    const store = makeStore(fetchImpl);
    const hits = await store.search([0.1, 0.2], {
      domain: "technical",
      limit: 3,
    });

    expect(hits).toHaveLength(1);
    expect(hits[0].chunk.id).toBe(chunk.id);
    const search = calls.find((call) => call.url.endsWith("/points/search"));
    const body = JSON.parse(String(search?.init?.body));
    expect(body.limit).toBe(3);
    expect(body.filter.must).toEqual(
      expect.arrayContaining([
        { key: "domain", match: { value: "technical" } },
      ])
    );
  });

  it("ignores malformed payloads", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (String(url).endsWith(`/collections/${THEORY_COLLECTION}`)) {
        return response({});
      }
      return response({
        result: [
          { score: 0.9, payload: { chunkId: "broken" } },
          { score: 0.8, payload: null },
        ],
      });
    }) as unknown as typeof fetch;

    const store = makeStore(fetchImpl);
    const hits = await store.search([0.1], { limit: 5 });
    expect(hits).toEqual([]);
  });

  it("returns an empty list when Qdrant is unavailable", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const store = makeStore(fetchImpl);
    const hits = await store.search([0.1]);
    expect(hits).toEqual([]);
  });

  it("exposes the shared store interface", () => {
    const store: TheoryStore = makeStore(vi.fn() as unknown as typeof fetch);
    expect(store).toBeDefined();
  });
});
