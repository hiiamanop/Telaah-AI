import companiesData from "@/data/idx-companies.json";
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
  /\b(apa itu|apa artinya|arti|apakah|pengertian|definisi|jelaskan|cara|bagaimana|kapan|kenapa|mengapa|aturan|framework)\b/i;
const ISSUER_FACT_PATTERN = /\b(berapa|sekarang|hari ini)\b/i;
const REPORT_CONTEXT_PATTERN =
  /\b(perseroan|emiten|laporan ini|saham ini|kuartal|terakhir|peer|yoy|q[1-4])\b/i;
const REPORT_RELATIVE_PATTERN =
  /\b(kenapa|mengapa)\b.{0,50}\b(margin|valuasi|pendapatan|laba|kinerja|prospek|risiko)\b/i;
const REPORT_DIRECTION_PATTERN =
  /\b(margin|valuasi|pendapatan|laba|kinerja|prospek|risiko)\b.{0,30}\b(turun|naik|meningkat|menurun|melemah|membaik|terakhir|kuartal|peer|yoy)\b/i;
const THEORY_ACRONYMS = new Set([
  "ATR",
  "ARA",
  "ARB",
  "BANK",
  "CASA",
  "DCF",
  "EMA",
  "EPS",
  "IHSG",
  "KSEI",
  "MACD",
  "NIM",
  "NPL",
  "PBV",
  "PER",
  "ROA",
  "ROE",
  "RSI",
  "RUPS",
  "SMA",
  "VWAP",
]);

// Four-letter Indonesian words that collide with IDX tickers. Lowercase
// occurrences should not be treated as issuer references.
const COMMON_WORDS = new Set([
  "alam",
  "artha",
  "auto",
  "bank",
  "bayu",
  "buka",
  "bumi",
  "data",
  "duta",
  "emas",
  "energi",
  "food",
  "global",
  "graha",
  "indo",
  "inti",
  "jaya",
  "karya",
  "kota",
  "laba",
  "pada",
  "area",
  "satu",
  "kuat",
  "mega",
  "media",
  "cash",
  "flow",
  "naik",
  "uang",
  "unit",
  "baik",
  "pola",
  "real",
  "good",
  "mark",
  "mitra",
  "multi",
  "sari",
  "sumber",
  "surya",
  "tech",
  "wira",
]);

