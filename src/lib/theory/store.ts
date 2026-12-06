import crypto from "node:crypto";
import type {
  TheoryChunk,
  TheoryDomain,
  TheorySearchHit,
} from "./types";

export const THEORY_COLLECTION = "telaah_theory_chunks";
export const THEORY_DEFAULT_VECTOR_SIZE = 4096;

const DOMAINS: TheoryDomain[] = [
  "fundamental",
  "technical",
  "risk",
  "market",
];

export interface TheorySearchOptions {
  domain?: TheoryDomain;
  topic?: string;
  limit?: number;
}

export interface TheoryStore {
  upsert(chunks: TheoryChunk[], vectors: number[][]): Promise<number>;
  search(
    vector: number[],
    options?: TheorySearchOptions
  ): Promise<TheorySearchHit[]>;
}

export interface QdrantTheoryStoreOptions {
  baseUrl?: string;
  collectionName?: string;
  fetchImpl?: typeof fetch;
  vectorSize?: number;
}

export function theoryVectorSize(): number {
  const configured = Number(process.env.EMBEDDING_DIMENSIONS || 0);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : THEORY_DEFAULT_VECTOR_SIZE;
}

function pointId(id: string): string {
  const hash = crypto.createHash("md5").update(id).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isDomain(value: unknown): value is TheoryDomain {
  return typeof value === "string" && DOMAINS.includes(value as TheoryDomain);
}

function isLanguage(value: unknown): value is "id" | "en" {
  return value === "id" || value === "en";
}

function payloadToChunk(
  payload: Record<string, unknown> | null | undefined
): TheoryChunk | null {
  if (!payload) return null;
  const id =
    stringOrNull(payload.chunkId) ?? stringOrNull(payload.id);
  const documentId = stringOrNull(payload.documentId);
  const domain = payload.domain;
  const topic = stringOrNull(payload.topic);
  const title = stringOrNull(payload.title);
  const section = stringOrNull(payload.section);
  const text = stringOrNull(payload.text);
  const source = stringOrNull(payload.source);
  const version = stringOrNull(payload.version);
  const language = payload.language;
  const contentHash = stringOrNull(payload.contentHash);
  const ordinal =
    typeof payload.ordinal === "number" && Number.isFinite(payload.ordinal)
      ? payload.ordinal
      : null;

  if (
    !id ||
    !documentId ||
    !isDomain(domain) ||
    !topic ||
    !title ||
    !section ||
    !text ||
    !source ||
    !version ||
    !isLanguage(language) ||
    !contentHash ||
    ordinal === null
  ) {
    return null;
  }

  return {
    id,
    evidenceId:
      stringOrNull(payload.evidenceId) ??
      `theory_${contentHash.slice(0, 12)}`,
    documentId,
    domain,
    topic,
    title,
    section,
    text,
    source,
    sourceUrl: stringOrNull(payload.sourceUrl) ?? undefined,
    version,
    language,
    contentHash,
    ordinal,
  };
}

export class QdrantTheoryStore implements TheoryStore {
  private readonly baseUrl: string;
  private readonly collectionName: string;
  private readonly fetchImpl: typeof fetch;
  private readonly vectorSize: number;
  private ready = false;

  constructor(options: QdrantTheoryStoreOptions = {}) {
    this.baseUrl = (
      options.baseUrl ??
      process.env.QDRANT_URL ??
      "http://localhost:6333"
    )
      .trim()
      .replace(/\/+$/, "");
    this.collectionName = options.collectionName ?? THEORY_COLLECTION;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.vectorSize = options.vectorSize ?? theoryVectorSize();
  }

  private async ensureCollection(): Promise<boolean> {
    if (this.ready) return true;
    try {
      const check = await this.fetchImpl(
        `${this.baseUrl}/collections/${this.collectionName}`
      );
      if (!check.ok) {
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

        for (const field of ["domain", "topic", "version", "language"]) {
          await this.fetchImpl(
            `${this.baseUrl}/collections/${this.collectionName}/index`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                field_name: field,
                field_schema: "keyword",
              }),
            }
          );
        }
      }
      this.ready = true;
      return true;
    } catch {
      return false;
    }
  }

  async upsert(chunks: TheoryChunk[], vectors: number[][]): Promise<number> {
    const ready = await this.ensureCollection();
    if (!ready) return 0;

    const points = chunks
      .map((chunk, index) => {
        const vector = vectors[index];
        if (!Array.isArray(vector) || vector.length === 0) return null;
        return {
          id: pointId(chunk.id),
          vector,
          payload: {
            chunkId: chunk.id,
            evidenceId: chunk.evidenceId,
            documentId: chunk.documentId,
            domain: chunk.domain,
            topic: chunk.topic,
            title: chunk.title,
            section: chunk.section,
            text: chunk.text,
            source: chunk.source,
            sourceUrl: chunk.sourceUrl ?? null,
            version: chunk.version,
            language: chunk.language,
            contentHash: chunk.contentHash,
            ordinal: chunk.ordinal,
          },
        };
      })
      .filter((point): point is NonNullable<typeof point> => point !== null);

    if (points.length === 0) return 0;
    try {
      const response = await this.fetchImpl(
        `${this.baseUrl}/collections/${this.collectionName}/points`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ points }),
        }
      );
      return response.ok ? points.length : 0;
    } catch {
      return 0;
    }
  }

  async search(
    vector: number[],
    options: TheorySearchOptions = {}
  ): Promise<TheorySearchHit[]> {
    const ready = await this.ensureCollection();
    if (!ready || vector.length === 0) return [];

    const must: Array<Record<string, unknown>> = [];
    if (options.domain) {
      must.push({ key: "domain", match: { value: options.domain } });
    }
    if (options.topic) {
      must.push({ key: "topic", match: { value: options.topic } });
    }

    try {
      const response = await this.fetchImpl(
        `${this.baseUrl}/collections/${this.collectionName}/points/search`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            vector,
            limit: Math.max(1, Math.min(options.limit ?? 5, 20)),
            with_payload: true,
            score_threshold: 0.2,
            ...(must.length > 0 ? { filter: { must } } : {}),
          }),
        }
      );
      if (!response.ok) return [];
      const data = (await response.json()) as {
        result?: Array<{ score?: unknown; payload?: Record<string, unknown> | null }>;
      };
      return (data.result ?? [])
        .map((hit) => {
          if (!hit || typeof hit !== "object") return null;
          const chunk = payloadToChunk(hit.payload);
          if (!chunk || typeof hit.score !== "number" || !Number.isFinite(hit.score)) {
            return null;
          }
          return { chunk, score: hit.score } satisfies TheorySearchHit;
        })
        .filter((hit): hit is TheorySearchHit => hit !== null);
    } catch {
      return [];
    }
  }
}
