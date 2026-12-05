import fs from "node:fs";
import path from "node:path";
import type { IntentType } from "@/lib/agent/types";
import { DocumentIndex } from "./document-index";
import {
  retrieveDocuments,
  routeDocumentQuery,
  type DocumentRoute,
} from "./retrieval";
import type { RetrievedDocument } from "./types";

const SPARSE_INDEX_PATH = path.join(
  process.cwd(),
  "data",
  "rag_index",
  "bm25.json"
);

let index: DocumentIndex | null = null;

export function documentIndexVersionFromPath(indexPath: string): string {
  try {
    const stat = fs.statSync(indexPath);
    return `rag-${Math.round(stat.mtimeMs).toString(36)}-${stat.size.toString(36)}`;
  } catch {
    return "rag-empty";
  }
}

export function getDocumentIndexVersion(): string {
  const override = process.env.RAG_INDEX_VERSION?.trim();
  if (override) return override;
  return documentIndexVersionFromPath(SPARSE_INDEX_PATH);
}

export function getDocumentIndex(): DocumentIndex {
  if (index) return index;

  let sparseState: unknown;
  try {
    if (fs.existsSync(SPARSE_INDEX_PATH)) {
      sparseState = JSON.parse(fs.readFileSync(SPARSE_INDEX_PATH, "utf8"));
    }
  } catch {
    sparseState = undefined;
  }

  index = new DocumentIndex({ sparseState });
  return index;
}

export function resetDocumentIndexForTests(): void {
  index = null;
}

export interface DocumentIndexSummary {
  version: string;
  chunks: number;
  sparseReady: boolean;
}

export function getDocumentIndexSummary(): DocumentIndexSummary {
  const version = getDocumentIndexVersion();
  try {
    const current = getDocumentIndex();
    return {
      version,
      chunks: current.sparse.size,
      sparseReady: current.sparse.size > 0,
    };
  } catch {
    return { version, chunks: 0, sparseReady: false };
  }
}

export interface DocumentEvidenceResult {
  route: DocumentRoute;
  documents: RetrievedDocument[];
}

export async function retrieveDocumentEvidence(
  query: string,
  options: {
    symbol?: string;
    intent?: IntentType;
    limit?: number;
    maxChars?: number;
  } = {}
): Promise<DocumentEvidenceResult> {
  const route = routeDocumentQuery(query, {
    symbol: options.symbol,
    intent: options.intent,
  });
  if (!route.useDocuments) {
    return { route, documents: [] };
  }

  try {
    const documents = await retrieveDocuments(query, {
      searcher: getDocumentIndex(),
      filter: route.filter,
      limit: options.limit,
      maxChars: options.maxChars,
    });
    return { route, documents };
  } catch (error) {
    console.warn("Document retrieval failed:", error);
    return { route, documents: [] };
  }
}
