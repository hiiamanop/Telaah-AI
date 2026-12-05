import { matchesDocumentFilter } from "./filters";
import type {
  DocumentChunk,
  DocumentSearchFilter,
} from "./types";

const STOPWORDS = new Set([
  "dan",
  "yang",
  "untuk",
  "dengan",
  "pada",
  "dari",
  "ini",
  "itu",
  "adalah",
  "dalam",
  "sebagai",
  "oleh",
  "atau",
  "juga",
  "akan",
  "tidak",
  "ada",
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "are",
  "was",
  "were",
  "has",
  "have",
  "had",
  "not",
  "but",
  "you",
  "our",
  "their",
  "its",
  "per",
  "rp",
  "pt",
]);

export interface SparseSearchHit {
  chunk: DocumentChunk;
  score: number;
}

interface IndexedChunk {
  chunk: DocumentChunk;
  termFreqs: Map<string, number>;
  length: number;
}

export interface BM25Options {
  k1?: number;
  b?: number;
}

export function tokenize(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9%.,-]+/g, " ")
    .split(/\s+/)
    .map((token) => token.replace(/^[.,-]+|[.,-]+$/g, ""))
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

function chunkText(chunk: DocumentChunk): string {
  return [
    chunk.metadata.symbol,
    chunk.metadata.title,
    chunk.section,
    chunk.text,
  ].join(" ");
}

export class BM25Index {
  private readonly chunks = new Map<string, IndexedChunk>();
  private readonly documentFreq = new Map<string, number>();
  private totalLength = 0;
  private readonly k1: number;
  private readonly b: number;

  constructor(options: BM25Options = {}) {
    this.k1 = options.k1 ?? 1.5;
    this.b = options.b ?? 0.75;
  }

  get size(): number {
    return this.chunks.size;
  }

  addChunks(chunks: DocumentChunk[]): number {
    let added = 0;
    for (const chunk of chunks) {
      if (this.chunks.has(chunk.id)) continue;
      const tokens = tokenize(chunkText(chunk));
      const termFreqs = new Map<string, number>();
      for (const token of tokens) {
        termFreqs.set(token, (termFreqs.get(token) ?? 0) + 1);
      }
      this.chunks.set(chunk.id, {
        chunk,
        termFreqs,
        length: tokens.length,
      });
      for (const term of termFreqs.keys()) {
        this.documentFreq.set(
          term,
          (this.documentFreq.get(term) ?? 0) + 1
        );
      }
      this.totalLength += tokens.length;
      added += 1;
    }
    return added;
  }

  removeDocument(documentHash: string): number {
    let removed = 0;
    for (const [id, entry] of this.chunks.entries()) {
      if (entry.chunk.metadata.documentHash !== documentHash) continue;
      this.chunks.delete(id);
      for (const term of entry.termFreqs.keys()) {
        const next = (this.documentFreq.get(term) ?? 1) - 1;
        if (next <= 0) this.documentFreq.delete(term);
        else this.documentFreq.set(term, next);
      }
      this.totalLength -= entry.length;
      removed += 1;
    }
    return removed;
  }

  search(
    query: string,
    options: { limit?: number; filter?: DocumentSearchFilter } = {}
  ): SparseSearchHit[] {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0 || this.chunks.size === 0) return [];

    const limit = Math.max(1, options.limit ?? 20);
    const total = this.chunks.size;
    const avgLength = total === 0 ? 0 : this.totalLength / total;
    const scored: SparseSearchHit[] = [];

    for (const entry of this.chunks.values()) {
      if (!matchesDocumentFilter(entry.chunk, options.filter)) continue;
      let score = 0;
      for (const term of terms) {
        const frequency = entry.termFreqs.get(term);
        if (!frequency) continue;
        const documentFrequency = this.documentFreq.get(term) ?? 0;
        const idf = Math.log(
          1 + (total - documentFrequency + 0.5) / (documentFrequency + 0.5)
        );
        const denominator =
          frequency +
          this.k1 *
            (1 - this.b + this.b * (entry.length / Math.max(avgLength, 1)));
        score += idf * ((frequency * (this.k1 + 1)) / denominator);
      }
      if (score > 0) scored.push({ chunk: entry.chunk, score });
    }

    return scored
      .sort(
        (left, right) =>
          right.score - left.score ||
          left.chunk.ordinal - right.chunk.ordinal ||
          left.chunk.id.localeCompare(right.chunk.id)
      )
      .slice(0, limit);
  }

  toJSON(): { version: 1; chunks: DocumentChunk[] } {
    return {
      version: 1,
      chunks: [...this.chunks.values()].map((entry) => entry.chunk),
    };
  }

  static fromJSON(value: unknown): BM25Index {
    const index = new BM25Index();
    if (!value || typeof value !== "object") return index;
    const data = value as { version?: unknown; chunks?: unknown };
    if (data.version !== 1 || !Array.isArray(data.chunks)) return index;
    const chunks = data.chunks.filter(
      (chunk): chunk is DocumentChunk =>
        Boolean(
          chunk &&
            typeof chunk === "object" &&
            typeof (chunk as DocumentChunk).id === "string" &&
            typeof (chunk as DocumentChunk).text === "string" &&
            (chunk as DocumentChunk).metadata &&
            typeof (chunk as DocumentChunk).metadata === "object"
        )
    );
    index.addChunks(chunks);
    return index;
  }
}
