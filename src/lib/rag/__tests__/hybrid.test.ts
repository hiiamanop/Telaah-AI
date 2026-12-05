import { describe, expect, it, vi } from "vitest";
import type { DenseSearchHit } from "../dense";
import { DocumentIndex, type DocumentDenseStore } from "../document-index";
import { hybridSearch, reciprocalRankFusion } from "../hybrid";
import { BM25Index } from "../sparse";
import type { DocumentChunk, DocumentSearchFilter } from "../types";
import { makeChunk } from "./helpers";

function denseHit(chunk: DocumentChunk, score: number): DenseSearchHit {
  return { chunk, score };
}

describe("reciprocal rank fusion", () => {
  it("boosts chunks that appear in both result sets", () => {
    const a = makeChunk({ id: "a", ordinal: 1 });
    const b = makeChunk({ id: "b", ordinal: 2 });
    const c = makeChunk({ id: "c", ordinal: 3 });
    const fused = reciprocalRankFusion(
      [
        [
          { chunk: a, score: 0.9 },
          { chunk: b, score: 0.8 },
        ],
        [
          { chunk: b, score: 9 },
          { chunk: c, score: 8 },
        ],
      ],
      { k: 60, limit: 3 }
    );
    expect(fused.map((hit) => hit.chunk.id)).toEqual(["b", "a", "c"]);
    expect(fused[0].ranks).toEqual([2, 1]);
  });
});

describe("hybrid search", () => {
  it("combines dense and sparse candidates and passes filters to both", async () => {
    const denseChunk = makeChunk({ id: "dense", text: "Valuasi murah." });
    const sparseChunk = makeChunk({ id: "sparse", text: "Risiko likuiditas." });
    const filter: DocumentSearchFilter = { symbol: "BBCA" };
    const denseSearch = vi.fn(async () => [denseHit(denseChunk, 0.9)]);
    const sparseSearch = vi.fn(() => [{ chunk: sparseChunk, score: 7 }]);
    const embed = vi.fn(async () => [0.1, 0.2]);

    const hits = await hybridSearch("risiko likuiditas", {
      dense: { search: denseSearch },
      sparse: { search: sparseSearch },
      embed,
      filter,
      limit: 5,
    });

    expect(hits.map((hit) => hit.chunk.id).sort()).toEqual(["dense", "sparse"]);
    expect(denseSearch).toHaveBeenCalledWith([0.1, 0.2], filter, 20);
    expect(sparseSearch).toHaveBeenCalledWith("risiko likuiditas", {
      limit: 20,
      filter,
    });
    const sparseHit = hits.find((hit) => hit.chunk.id === "sparse");
    expect(sparseHit?.sparseRank).toBe(1);
    expect(sparseHit?.sparseScore).toBe(7);
  });

  it("falls back to sparse results when embeddings are unavailable", async () => {
    const chunk = makeChunk({ id: "sparse-only" });
    const denseSearch = vi.fn(async () => []);
    const hits = await hybridSearch("pendapatan", {
      dense: { search: denseSearch },
      sparse: { search: () => [{ chunk, score: 1 }] },
      embed: async () => null,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].chunk.id).toBe("sparse-only");
    expect(denseSearch).not.toHaveBeenCalled();
  });

  it("falls back to sparse results when embedding throws", async () => {
    const chunk = makeChunk({ id: "sparse-error" });
    const hits = await hybridSearch("pendapatan", {
      dense: { search: async () => [] },
      sparse: { search: () => [{ chunk, score: 1 }] },
      embed: async () => {
        throw new Error("embedding down");
      },
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].chunk.id).toBe("sparse-error");
  });

  it("returns an empty list when both indexes are empty", async () => {
    const hits = await hybridSearch("tidak ada", {
      dense: { search: async () => [] },
      sparse: { search: () => [] },
      embed: async () => [0.1],
    });
    expect(hits).toEqual([]);
  });
});

describe("document index", () => {
  it("keeps sparse indexing working when embeddings fail", async () => {
    const dense: DocumentDenseStore = {
      upsert: vi.fn(async () => 0),
      search: vi.fn(async () => []),
    };
    const index = new DocumentIndex({
      dense,
      sparse: new BM25Index(),
      embed: async () => null,
    });
    const result = await index.indexChunks([
      makeChunk({ id: "one", text: "Pendapatan tumbuh." }),
    ]);
    expect(result).toEqual({
      denseIndexed: 0,
      sparseIndexed: 1,
      skipped: 1,
    });
    const hits = await index.search("pendapatan");
    expect(hits[0].chunk.id).toBe("one");
    expect(index.exportSparse().chunks).toHaveLength(1);
  });

  it("indexes dense and sparse when embeddings are available", async () => {
    const upsert = vi.fn(
      async (_chunks: DocumentChunk[], _vectors: number[][]) => 1
    );
    const dense: DocumentDenseStore = {
      upsert,
      search: vi.fn(async () => []),
    };
    const index = new DocumentIndex({
      dense,
      sparse: new BM25Index(),
      embed: async () => [0.1, 0.2],
    });
    const result = await index.indexChunks([makeChunk({ id: "two" })]);
    expect(result).toEqual({
      denseIndexed: 1,
      sparseIndexed: 1,
      skipped: 0,
    });
    expect(upsert).toHaveBeenCalledTimes(1);
    const [chunks, vectors] = upsert.mock.calls[0];
    expect(chunks[0].id).toBe("two");
    expect(vectors[0]).toEqual([0.1, 0.2]);
  });
});
