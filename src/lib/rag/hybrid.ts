import type { DenseSearchHit } from "./dense";
import type { SparseSearchHit } from "./sparse";
import type { EmbeddingFn } from "@/lib/vector/embeddings";
import type {
  DocumentChunk,
  DocumentSearchFilter,
  DocumentSearchHit,
} from "./types";

export interface RankedHit {
  chunk: DocumentChunk;
  score: number;
}

export interface FusionHit {
  chunk: DocumentChunk;
  fusedScore: number;
  ranks: number[];
}

export function reciprocalRankFusion(
  resultSets: RankedHit[][],
  options: { k?: number; limit?: number; weights?: number[] } = {}
): FusionHit[] {
  const k = options.k ?? 60;
  const limit = Math.max(1, options.limit ?? 20);
  const weights = options.weights ?? resultSets.map(() => 1);
  const merged = new Map<
    string,
    { chunk: DocumentChunk; fusedScore: number; ranks: number[] }
  >();

  resultSets.forEach((hits, setIndex) => {
    const weight = weights[setIndex] ?? 1;
    hits.forEach((hit, rank) => {
      const contribution = weight / (k + rank + 1);
      const existing = merged.get(hit.chunk.id);
      if (existing) {
        existing.fusedScore += contribution;
        existing.ranks.push(rank + 1);
      } else {
        merged.set(hit.chunk.id, {
          chunk: hit.chunk,
          fusedScore: contribution,
          ranks: [rank + 1],
        });
      }
    });
  });

  return [...merged.values()]
    .sort(
      (left, right) =>
        right.fusedScore - left.fusedScore ||
        left.chunk.ordinal - right.chunk.ordinal ||
        left.chunk.id.localeCompare(right.chunk.id)
    )
    .slice(0, limit);
}

export interface HybridSearchOptions {
  dense: {
    search(
      vector: number[],
      filter?: DocumentSearchFilter,
      limit?: number
    ): Promise<DenseSearchHit[]>;
  };
  sparse: {
    search(
      query: string,
      options?: { limit?: number; filter?: DocumentSearchFilter }
    ): SparseSearchHit[];
  };
  embed: EmbeddingFn;
  filter?: DocumentSearchFilter;
  limit?: number;
  candidateLimit?: number;
  rrfK?: number;
}

export async function hybridSearch(
  query: string,
  options: HybridSearchOptions
): Promise<DocumentSearchHit[]> {
  const limit = Math.max(1, options.limit ?? 10);
  const candidateLimit = Math.max(
    limit,
    options.candidateLimit ?? Math.max(limit * 4, 20)
  );

  let denseHits: DenseSearchHit[] = [];
  try {
    const vector = await options.embed(query, { kind: "query" });
    if (vector && vector.length > 0) {
      denseHits = await options.dense.search(
        vector,
        options.filter,
        candidateLimit
      );
    }
  } catch {
    denseHits = [];
  }

  const sparseHits = options.sparse.search(query, {
    limit: candidateLimit,
    filter: options.filter,
  });

  const fused = reciprocalRankFusion([denseHits, sparseHits], {
    k: options.rrfK ?? 60,
    limit,
  });
  const denseRank = new Map(
    denseHits.map((hit, index) => [hit.chunk.id, index + 1])
  );
  const sparseRank = new Map(
    sparseHits.map((hit, index) => [hit.chunk.id, index + 1])
  );
  const denseScore = new Map(
    denseHits.map((hit) => [hit.chunk.id, hit.score])
  );
  const sparseScore = new Map(
    sparseHits.map((hit) => [hit.chunk.id, hit.score])
  );

  return fused.map((hit) => ({
    chunk: hit.chunk,
    fusedScore: hit.fusedScore,
    denseScore: denseScore.get(hit.chunk.id),
    sparseScore: sparseScore.get(hit.chunk.id),
    denseRank: denseRank.get(hit.chunk.id),
    sparseRank: sparseRank.get(hit.chunk.id),
  }));
}
