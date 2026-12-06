import type { IntentType } from "@/lib/agent/types";
import { tokenize } from "./sparse";
import type {
  DocumentSearchFilter,
  DocumentSearchHit,
  RetrievedDocument,
} from "./types";

const NARRATIVE_PATTERN =
  /kenapa|mengapa|alasan|penjelasan|menurut|kutip|halaman|catatan|risiko|strategi|prospek|manajemen|segmen|diskusi|md&a|outlook|dividen|rights issue|akuisisi|merger|siaran pers|berita|filing|laporan|ekuitas|arus kas|tata kelola|gcg|kinerja|annual report|prospektus/i;

const NEWS_PATTERN =
  /berita|news|siaran pers|press release|pengumuman pasar|diberitakan|pemberitaan/i;
const FILING_PATTERN =
  /filing|laporan keuangan|financial statement|laporan tahunan|annual report|md&a|prospektus/i;

const STRUCTURED_PATTERN =
  /^(berapa|what is|how much)\b|harga|rsi|macd|sma|foreign flow|broker summary|per\b|pbv/i;

const SECTION_TERMS = [
  "risiko",
  "strategi",
  "manajemen",
  "prospek",
  "segmen",
  "dividen",
  "diskusi",
  "analisis",
];

export interface DocumentRouteOptions {
  symbol?: string;
  intent?: IntentType;
  explicit?: boolean;
}

export interface DocumentRoute {
  useDocuments: boolean;
  reason: string;
  filter: DocumentSearchFilter;
}

