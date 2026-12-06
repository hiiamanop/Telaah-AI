import crypto from "node:crypto";
import type {
  DocumentChunk,
  DocumentKind,
  DocumentSearchFilter,
} from "./types";

export const DOCUMENT_COLLECTION = "telaah_document_chunks";
export const DOCUMENT_VECTOR_SIZE = 1536;

export function documentVectorSize(): number {
  const configured = Number(process.env.EMBEDDING_DIMENSIONS || 0);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DOCUMENT_VECTOR_SIZE;
}

export interface DenseSearchHit {
  chunk: DocumentChunk;
  score: number;
}

export interface QdrantDocumentStoreOptions {
  baseUrl?: string;
  collectionName?: string;
  fetchImpl?: typeof fetch;
  vectorSize?: number;
}

const KINDS: DocumentKind[] = ["filing", "announcement", "news", "research"];

function isKind(value: unknown): value is DocumentKind {
  return typeof value === "string" && KINDS.includes(value as DocumentKind);
}

export function buildQdrantFilter(
  filter?: DocumentSearchFilter
): Record<string, unknown> | undefined {
  if (!filter) return undefined;
  const must: Record<string, unknown>[] = [];

  if (filter.symbol) {
    must.push({
      key: "symbol",
      match: { value: filter.symbol.toUpperCase().replace(".JK", "") },
    });
  }
  if (filter.kinds && filter.kinds.length > 0) {
    must.push({ key: "kind", match: { any: filter.kinds } });
  }
  if (filter.sources && filter.sources.length > 0) {
    must.push({ key: "source", match: { any: filter.sources } });
  }
  if (filter.periodEnd) {
    must.push({ key: "periodEnd", match: { value: filter.periodEnd } });
  }
  if (filter.publishedFrom || filter.publishedTo) {
    const range: Record<string, number> = {};
    if (filter.publishedFrom) {
      const from = Date.parse(filter.publishedFrom);
      if (Number.isFinite(from)) range.gte = from;
    }
    if (filter.publishedTo) {
      const to = Date.parse(filter.publishedTo);
      if (Number.isFinite(to)) range.lte = to;
    }
    if (Object.keys(range).length > 0) {
      must.push({ key: "publishedAtTs", range });
    }
  }

  return must.length > 0 ? { must } : undefined;
}

