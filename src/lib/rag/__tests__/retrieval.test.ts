import { describe, expect, it, vi } from "vitest";
import {
  assembleDocumentContext,
  rerankDocumentHits,
  retrieveDocuments,
  routeDocumentQuery,
} from "../retrieval";
import type { DocumentSearchHit } from "../types";
import { makeChunk } from "./helpers";

function hit(
  chunk: ReturnType<typeof makeChunk>,
  fusedScore: number
): DocumentSearchHit {
  return { chunk, fusedScore };
}

describe("document query routing", () => {
  it("routes narrative questions to documents", () => {
    const route = routeDocumentQuery("Kenapa margin turun?", {
      symbol: "bbca",
    });
    expect(route.useDocuments).toBe(true);
    expect(route.reason).toBe("narrative_query");
    expect(route.filter.symbol).toBe("BBCA");
  });

  it("keeps simple structured facts in the structured plane", () => {
    expect(routeDocumentQuery("Berapa laba bersih BBCA?").useDocuments).toBe(
      false
    );
    expect(routeDocumentQuery("Apa harga BBCA?").useDocuments).toBe(false);
  });

  it("selects news or filing kinds when the query names them", () => {
    expect(
      routeDocumentQuery("Ringkas berita terbaru BBCA").filter.kinds
    ).toEqual(["news"]);
    expect(
      routeDocumentQuery("Jelaskan isi filing terbaru BBCA").filter.kinds
    ).toEqual(["filing"]);
    expect(
      routeDocumentQuery("Berita dan filing terbaru BBCA").filter.kinds
    ).toEqual(["news", "filing"]);
  });

  it("honors intent and explicit overrides", () => {
    expect(
      routeDocumentQuery("Apa harga BBCA?", { intent: "news_event" })
        .useDocuments
    ).toBe(true);
    expect(
      routeDocumentQuery("harga BBCA", { explicit: true }).useDocuments
    ).toBe(true);
  });
});

describe("document reranking", () => {
  it("promotes a lexically relevant chunk over a higher fused score", () => {
    const irrelevant = makeChunk({
      id: "irrelevant",
      text: "Pendapatan tumbuh pada periode berjalan.",
      section: "Ikhtisar",
    });
    const relevant = makeChunk({
      id: "relevant",
      text: "Risiko likuiditas meningkat karena jatuh tempo utang.",
      section: "Manajemen Risiko",
    });
    const ranked = rerankDocumentHits(
      [hit(irrelevant, 0.9), hit(relevant, 0.5)],
      { query: "risiko likuiditas" }
    );
    expect(ranked[0].chunk.id).toBe("relevant");
    expect(ranked[0].rerankScore).toBeGreaterThan(ranked[1].rerankScore);
  });

  it("weights specific section terms over generic performance words", () => {
    const generic = makeChunk({
      id: "generic",
      text: "Kinerja perusahaan BBCA tumbuh pada periode berjalan.",
      section: "Ringkasan",
    });
    const segment = makeChunk({
      id: "segment",
      text: "Pelaporan segmen usaha BBCA mencakup segmen konsumer dan korporasi.",
      section: "Ringkasan",
    });
    const ranked = rerankDocumentHits(
      [hit(generic, 0.5), hit(segment, 0.45)],
      { query: "Bagaimana kinerja segmen usaha BBCA?" }
    );
    expect(ranked[0].chunk.id).toBe("segment");
  });
});

describe("document context assembly", () => {
  it("deduplicates sections, caps documents, and creates evidence ids", () => {
    const first = makeChunk({
      id: "first",
      documentHash: "doc-a",
      section: "Manajemen Risiko",
      text: "Risiko likuiditas meningkat.",
    });
    const duplicate = makeChunk({
      id: "duplicate",
      documentHash: "doc-a",
      section: "Manajemen Risiko",
      text: "Risiko likuiditas meningkat lagi.",
    });
    const second = makeChunk({
      id: "second",
      documentHash: "doc-b",
      section: "Prospek",
      text: "Prospek segmen konsumer membaik.",
    });
    const ranked = rerankDocumentHits(
      [hit(first, 0.9), hit(duplicate, 0.8), hit(second, 0.7)],
      { query: "risiko likuiditas prospek" }
    );
    const documents = assembleDocumentContext(ranked, {
      maxDocuments: 2,
      maxChars: 1000,
    });
    expect(documents).toHaveLength(2);
    expect(documents[0].evidenceId).toMatch(/^doc_/);
    expect(new Set(documents.map((doc) => doc.documentId)).size).toBe(2);
  });

  it("respects the character budget", () => {
    const chunk = makeChunk({
      id: "long",
      text: "Risiko likuiditas meningkat karena jatuh tempo utang jangka pendek. ".repeat(10),
    });
    const ranked = rerankDocumentHits([hit(chunk, 0.5)], {
      query: "risiko likuiditas",
    });
    const documents = assembleDocumentContext(ranked, {
      maxDocuments: 1,
      maxChars: 200,
    });
    expect(documents[0].text.length).toBeLessThanOrEqual(200);
  });
});

describe("retrieveDocuments", () => {
  it("passes the filter, reranks, and returns assembled documents", async () => {
    const irrelevant = makeChunk({
      id: "irrelevant",
      text: "Pendapatan tumbuh.",
    });
    const relevant = makeChunk({
      id: "relevant",
      text: "Risiko likuiditas meningkat.",
      section: "Manajemen Risiko",
    });
    const search = vi.fn(async () => [
      hit(irrelevant, 0.9),
      hit(relevant, 0.5),
    ]);
    const documents = await retrieveDocuments("risiko likuiditas", {
      searcher: { search },
      filter: { symbol: "BBCA" },
      limit: 2,
    });
    expect(search).toHaveBeenCalledWith("risiko likuiditas", {
      filter: { symbol: "BBCA" },
      limit: 50,
    });
    expect(documents[0].chunkId).toBe("relevant");
  });

  it("returns an empty list when the searcher finds nothing", async () => {
    const documents = await retrieveDocuments("risiko", {
      searcher: { search: async () => [] },
    });
    expect(documents).toEqual([]);
  });
});
