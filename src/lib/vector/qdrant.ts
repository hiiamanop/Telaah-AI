import crypto from "crypto";
import {
  CompanyIntelligenceReport,
  AnalysisMode,
  REPORT_DATA_SOURCE,
  REPORT_DATA_VERSION,
} from "@/lib/agent/types";
import { getEmbedding } from "./embeddings";
import { reportCacheScope } from "./cache-scope";

const QDRANT_BASE_URL = process.env.QDRANT_URL || "http://localhost:6333";
const COLLECTION_NAME = "telaah_intelligence_cache";
function vectorSize(): number {
  const configured = Number(process.env.EMBEDDING_DIMENSIONS || 0);
  return Number.isFinite(configured) && configured > 0 ? configured : 1536;
}

function embeddingVersion(): string | undefined {
  return process.env.EMBEDDING_VERSION?.trim() || undefined;
}
const CACHE_TTL_DAYS = 7;

export const CACHE_DATA_SOURCE = REPORT_DATA_SOURCE;
export const CACHE_DATA_VERSION = REPORT_DATA_VERSION;

export interface VectorCachePayload {
  symbol: string;
  prompt: string;
  mode: AnalysisMode;
  capturedDate: string; // YYYY-MM-DD
  capturedTimestamp: number;
  dataSource: string;
  dataVersion: number;
  ragVersion?: string | null;
  sessionId?: string | null;
  embeddingVersion?: string | null;
  report: CompanyIntelligenceReport;
}

export interface SemanticMatchResult {
  isMatch: boolean;
  score: number;
  isFresh: boolean;
  payload?: VectorCachePayload;
}

/**
 * Returns current date in Western Indonesia Time (WIB, UTC+7) as YYYY-MM-DD
 */
export function getTodayWIB(): string {
  const now = new Date();
  // Format to Asia/Jakarta timezone
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now); // Output format: YYYY-MM-DD
}

/**
 * Whether a cached report is still usable. Terminal answers live for at most
 * seven days so a new weekly report can replace an older analysis.
 */
export function isVectorCacheFresh(
  capturedDate: string,
  today: string = getTodayWIB()
): boolean {
  const captured = Date.parse(`${capturedDate}T00:00:00+07:00`);
  const current = Date.parse(`${today}T00:00:00+07:00`);
  if (!Number.isFinite(captured) || !Number.isFinite(current)) return false;
  const ageDays = Math.round((current - captured) / 86_400_000);
  return ageDays >= 0 && ageDays <= CACHE_TTL_DAYS;
}

let isCollectionReady = false;

/**
 * Ensure Qdrant collection exists with Cosine distance
 */
export async function ensureCollectionExists(): Promise<boolean> {
  if (isCollectionReady) return true;

  try {
    const checkRes = await fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}`);
    if (checkRes.ok) {
      isCollectionReady = true;
      return true;
    }

    // Create collection
    const createRes = await fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vectors: {
          size: vectorSize(),
          distance: "Cosine",
        },
      }),
    });

    if (createRes.ok) {
      // Create payload index for symbol and mode to allow fast filtered search
      await Promise.all([
        fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/index`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field_name: "symbol", field_schema: "keyword" }),
        }),
        fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/index`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field_name: "mode", field_schema: "keyword" }),
        }),
        fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/index`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field_name: "dataSource", field_schema: "keyword" }),
        }),
        fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/index`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field_name: "dataVersion", field_schema: "integer" }),
        }),
        fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/index`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field_name: "ragVersion", field_schema: "keyword" }),
        }),
        fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/index`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field_name: "sessionId", field_schema: "keyword" }),
        }),
        fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/index`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ field_name: "embeddingVersion", field_schema: "keyword" }),
        }),
      ]).catch(() => {});

      isCollectionReady = true;
      return true;
    }
    return false;
  } catch (err: any) {
    console.warn("Qdrant not reachable:", err.message);
    return false;
  }
}

/**
 * Perform semantic search on Qdrant
 * Threshold: similarity >= 0.88
 * Freshness: capturedDate must be within the last 7 days (WIB)
 */