export function routeDocumentQuery(
  query: string,
  options: DocumentRouteOptions = {}
): DocumentRoute {
  const filter: DocumentSearchFilter = {};
  if (options.symbol) {
    filter.symbol = options.symbol.toUpperCase().replace(".JK", "");
  }

  const wantsNews = NEWS_PATTERN.test(query);
  const wantsFiling = FILING_PATTERN.test(query);
  if (wantsNews && wantsFiling) filter.kinds = ["news", "filing"];
  else if (wantsFiling) filter.kinds = ["filing"];
  else if (wantsNews) filter.kinds = ["news"];

  const narrative = NARRATIVE_PATTERN.test(query);
  const intentNeedsDocuments =
    options.intent === "news_event" || options.intent === "thesis_review";

  if (narrative || options.explicit || intentNeedsDocuments) {
    return {
      useDocuments: true,
      reason: narrative
        ? "narrative_query"
        : options.explicit
          ? "explicit"
          : "intent_requires_documents",
      filter,
    };
  }

  if (STRUCTURED_PATTERN.test(query)) {
    return { useDocuments: false, reason: "structured_fact", filter };
  }

  return { useDocuments: false, reason: "default_structured", filter };
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export interface RerankedDocumentHit extends DocumentSearchHit {
  rerankScore: number;
}

const HIGH_SIGNAL_TERMS = new Set([
  "segmen",
  "strategi",
  "prospek",
  "margin",
  "tata",
  "kelola",
  "gcg",
  "governance",
  "dividen",
  "risiko",
  "arus",
  "kas",
  "ekuitas",
  "akuisisi",
  "merger",
  "rights",
  "buyback",
]);

function queryTermWeight(term: string): number {
  return HIGH_SIGNAL_TERMS.has(term) ? 3 : 1;
}

export function rerankDocumentHits(
  hits: DocumentSearchHit[],
  options: { query: string; now?: Date }
): RerankedDocumentHit[] {
  const queryTerms = new Set(tokenize(options.query));
  const normalizedQuery = normalizeText(options.query);
  const now = options.now ?? new Date();

  return hits
    .map((hit) => {
      const haystack = normalizeText(
        `${hit.chunk.metadata.title} ${hit.chunk.section} ${hit.chunk.text}`
      );
      const chunkTerms = new Set(tokenize(haystack));
      let overlap = 0;
      let totalWeight = 0;
      for (const term of queryTerms) {
        const weight = queryTermWeight(term);
        totalWeight += weight;
        if (chunkTerms.has(term)) overlap += weight;
      }
      const lexical = totalWeight === 0 ? 0 : overlap / totalWeight;
      const phrase =
        normalizedQuery.length >= 8 && haystack.includes(normalizedQuery)
          ? 0.25
          : 0;
      const published = Date.parse(hit.chunk.metadata.publishedAt);
      const ageDays = Number.isFinite(published)
        ? Math.max(0, now.getTime() - published) / 86_400_000
        : Number.POSITIVE_INFINITY;
      const recency = Number.isFinite(ageDays)
        ? Math.max(0, 1 - ageDays / 730) * 0.1
        : 0;
      const section = hit.chunk.section.toLowerCase();
      const sectionBonus = SECTION_TERMS.some(
        (term) =>
          queryTerms.has(term) && section.includes(term)
      )
        ? 0.15
        : 0;
      const titleTerms = new Set(tokenize(hit.chunk.metadata.title));
      let titleOverlap = 0;
      for (const term of queryTerms) {
        if (titleTerms.has(term)) titleOverlap += 1;
      }
      const titleBonus =
        queryTerms.size === 0 ? 0 : (titleOverlap / queryTerms.size) * 0.1;

      return {
        ...hit,
        rerankScore:
          hit.fusedScore +
          0.6 * lexical +
          phrase +
          recency +
          sectionBonus +
          titleBonus,
      };
    })
    .sort(
      (left, right) =>
        right.rerankScore - left.rerankScore ||
        right.fusedScore - left.fusedScore ||
        left.chunk.ordinal - right.chunk.ordinal ||
        left.chunk.id.localeCompare(right.chunk.id)
    );
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

export interface AssembleDocumentOptions {
  maxDocuments?: number;
  maxChars?: number;
}

export function assembleDocumentContext(
  hits: RerankedDocumentHit[],
  options: AssembleDocumentOptions = {}
): RetrievedDocument[] {
  const maxDocuments = Math.max(1, options.maxDocuments ?? 5);
  const maxChars = Math.max(200, options.maxChars ?? 6000);
  const seen = new Set<string>();
  const documents: RetrievedDocument[] = [];
  let usedChars = 0;

  for (const hit of hits) {
    if (documents.length >= maxDocuments) break;
    const key = `${hit.chunk.documentId}:${hit.chunk.section}`;
    if (seen.has(key)) continue;

    const available = maxChars - usedChars;
    if (available <= 0) break;
    const text = truncate(hit.chunk.text.trim(), available);
    if (!text) continue;

    const parentAvailable = Math.min(
      600,
      maxChars - usedChars - text.length
    );
    const parentText =
      parentAvailable > 0 && hit.chunk.parentText
        ? truncate(hit.chunk.parentText.trim(), parentAvailable)
        : undefined;
    const evidenceId = `doc_${(
      hit.chunk.metadata.contentHash || hit.chunk.id
    ).slice(0, 12)}`;

    documents.push({
      evidenceId,
      documentId: hit.chunk.documentId,
      chunkId: hit.chunk.id,
      symbol: hit.chunk.symbol,
      kind: hit.chunk.kind,
      title: hit.chunk.metadata.title,
      section: hit.chunk.section,
      page: hit.chunk.page,
      sourceUrl: hit.chunk.metadata.sourceUrl,
      publishedAt: hit.chunk.metadata.publishedAt,
      text,
      parentText,
      score: Number(hit.rerankScore.toFixed(4)),
    });
    usedChars += text.length + (parentText?.length ?? 0);
    seen.add(key);
  }

  return documents;
}

export interface DocumentSearcher {
  search(
    query: string,
    options?: { filter?: DocumentSearchFilter; limit?: number }
  ): Promise<DocumentSearchHit[]>;
}

export interface RetrieveDocumentsOptions {
  searcher: DocumentSearcher;
  filter?: DocumentSearchFilter;
  limit?: number;
  candidateLimit?: number;
  maxChars?: number;
  rerank?: boolean;
}

export async function retrieveDocuments(
  query: string,
  options: RetrieveDocumentsOptions
): Promise<RetrievedDocument[]> {
  const limit = Math.max(1, options.limit ?? 5);
  const candidateLimit = Math.max(
    limit,
    options.candidateLimit ?? 20
  );
  const hits = await options.searcher.search(query, {
    filter: options.filter,
    limit: candidateLimit,
  });
  if (hits.length === 0) return [];

  const ranked =
    options.rerank === false
      ? hits.map((hit) => ({ ...hit, rerankScore: hit.fusedScore }))
      : rerankDocumentHits(hits, { query });

  return assembleDocumentContext(ranked, {
    maxDocuments: limit,
    maxChars: options.maxChars ?? 6000,
  });
}
