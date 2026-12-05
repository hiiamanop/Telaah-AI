import { describe, expect, it } from "vitest";
import { matchesDocumentFilter } from "../filters";
import { BM25Index, tokenize } from "../sparse";
import { makeChunk } from "./helpers";

describe("tokenizer", () => {
  it("keeps financial terms, numbers, and tickers while dropping stopwords", () => {
    const tokens = tokenize(
      "Laba bersih BBRI naik 12,5% pada 9M 2026 untuk segmen kredit."
    );
    expect(tokens).toContain("laba");
    expect(tokens).toContain("bersih");
    expect(tokens).toContain("bbri");
    expect(tokens).toContain("12,5%");
    expect(tokens).toContain("9m");
    expect(tokens).toContain("2026");
    expect(tokens).not.toContain("pada");
    expect(tokens).not.toContain("untuk");
  });
});

describe("document filters", () => {
  it("matches symbol, kind, source, period, and date range", () => {
    const chunk = makeChunk({
      symbol: "BBCA",
      kind: "filing",
      periodEnd: "2026-09-30",
      publishedAt: "2026-10-30T00:00:00.000Z",
      source: "IDX",
    });
    expect(matchesDocumentFilter(chunk, { symbol: "bbca" })).toBe(true);
    expect(matchesDocumentFilter(chunk, { symbol: "BBRI" })).toBe(false);
    expect(matchesDocumentFilter(chunk, { kinds: ["filing"] })).toBe(true);
    expect(matchesDocumentFilter(chunk, { kinds: ["news"] })).toBe(false);
    expect(matchesDocumentFilter(chunk, { sources: ["idx"] })).toBe(true);
    expect(matchesDocumentFilter(chunk, { periodEnd: "2026-09-30" })).toBe(
      true
    );
    expect(
      matchesDocumentFilter(chunk, {
        publishedFrom: "2026-10-01",
        publishedTo: "2026-11-30",
      })
    ).toBe(true);
    expect(
      matchesDocumentFilter(chunk, { publishedFrom: "2026-12-01" })
    ).toBe(false);
  });
});

describe("BM25 index", () => {
  it("ranks the chunk with the rarest matching terms first", () => {
    const index = new BM25Index();
    index.addChunks([
      makeChunk({
        id: "revenue",
        text: "Pendapatan konsolidasi meningkat dan laba bersih tumbuh.",
      }),
      makeChunk({
        id: "risk",
        text: "Risiko suku bunga dan likuiditas menjadi perhatian manajemen.",
      }),
      makeChunk({
        id: "segment",
        text: "Segmen kredit konsumer mencatat pertumbuhan dua digit.",
      }),
    ]);

    const hits = index.search("risiko suku bunga", { limit: 2 });
    expect(hits[0].chunk.id).toBe("risk");
    expect(hits[0].score).toBeGreaterThan(0);
  });

  it("applies metadata filters before scoring", () => {
    const index = new BM25Index();
    index.addChunks([
      makeChunk({ id: "bbca", symbol: "BBCA", text: "Laba bersih tumbuh." }),
      makeChunk({ id: "bbri", symbol: "BBRI", text: "Laba bersih tumbuh." }),
    ]);

    const hits = index.search("laba bersih", {
      filter: { symbol: "BBRI" },
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].chunk.symbol).toBe("BBRI");
  });

  it("removes all chunks from a document", () => {
    const index = new BM25Index();
    index.addChunks([
      makeChunk({ id: "a", documentHash: "doc-a" }),
      makeChunk({ id: "b", documentHash: "doc-a" }),
      makeChunk({ id: "c", documentHash: "doc-b" }),
    ]);
    expect(index.size).toBe(3);
    expect(index.removeDocument("doc-a")).toBe(2);
    expect(index.size).toBe(1);
    expect(index.search("pendapatan")).toHaveLength(1);
  });

  it("survives a JSON round trip", () => {
    const index = new BM25Index();
    index.addChunks([
      makeChunk({ id: "risk", text: "Risiko likuiditas meningkat." }),
      makeChunk({ id: "revenue", text: "Pendapatan tumbuh." }),
    ]);
    const restored = BM25Index.fromJSON(
      JSON.parse(JSON.stringify(index.toJSON()))
    );
    expect(restored.size).toBe(2);
    expect(restored.search("risiko likuiditas")[0].chunk.id).toBe("risk");
  });

  it("returns no hits for an empty query or empty index", () => {
    const index = new BM25Index();
    expect(index.search("laba")).toEqual([]);
    index.addChunks([makeChunk({ text: "Laba tumbuh." })]);
    expect(index.search("")).toEqual([]);
  });
});
