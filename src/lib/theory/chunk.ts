import crypto from "node:crypto";
import { splitSections } from "@/lib/rag/chunk";
import type { TheoryChunk, TheoryDocument } from "./types";

function hash(value: string, length = 20): string {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, length);
}

export function chunkTheoryDocument(document: TheoryDocument): TheoryChunk[] {
  const sections = splitSections(document.text);
  const inputs =
    sections.length > 0
      ? sections
      : [{ title: "Ringkasan", text: document.text }];

  return inputs
    .map((section, ordinal) => {
      const text = section.text.trim();
      const contentHash = hash(
        `${document.id}:${section.title}:${text}`,
        20
      );
      const evidenceId = `theory_${hash(
        `${document.id}:${ordinal}:${contentHash}`,
        12
      )}`;
      return {
        id: `theory_${document.id}_${ordinal}_${contentHash.slice(0, 8)}`,
        evidenceId,
        documentId: document.id,
        domain: document.domain,
        topic: document.topic,
        title: document.title,
        section: section.title,
        text,
        source: document.source,
        sourceUrl: document.sourceUrl,
        version: document.version,
        language: document.language,
        contentHash,
        ordinal,
      } satisfies TheoryChunk;
    })
    .filter((chunk) => chunk.text.length > 0);
}

export function chunkTheoryCorpus(
  documents: TheoryDocument[] = []
): TheoryChunk[] {
  return documents.flatMap((document) => chunkTheoryDocument(document));
}
