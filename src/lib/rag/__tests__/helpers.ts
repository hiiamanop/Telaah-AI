import type { DocumentChunk, DocumentKind } from "../types";

let counter = 0;

export interface ChunkOverrides {
  id?: string;
  text?: string;
  symbol?: string;
  kind?: DocumentKind;
  section?: string;
  ordinal?: number;
  title?: string;
  publishedAt?: string;
  periodEnd?: string | null;
  documentHash?: string;
  contentHash?: string;
  tableId?: string;
  page?: number;
  chunkType?: "text" | "table";
  source?: string;
}

export function makeChunk(overrides: ChunkOverrides = {}): DocumentChunk {
  counter += 1;
  const id = overrides.id ?? `chunk-${counter}`;
  const ordinal = overrides.ordinal ?? counter;
  const symbol = overrides.symbol ?? "BBCA";
  const kind = overrides.kind ?? "filing";
  const section = overrides.section ?? "Ringkasan Kinerja";
  const title = overrides.title ?? "Laporan Keuangan 9M 2026";
  const publishedAt =
    overrides.publishedAt ?? "2026-10-30T00:00:00.000Z";
  const documentHash = overrides.documentHash ?? "document-hash";
  const contentHash = overrides.contentHash ?? `content-${id}`;
  const page = overrides.page;
  const tableId = overrides.tableId;

  return {
    id,
    documentId: `doc-${documentHash}`,
    symbol,
    kind,
    section,
    text: overrides.text ?? "Pendapatan dan laba bersih tumbuh.",
    ordinal,
    page,
    tableId,
    metadata: {
      symbol,
      kind,
      title,
      source: overrides.source ?? "IDX",
      sourceUrl: "https://www.idx.co.id/filing.pdf",
      publishedAt,
      periodEnd: overrides.periodEnd ?? "2026-09-30",
      section,
      chunkIndex: ordinal,
      chunkType: overrides.chunkType ?? "text",
      documentHash,
      contentHash,
      page,
      tableId,
    },
  };
}