const IDX_COMPANIES = companiesData as Array<{ symbol: string; name: string }>;
const IDX_SYMBOLS = new Set(
  IDX_COMPANIES.map((company) => company.symbol.toUpperCase())
);
const IDX_NAMES = IDX_COMPANIES.map((company) =>
  company.name
    .toLowerCase()
    .replace(/\b(pt|tbk|persero)\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
).filter((name) => name.length >= 8 && name.split(" ").length >= 2);

export function extractIssuerTickers(text: string): string[] {
  const tokens = text.match(/\b[A-Za-z]{4}\b/g) ?? [];
  return [
    ...new Set(
      tokens
        .map((token) => token.toUpperCase())
        .filter((token) => {
          const lower = token.toLowerCase();
          if (COMMON_WORDS.has(lower)) return false;
          if (!IDX_SYMBOLS.has(token)) return false;
          return !THEORY_ACRONYMS.has(token);
        })
    ),
  ];
}

const IDX_NAME_TO_SYMBOL = IDX_COMPANIES.map((company) => ({
  symbol: company.symbol.toUpperCase(),
  name: company.name
    .toLowerCase()
    .replace(/\b(pt|tbk|persero)\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim(),
})).filter((entry) => entry.name.length >= 8 && entry.name.split(" ").length >= 2);

export function extractIssuerMentions(text: string): string[] {
  const lower = normalize(text);
  const fromNames = IDX_NAME_TO_SYMBOL.filter((entry) =>
    lower.includes(entry.name)
  ).map((entry) => entry.symbol);
  return [...new Set([...extractIssuerTickers(text), ...fromNames])];
}

export function hasIssuerCompanyName(text: string): boolean {
  const lower = normalize(text);
  return IDX_NAMES.some((name) => lower.includes(name));
}

export function hasIssuerReference(text: string): boolean {
  const tokens = text.match(/\b[A-Za-z]{4}\b/g) ?? [];
  if (
    tokens.some((token) => {
      const lower = token.toLowerCase();
      if (COMMON_WORDS.has(lower)) return false;
      const upper = token.toUpperCase();
      if (!IDX_SYMBOLS.has(upper) || THEORY_ACRONYMS.has(upper)) return false;
      return true;
    })
  ) {
    return true;
  }
  const lower = normalize(text);
  return IDX_NAMES.some((name) => lower.includes(name));
}

const DOMAIN_PATTERNS: Array<{
  domain: TheoryDomain;
  pattern: RegExp;
}> = [
  {
    domain: "fundamental",
    pattern:
      /\b(per|pbv|valuasi|dcf|ev|ebitda|laporan keuangan|cash flow|nilai buku|book value|harga wajar|nilai intrinsik|laba|margin|roe|roa|der|rasio|arus kas|dividen|bank|nim|npl|car|casa)\b/i,
  },
  {
    domain: "technical",
    pattern:
      /\b(rsi|macd|sma|ema|moving average|bollinger|atr|support|resistance|trend|breakout|volume|candlestick|chart|pola|fibonacci|harmonic|timeframe|momentum|vwap|slippage)\b/i,
  },
  {
    domain: "risk",
    pattern:
      /\b(stop loss|stop-loss|position sizing|ukuran posisi|risiko|risk|drawdown|invalidasi|invalidation|money management|backtest|backtesting)\b/i,
  },
  {
    domain: "market",
    pattern:
      /\b(ara|arb|tick|lot|jam perdagangan|likuiditas|bursa|idx|ihsg|rups|ksei|data pasar|pasar modal|mikrostruktur|microstructure)\b/i,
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
  const domainSignal = DOMAIN_PATTERNS.some(({ pattern }) => pattern.test(text));
  const factRequest = ISSUER_FACT_PATTERN.test(text);
  const reportContext =
    REPORT_CONTEXT_PATTERN.test(text) ||
    REPORT_RELATIVE_PATTERN.test(text) ||
    REPORT_DIRECTION_PATTERN.test(text);

  if (!conceptual) {
    return { useTheory: false, domains, reason: "not_conceptual" };
  }
  if (hasIssuerReference(question) || reportContext) {
    return { useTheory: false, domains, reason: "issuer_fact" };
  }
  if (factRequest) {
    return { useTheory: false, domains, reason: "issuer_fact" };
  }
  if (!domainSignal) {
    return { useTheory: false, domains, reason: "no_theory_domain" };
  }
  return { useTheory: true, domains, reason: "theory_conceptual" };
}

const MIXED_CUE_PATTERN =
  /\b(apa itu|apa arti|apa artinya|maksud|implikasi|secara teori|menurut teori|definisi|pengertian|membaca|menafsirkan|murah|mahal|overbought|oversold|valid|sehat|aman|berisiko)\b/i;
const MIXED_VALUE_CUE =
  /\b(murah|mahal|overbought|oversold|valid|sehat|aman|berisiko|secara teori|menurut teori|implikasi|maksud|membaca|menafsirkan)\b/i;
const PURE_DEFINITION_CUE = /\b(apa itu|apa arti|apa artinya|definisi|pengertian)\b/i;
const REPORT_SUBJECT_PATTERN =
  /\b(valuasi|margin|kinerja|laba|pendapatan|harga|saham|emiten|perusahaan|hutang|arus kas|dividen|risiko)\b/i;

export interface MixedTheoryRoute {
  useTheory: boolean;
  domains: TheoryDomain[];
  reason: string;
}

/**
 * Mixed questions keep issuer facts and theory in separate planes. The cue
 * must be explicit (interpretation/valuation/validity), so ordinary issuer
 * fact or narrative questions stay on the structured/report path.
 */
export function routeMixedTheoryQuery(
  question: string,
  options: { reportActive?: boolean } = {}
): MixedTheoryRoute {
  const text = normalize(question);
  const domains = inferTheoryDomains(question);
  const domainSignal = DOMAIN_PATTERNS.some(({ pattern }) => pattern.test(text));
  const explicitIssuerContext =
    hasIssuerReference(question) ||
    REPORT_CONTEXT_PATTERN.test(text) ||
    REPORT_RELATIVE_PATTERN.test(text) ||
    REPORT_DIRECTION_PATTERN.test(text);
  const reportSubject =
    options.reportActive === true && REPORT_SUBJECT_PATTERN.test(text);
  const issuerContext = explicitIssuerContext || reportSubject;
  const cue = MIXED_CUE_PATTERN.test(text);

  if (!issuerContext) {
    return { useTheory: false, domains, reason: "no_issuer_context" };
  }
  if (!domainSignal) {
    return { useTheory: false, domains, reason: "no_theory_domain" };
  }
  if (!cue) {
    return { useTheory: false, domains, reason: "no_mixed_cue" };
  }
  // A definitional question that only borrows the active report's subject
  // ("Apa itu valuasi?") is still pure theory. It needs an explicit value
  // reference before it becomes mixed.
  if (
    !explicitIssuerContext &&
    reportSubject &&
    (PURE_DEFINITION_CUE.test(text) || !MIXED_VALUE_CUE.test(text))
  ) {
    return { useTheory: false, domains, reason: "pure_theory_definition" };
  }
  return { useTheory: true, domains, reason: "mixed" };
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

const QUERY_ALIASES: Record<string, string[]> = {
  der: ["debt-to-equity", "debt to equity", "leverage"],
  "arus kas": ["cash flow"],
  "tata kelola": ["governance"],
};

function theoryQueryTerms(question: string): Set<string> {
  const terms = new Set(tokenize(question));
  const lower = normalize(question);
  for (const term of KEY_CONCEPTS) {
    if (hasTerm(lower, term)) terms.add(term);
  }
  for (const [term, aliases] of Object.entries(QUERY_ALIASES)) {
    if (hasTerm(lower, term)) {
      for (const alias of aliases) terms.add(alias);
    }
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
  domains?: TheoryDomain[];
  store?: TheoryStore;
  embed?: EmbeddingFn;
}

export async function retrieveTheoryKnowledge(
  question: string,
  options: RetrieveTheoryOptions = {}
): Promise<TheorySearchHit[]> {
  const limit = Math.max(1, Math.min(options.limit ?? 3, 10));
  const domains =
    options.domains && options.domains.length > 0
      ? options.domains
      : options.domain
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