export async function searchSemanticReportCache(
  prompt: string,
  symbol?: string,
  minSimilarity: number = 0.88,
  requiredMode?: AnalysisMode,
  ragVersion?: string,
  sessionId?: string
): Promise<SemanticMatchResult> {
  try {
    const collectionOk = await ensureCollectionExists();
    if (!collectionOk) {
      return { isMatch: false, score: 0, isFresh: false };
    }

    const vector = await getEmbedding(prompt, { kind: "query" });
    if (!vector) {
      return { isMatch: false, score: 0, isFresh: false };
    }

    const filterClause: any = {};
    const mustConditions: any[] = [
      { key: "dataSource", match: { value: CACHE_DATA_SOURCE } },
      { key: "dataVersion", match: { value: CACHE_DATA_VERSION } },
    ];

    if (symbol) {
      mustConditions.push({
        key: "symbol",
        match: { value: symbol.toUpperCase().replace(".JK", "") },
      });
    }

    if (ragVersion) {
      mustConditions.push({
        key: "ragVersion",
        match: { value: ragVersion },
      });
    }
    // Always scope the search. Global callers must not read session points,
    // and session callers must not read global or other-session points.
    mustConditions.push({
      key: "sessionId",
      match: { value: reportCacheScope(sessionId) },
    });

    const currentEmbeddingVersion = embeddingVersion();
    if (currentEmbeddingVersion) {
      mustConditions.push({
        key: "embeddingVersion",
        match: { value: currentEmbeddingVersion },
      });
    }

    // If caller specifically asks for "full" mode, do not serve a "quick" cache
    if (requiredMode === "full") {
      mustConditions.push({
        key: "mode",
        match: { value: "full" },
      });
    }

    if (mustConditions.length > 0) {
      filterClause.must = mustConditions;
    }
    filterClause.must_not = [
      { key: "report.synthesisFailed", match: { value: true } },
    ];

    const searchBody: any = {
      vector,
      limit: 1,
      with_payload: true,
      score_threshold: minSimilarity,
    };

    if (mustConditions.length > 0) {
      searchBody.filter = filterClause;
    }

    const searchRes = await fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/points/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(searchBody),
    });

    if (!searchRes.ok) {
      return { isMatch: false, score: 0, isFresh: false };
    }

    const data = await searchRes.json();
    const hit = data.result?.[0];

    if (!hit) {
      return { isMatch: false, score: 0, isFresh: false };
    }

    const payload = hit.payload as VectorCachePayload;
    const isFresh = isVectorCacheFresh(payload.capturedDate);

    return {
      isMatch: true,
      score: hit.score,
      isFresh,
      payload,
    };
  } catch (err: any) {
    console.warn("searchSemanticReportCache error:", err.message);
    return { isMatch: false, score: 0, isFresh: false };
  }
}

/**
 * Upsert analyzed report into Qdrant vector database
 */
export async function upsertReportToVectorCache(
  prompt: string,
  symbol: string,
  report: CompanyIntelligenceReport,
  mode: AnalysisMode,
  ragVersion?: string,
  sessionId?: string
): Promise<boolean> {
  if (report.synthesisFailed) {
    return false;
  }
  try {
    const collectionOk = await ensureCollectionExists();
    if (!collectionOk) return false;

    const vector = await getEmbedding(prompt, { kind: "query" });
    if (!vector) return false;

    const cleanSymbol = symbol.toUpperCase().replace(".JK", "");
    const today = getTodayWIB();

    // Deterministic UUID based on symbol + cache scope + prompt hash.
    const scope = reportCacheScope(sessionId);
    const hash = crypto.createHash("md5").update(`${cleanSymbol}_${scope}_${prompt.toLowerCase().trim()}`).digest("hex");
    const pointId = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;

    const payload: VectorCachePayload = {
      symbol: cleanSymbol,
      prompt,
      mode,
      capturedDate: today,
      capturedTimestamp: Date.now(),
      dataSource: CACHE_DATA_SOURCE,
      dataVersion: CACHE_DATA_VERSION,
      ragVersion: ragVersion ?? null,
      sessionId: scope,
      embeddingVersion: embeddingVersion() ?? null,
      report,
    };

    const upsertRes = await fetch(`${QDRANT_BASE_URL}/collections/${COLLECTION_NAME}/points`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        points: [
          {
            id: pointId,
            vector,
            payload,
          },
        ],
      }),
    });

    return upsertRes.ok;
  } catch (err: any) {
    console.warn("upsertReportToVectorCache error:", err.message);
    return false;
  }
}
