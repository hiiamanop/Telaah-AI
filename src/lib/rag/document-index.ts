import { getEmbedding } from "@/lib/vector/embeddings";
import { QdrantDocumentStore, type DenseSearchHit } from "./dense";
import { hybridSearch, type HybridSearchOptions } from "./hybrid";
import { BM25Index } from "./sparse";
import type {
  DocumentChunk,
  DocumentSearchFilter,
} from "./types";

export interface DocumentDenseStore {
  upsert(chunks: DocumentChunk[], vectors: number[][]): Promise<number>;
  search(
    vector: number[],
    filter?: DocumentSearchFilter,
    limit?: number
  ): Promise<DenseSearchHit[]>;
}

export interface DocumentIndexOptions {
  dense?: DocumentDenseStore;
  sparse?: BM25Index;
  sparseState?: unknown;
  embed?: (text: string) => Promise<number[] | null>;
  batchSize?: number;
}

export type DocumentSearchOptions = Omit<
  HybridSearchOptions,
  "dense" | "sparse" | "embed"
>;

export interface IndexResult {
  denseIndexed: number;
  sparseIndexed: number;
  skipped: number;
}

export class DocumentIndex {
  readonly dense: DocumentDenseStore;
  readonly sparse: BM25Index;
  private readonly embed: (text: string) => Promise<number[] | null>;
  private readonly batchSize: number;

  constructor(options: DocumentIndexOptions = {}) {
    this.dense = options.dense ?? new QdrantDocumentStore();
    this.sparse =
      options.sparse ??
      (options.sparseState
        ? BM25Index.fromJSON(options.sparseState)
        : new BM25Index());
    this.embed = options.embed ?? getEmbedding;
    this.batchSize = Math.max(1, options.batchSize ?? 8);
  }

  async indexChunks(chunks: DocumentChunk[]): Promise<IndexResult> {
    const unique = [...new Map(chunks.map((chunk) => [chunk.id, chunk])).values()];
    const sparseIndexed = this.sparse.addChunks(unique);

    const validChunks: DocumentChunk[] = [];
    const validVectors: number[][] = [];
    for (let start = 0; start < unique.length; start += this.batchSize) {
      const batch = unique.slice(start, start + this.batchSize);
      const vectors = await Promise.all(
        batch.map((chunk) =>
          this.embed(
            `${chunk.metadata.title}\n${chunk.section}\n${chunk.text}`
          ).catch(() => null)
        )
      );
      batch.forEach((chunk, index) => {
        const vector = vectors[index];
        if (Array.isArray(vector) && vector.length > 0) {
          validChunks.push(chunk);
          validVectors.push(vector);
        }
      });
    }

    const denseIndexed = await this.dense.upsert(validChunks, validVectors);
    return {
      denseIndexed,
      sparseIndexed,
      skipped: unique.length - denseIndexed,
    };
  }

  async search(
    query: string,
    options: DocumentSearchOptions = {}
  ) {
    return hybridSearch(query, {
      dense: this.dense,
      sparse: this.sparse,
      embed: this.embed,
      ...options,
    });
  }

  exportSparse(): ReturnType<BM25Index["toJSON"]> {
    return this.sparse.toJSON();
  }

  removeDocument(documentHash: string): number {
    return this.sparse.removeDocument(documentHash);
  }
}
