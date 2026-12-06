import { tokenize } from "@/lib/rag/sparse";
import { getEmbedding, type EmbeddingFn } from "@/lib/vector/embeddings";
import { chunkTheoryCorpus } from "./chunk";
import { THEORY_DOCUMENTS } from "./corpus";
import { QdrantTheoryStore, type TheoryStore } from "./store";
import type {
  TheoryChunk,
  TheoryDomain,
  TheorySearchHit,
} from "./types";

const CONCEPTUAL_PATTERN =
  /\b(apa itu|pengertian|definisi|jelaskan|cara|bagaimana|kenapa|mengapa|aturan|framework)\b/i;
const ISSUER_FACT_PATTERN =
  /\b(berapa|harga|sekarang|hari ini|nilai|level|target)\b/i;

const DOMAIN_PATTERNS: Array<{
  domain: TheoryDomain;
  pattern: RegExp;
}> = [
  {
    domain: "fundamental",
    pattern:
      /\b(per|pbv|valuasi|dcf|ev|ebitda|laporan keuangan|laba|margin|roe|roa|der|rasio|arus kas|dividen|bank|nim|npl|car|casa)\b/i,
  },
  {
    domain: "technical",
    pattern:
      /\b(rsi|macd|sma|ema|bollinger|atr|support|resistance|trend|breakout|volume|candlestick|chart|pola|fibonacci|harmonic|timeframe|momentum)\b/i,
  },
  {
    domain: "risk",
    pattern:
      /\b(stop loss|stop-loss|position sizing|ukuran posisi|risiko|risk|drawdown|invalidasi|invalidation|money management|backtest|backtesting)\b/i,
  },
  {
    domain: "market",
    pattern:
      /\b(ara|arb|tick|lot|jam perdagangan|likuiditas|bursa|idx|mikrostruktur|microstructure)\b/i,
  },
];

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function inferTheoryDomains(question: string): TheoryDomain[] {
  const text = normalize(question);
  const domains = DOMAIN_PATTERNS.filter(({ pattern }) =>
    pattern.test(text)
  ).map(({ domain }) => domain);
  return domains.length > 0 ? domains : ["fundamental"];
}

export function routeTheoryQuery(question: string): {
  useTheory: boolean;
  domains: TheoryDomain[];
  reason: string;
} {
  const text = normalize(question);
  const domains = inferTheoryDomains(question);
  const conceptual = CONCEPTUAL_PATTERN.test(text);
  const issuerFact =
    ISSUER_FACT_PATTERN.test(text) || /\b[A-Z]{4}\b/.test(question);

  if (!conceptual) {
    return { useTheory: false, domains, reason: "not_conceptual" };
  }
  if (issuerFact) {
    return { useTheory: false, domains, reason: "issuer_fact" };
  }
  return { useTheory: true, domains, reason: "theory_conceptual" };
}

const KEY_CONCEPTS = [
  "per",
  "pbv",
  "rsi",
  "macd",
  "sma",
  "ema",
  "dcf",
  "ev/ebitda",
  "ara",
  "arb",
  "stop loss",
  "position sizing",
  "backtest",
  "valuasi",
  "arus kas",
  "laporan keuangan",
  "dividen",
  "bank",
  "support",
  "resistance",
  "breakout",
  "volume",
  "drawdown",
];

function theoryQueryTerms(question: string): Set<string> {
  const terms = new Set(tokenize(question));
  const lower = normalize(question);
  for (const term of KEY_CONCEPTS) {
    if (lower.includes(term)) terms.add(term);
  }
  return terms;
}

function hasTerm(haystack: string, term: string): boolean {
  if (term.includes(" ")) return haystack.includes(term);
  return new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(
    haystack
  );
}

function lexicalScore(
  question: string,
  chunk: TheoryChunk
): number {
  const queryTerms = theoryQueryTerms(question);
  if (queryTerms.size === 0) return 0;
  const title = normalize(chunk.title);
  const section = normalize(chunk.section);
  const text = normalize(chunk.text);
  let textOverlap = 0;
  let titleOverlap = 0;
  let sectionOverlap = 0;
  for (const term of queryTerms) {
    if (hasTerm(text, term)) textOverlap += 1;
    if (hasTerm(title, term)) titleOverlap += 1;
    if (hasTerm(section, term)) sectionOverlap += 1;
  }
  return (
    textOverlap / queryTerms.size +
    0.5 * (titleOverlap / queryTerms.size) +
    0.25 * (sectionOverlap / queryTerms.size)
  );
}

export function searchTheoryLexically(
  question: string,
  chunks: TheoryChunk[] = [],
  limit = 5
): TheorySearchHit[] {
  return chunks
    .map((chunk) => {
      const score = lexicalScore(question, chunk);
      return { chunk, score, lexicalScore: score };
    })
    .filter((hit) => hit.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.chunk.ordinal - right.chunk.ordinal ||
        left.chunk.id.localeCompare(right.chunk.id)
    )
    .slice(0, Math.max(1, limit));
}

export interface RetrieveTheoryOptions {
  limit?: number;
  domain?: TheoryDomain;
  store?: TheoryStore;
  embed?: EmbeddingFn;
}

export async function retrieveTheoryKnowledge(
  question: string,
  options: RetrieveTheoryOptions = {}
): Promise<TheorySearchHit[]> {
  const limit = Math.max(1, Math.min(options.limit ?? 5, 10));
  const domains = options.domain
    ? [options.domain]
    : inferTheoryDomains(question);
  const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);
  const lexicalFallback = () => searchTheoryLexically(question, chunks, limit);

  const embed = options.embed ?? getEmbedding;
  const store = options.store ?? new QdrantTheoryStore();

  try {
    const vector = await embed(question, { kind: "query" });
    if (!vector || vector.length === 0) return lexicalFallback();

    const denseHits: TheorySearchHit[] = [];
    for (const domain of domains) {
      try {
        const hits = await store.search(vector, {
          domain,
          limit: Math.max(limit, 3),
        });
        denseHits.push(...hits);
      } catch {
        // Try the next domain; lexical fallback handles a total outage.
      }
    }

    if (denseHits.length === 0) return lexicalFallback();

    const unique = new Map<string, TheorySearchHit>();
    for (const hit of denseHits) {
      const existing = unique.get(hit.chunk.id);
      if (!existing || hit.score > existing.score) unique.set(hit.chunk.id, hit);
    }
    return [...unique.values()]
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  } catch {
    return lexicalFallback();
  }
}
