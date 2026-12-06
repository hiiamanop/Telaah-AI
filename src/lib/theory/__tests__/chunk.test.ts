import { describe, expect, it } from "vitest";
import { chunkTheoryCorpus, chunkTheoryDocument } from "../chunk";
import { THEORY_DOCUMENTS } from "../corpus";

describe("theory chunking", () => {
  it("chunks every theory document", () => {
    const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);
    expect(chunks.length).toBeGreaterThanOrEqual(THEORY_DOCUMENTS.length);
    expect(chunks.every((chunk) => chunk.text.trim().length > 0)).toBe(true);
  });

  it("keeps chunk IDs and evidence IDs unique", () => {
    const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);
    expect(new Set(chunks.map((chunk) => chunk.id)).size).toBe(chunks.length);
    expect(new Set(chunks.map((chunk) => chunk.evidenceId)).size).toBe(
      chunks.length
    );
    expect(chunks.every((chunk) => chunk.evidenceId.startsWith("theory_"))).toBe(
      true
    );
  });

  it("preserves domain, source, and version metadata", () => {
    for (const document of THEORY_DOCUMENTS) {
      const chunks = chunkTheoryDocument(document);
      expect(chunks.length).toBeGreaterThan(0);
      for (const chunk of chunks) {
        expect(chunk.documentId).toBe(document.id);
        expect(chunk.domain).toBe(document.domain);
        expect(chunk.source).toBe(document.source);
        expect(chunk.version).toBe(document.version);
        expect(chunk.contentHash.length).toBeGreaterThan(8);
      }
    }
  });

  it("is deterministic", () => {
    const first = chunkTheoryDocument(THEORY_DOCUMENTS[0]);
    const second = chunkTheoryDocument(THEORY_DOCUMENTS[0]);
    expect(second).toEqual(first);
  });
});
