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
  /\b(apa itu|apa artinya|arti|apakah|pengertian|definisi|jelaskan|cara|bagaimana|kenapa|mengapa|aturan|framework)\b/i;
const INTERPRETATION_PATTERN = /\b(apa artinya|arti|maksud|interpretasi)\b/i;
const ISSUER_FACT_PATTERN = /\b(berapa|harga|sekarang|hari ini)\b/i;
const THEORY_ACRONYMS = new Set([
  "ATR",
  "ARA",
  "ARB",
  "CASA",
  "DCF",
  "EMA",
  "EPS",
  "MACD",
  "NIM",
  "NPL",
  "PBV",
  "PER",
  "ROA",
  "ROE",
  "RSI",
  "SMA",
  "VWAP",
]);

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
  const interpretation = INTERPRETATION_PATTERN.test(text);
  const factRequest = ISSUER_FACT_PATTERN.test(text);
  const tickers = question.match(/\b[A-Z]{4}\b/g) ?? [];
  const hasIssuerTicker = tickers.some(
    (ticker) => !THEORY_ACRONYMS.has(ticker)
  );

  if (!conceptual) {
    return { useTheory: false, domains, reason: "not_conceptual" };
  }
  if (hasIssuerTicker && !interpretation) {
    return { useTheory: false, domains, reason: "issuer_fact" };
  }
  if (factRequest && !interpretation) {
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

function hasTerm(haystack: string, term: string): boolean {
  if (term.includes(" ")) return haystack.includes(term);
  return new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(
    haystack
  );
}

function theoryQueryTerms(question: string): Set<string> {
  const terms = new Set(tokenize(question));
  const lower = normalize(question);
  for (const term of KEY_CONCEPTS) {
    if (hasTerm(lower, term)) terms.add(term);
  }
  return terms;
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

function capTheoryHits(
  hits: TheorySearchHit[],
  limit: number,
  domains: TheoryDomain[]
): TheorySearchHit[] {
  const maxPerDomain = domains.length > 1 ? 2 : limit;
  const counts = new Map<TheoryDomain, number>();
  const capped: TheorySearchHit[] = [];
  for (const hit of hits) {
    const count = counts.get(hit.chunk.domain) ?? 0;
    if (count >= maxPerDomain) continue;
    capped.push(hit);
    counts.set(hit.chunk.domain, count + 1);
    if (capped.length >= limit) break;
  }
  return capped;
}

export function searchTheoryLexically(
  question: string,
  chunks: TheoryChunk[] = [],
  limit = 3,
  domains: TheoryDomain[] = []
): TheorySearchHit[] {
  const scoped =
    domains.length > 0
      ? chunks.filter((chunk) => domains.includes(chunk.domain))
      : chunks;
  const scored = scoped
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
    );
  return capTheoryHits(scored, Math.max(1, limit), domains);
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
  const limit = Math.max(1, Math.min(options.limit ?? 3, 10));
  const domains = options.domain
    ? [options.domain]
    : inferTheoryDomains(question);
  const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);
  const lexicalFallback = () =>
    searchTheoryLexically(question, chunks, limit, domains);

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
        denseHits.push(
          ...hits.filter((hit) => domains.includes(hit.chunk.domain))
        );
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
    const sorted = [...unique.values()].sort(
      (left, right) => right.score - left.score
    );
    return capTheoryHits(sorted, limit, domains);
  } catch {
    return lexicalFallback();
  }
}
