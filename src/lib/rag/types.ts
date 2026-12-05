export type DocumentKind = "filing" | "announcement" | "news" | "research";

export interface DocumentTable {
  id: string;
  title?: string;
  headers: string[];
  rows: string[][];
  page?: number;
}

export interface DocumentPage {
  page: number;
  text: string;
}

/**
 * A normalized source document. The ingestion layer is responsible for turning
 * provider-specific payloads into this shape before chunking.
 */
export interface SourceDocument {
  id: string;
  symbol: string;
  kind: DocumentKind;
  title: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;
  periodEnd?: string | null;
  language?: string;
  text: string;
  pages?: DocumentPage[];
  tables?: DocumentTable[];
  metadata?: Record<string, string | number | boolean | null>;
}

export interface ChunkMetadata {
  symbol: string;
  kind: DocumentKind;
  title: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;
  periodEnd?: string | null;
  section: string;
  chunkIndex: number;
  chunkType: "text" | "table";
  documentHash: string;
  contentHash: string;
  page?: number;
  tableId?: string;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  symbol: string;
  kind: DocumentKind;
  section: string;
  text: string;
  /**
   * When a section is split into multiple child chunks, parentId points to the
   * section and parentText carries the full section for context assembly.
   */
  parentId?: string;
  parentText?: string;
  page?: number;
  tableId?: string;
  ordinal: number;
  metadata: ChunkMetadata;
}

export interface DocumentSearchFilter {
  symbol?: string;
  kinds?: DocumentKind[];
  sources?: string[];
  periodEnd?: string;
  publishedFrom?: string;
  publishedTo?: string;
}

export interface DocumentSearchHit {
  chunk: DocumentChunk;
  fusedScore: number;
  denseScore?: number;
  sparseScore?: number;
  denseRank?: number;
  sparseRank?: number;
}

export interface RetrievedDocument {
  evidenceId: string;
  documentId: string;
  chunkId: string;
  symbol?: string;
  kind?: DocumentKind;
  title: string;
  section: string;
  page?: number;
  sourceUrl: string;
  publishedAt: string;
  text: string;
  parentText?: string;
  score: number;
}

export interface ChunkOptions {
  maxChars?: number;
  overlapChars?: number;
  minChars?: number;
  maxTableRows?: number;
}

export const DEFAULT_CHUNK_OPTIONS: Required<ChunkOptions> = {
  maxChars: 1400,
  overlapChars: 200,
  minChars: 160,
  maxTableRows: 40,
};