export function chunkToPayload(
  chunk: DocumentChunk
): Record<string, unknown> {
  const publishedTs = Date.parse(chunk.metadata.publishedAt);
  return {
    chunkId: chunk.id,
    documentId: chunk.documentId,
    symbol: chunk.symbol,
    kind: chunk.kind,
    title: chunk.metadata.title,
    source: chunk.metadata.source,
    sourceUrl: chunk.metadata.sourceUrl,
    publishedAt: chunk.metadata.publishedAt,
    publishedAtTs: Number.isFinite(publishedTs) ? publishedTs : 0,
    periodEnd: chunk.metadata.periodEnd ?? null,
    section: chunk.section,
    chunkIndex: chunk.metadata.chunkIndex,
    ordinal: chunk.ordinal,
    chunkType: chunk.metadata.chunkType,
    page: chunk.page ?? null,
    tableId: chunk.tableId ?? null,
    text: chunk.text,
    parentId: chunk.parentId ?? null,
    parentText: chunk.parentText ?? null,
    documentHash: chunk.metadata.documentHash,
    contentHash: chunk.metadata.contentHash,
  };
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function payloadToChunk(
  payload: Record<string, unknown> | undefined | null
): DocumentChunk | null {
  if (!payload) return null;
  const id = stringOrNull(payload.chunkId);
  const text = stringOrNull(payload.text);
  const symbol = stringOrNull(payload.symbol);
  const kind = payload.kind;
  const documentHash = stringOrNull(payload.documentHash);
  const contentHash = stringOrNull(payload.contentHash);
  const title = stringOrNull(payload.title);
  const source = stringOrNull(payload.source);
  const sourceUrl = stringOrNull(payload.sourceUrl);
  const publishedAt = stringOrNull(payload.publishedAt);
  const section = stringOrNull(payload.section);
  const chunkIndex = numberOrNull(payload.chunkIndex);

  if (
    !id ||
    !text ||
    !symbol ||
    !isKind(kind) ||
    !documentHash ||
    !contentHash ||
    !title ||
    !source ||
    !sourceUrl ||
    !publishedAt ||
    !section ||
    chunkIndex === null
  ) {
    return null;
  }

  const chunkType =
    payload.chunkType === "table" ? "table" : "text";
  const page = numberOrNull(payload.page);
  const tableId = stringOrNull(payload.tableId);
  const parentId = stringOrNull(payload.parentId);
  const parentText = stringOrNull(payload.parentText);
  const periodEnd = stringOrNull(payload.periodEnd);

  return {
    id,
    documentId: stringOrNull(payload.documentId) ?? "",
    symbol,
    kind,
    section,
    text,
    parentId: parentId ?? undefined,
    parentText: parentText ?? undefined,
    page: page ?? undefined,
    tableId: tableId ?? undefined,
    ordinal: numberOrNull(payload.ordinal) ?? chunkIndex,
    metadata: {
      symbol,
      kind,
      title,
      source,
      sourceUrl,
      publishedAt,
      periodEnd,
      section,
      chunkIndex,
      chunkType,
      documentHash,
      contentHash,
      page: page ?? undefined,
      tableId: tableId ?? undefined,
    },
  };
}

function pointId(chunkId: string): string {
  const hash = crypto.createHash("md5").update(chunkId).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

export class QdrantDocumentStore {
  private readonly baseUrl: string;
  private readonly collectionName: string;
  private readonly fetchImpl: typeof fetch;
  private readonly vectorSize: number;
  private ready = false;

  constructor(options: QdrantDocumentStoreOptions = {}) {
    this.baseUrl = (
      options.baseUrl ??
      process.env.QDRANT_URL ??
      "http://localhost:6333"
    )
      .trim()
      .replace(/\/+$/, "");
    this.collectionName = options.collectionName ?? DOCUMENT_COLLECTION;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.vectorSize = options.vectorSize ?? documentVectorSize();
  }

  get isConfigured(): boolean {
    return Boolean(this.baseUrl);
  }

  async ensureCollection(): Promise<boolean> {
    if (this.ready) return true;
    try {
      const check = await this.fetchImpl(
        `${this.baseUrl}/collections/${this.collectionName}`
      );
      if (check.ok) {
        this.ready = true;
        return true;
      }

      const create = await this.fetchImpl(
        `${this.baseUrl}/collections/${this.collectionName}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            vectors: { size: this.vectorSize, distance: "Cosine" },
          }),
        }
      );
      if (!create.ok) return false;

      await Promise.all(
        [
          { field_name: "symbol", field_schema: "keyword" },
          { field_name: "kind", field_schema: "keyword" },
          { field_name: "source", field_schema: "keyword" },
          { field_name: "periodEnd", field_schema: "keyword" },
          { field_name: "publishedAtTs", field_schema: "integer" },
          { field_name: "documentHash", field_schema: "keyword" },
          { field_name: "chunkId", field_schema: "keyword" },
        ].map((index) =>
          this.fetchImpl(
            `${this.baseUrl}/collections/${this.collectionName}/index`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(index),
            }
          )
        )
      );

      this.ready = true;
      return true;
    } catch {
      return false;
    }
  }

  async upsert(
    chunks: DocumentChunk[],
    vectors: number[][]
  ): Promise<number> {
    if (chunks.length !== vectors.length) return 0;
    if (chunks.length === 0) return 0;
    const ready = await this.ensureCollection();
    if (!ready) return 0;

    const valid = chunks
      .map((chunk, index) => ({ chunk, vector: vectors[index] }))
      .filter((item) => Array.isArray(item.vector) && item.vector.length > 0);

    const batchSize = 32;
    let inserted = 0;
    for (let start = 0; start < valid.length; start += batchSize) {
      const batch = valid.slice(start, start + batchSize);
      const response = await this.fetchImpl(
        `${this.baseUrl}/collections/${this.collectionName}/points`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            points: batch.map((item) => ({
              id: pointId(item.chunk.id),
              vector: item.vector,
              payload: chunkToPayload(item.chunk),
            })),
          }),
        }
      );
      if (!response.ok) return inserted;
      inserted += batch.length;
    }
    return inserted;
  }

  async search(
    vector: number[],
    filter?: DocumentSearchFilter,
    limit = 20
  ): Promise<DenseSearchHit[]> {
    const ready = await this.ensureCollection();
    if (!ready) return [];
    const qdrantFilter = buildQdrantFilter(filter);
    const response = await this.fetchImpl(
      `${this.baseUrl}/collections/${this.collectionName}/points/search`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vector,
          limit: Math.max(1, limit),
          with_payload: true,
          ...(qdrantFilter ? { filter: qdrantFilter } : {}),
        }),
      }
    );
    if (!response.ok) return [];
    const data = (await response.json()) as {
      result?: Array<{
        score?: number;
        payload?: Record<string, unknown>;
      }>;
    };
    const hits: DenseSearchHit[] = [];
    for (const item of data.result ?? []) {
      const chunk = payloadToChunk(item.payload);
      if (chunk) {
        hits.push({ chunk, score: item.score ?? 0 });
      }
    }
    return hits;
  }

  async deleteCollection(): Promise<"deleted" | "absent" | "failed"> {
    this.ready = false;
    try {
      const response = await this.fetchImpl(
        `${this.baseUrl}/collections/${this.collectionName}`,
        { method: "DELETE" }
      );
      if (response.ok) return "deleted";
      if (response.status === 404) return "absent";
      return "failed";
    } catch {
      return "failed";
    }
  }

  async deleteByDocumentHash(documentHash: string): Promise<boolean> {
    const ready = await this.ensureCollection();
    if (!ready) return false;
    const response = await this.fetchImpl(
      `${this.baseUrl}/collections/${this.collectionName}/points/delete`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filter: {
            must: [
              {
                key: "documentHash",
                match: { value: documentHash },
              },
            ],
          },
        }),
      }
    );
    return response.ok;
  }
}
