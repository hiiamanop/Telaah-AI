import type { DocumentKind, RetrievedDocument } from "@/lib/rag/types";

export type DocumentCategory =
  | "risk"
  | "performance"
  | "strategy"
  | "corporate_action"
  | "segment"
  | "cash_flow"
  | "governance"
  | "equity"
  | "news"
  | "filing";

export interface DocumentExpectation {
  symbol?: string;
  kinds?: DocumentKind[];
  documentId?: string;
  titleContainsAny?: string[];
  sectionContainsAny?: string[];
  textContainsAny?: string[];
  page?: number;
  evidenceId?: string;
  mustContain?: string[];
  mustNotContain?: string[];
  shouldAbstain?: boolean;
}

export interface DocumentEvalQuestion {
  id: string;
  category: DocumentCategory;
  prompt: string;
  symbol?: string;
  expectation: DocumentExpectation;
  notes?: string;
}

export interface DocumentEvalSample {
  documents: RetrievedDocument[];
  answer?: string;
  citations?: string[];
  abstained?: boolean;
  latencyMs?: number;
}

export interface DocumentEvalThresholds {
  recallAtK: number;
  citationRecall: number;
  numericGrounding: number;
}

export interface RetrievedDocumentSummary {
  title: string;
  section: string;
  kind?: DocumentKind;
  score: number;
  matched: boolean;
}

export interface DocumentEvalMetadata {
  mode?: "fixture" | "live";
  gitSha?: string;
  indexVersion?: string;
  collection?: string;
  chunks?: number;
}

export interface DocumentQuestionScore {
  id: string;
  category: DocumentCategory;
  passed: boolean;
  recallAtK: number;
  mrr: number;
  ndcgAtK: number;
  evidenceCoverage: number;
  retrieved?: RetrievedDocumentSummary[];
  citationPrecision?: number;
  citationRecall?: number;
  numericGrounding?: number;
  keywordPass?: boolean;
  abstentionCorrect?: boolean;
  latencyMs?: number;
  failures: string[];
}

export interface DocumentEvalAverages {
  recallAtK: number;
  mrr: number;
  ndcgAtK: number;
  evidenceCoverage: number;
  citationPrecision?: number;
  citationRecall?: number;
  numericGrounding?: number;
}

export interface DocumentEvalSummary {
  total: number;
  passed: number;
  passRate: number;
  averages: DocumentEvalAverages;
  totalLatencyMs: number;
}

export interface DocumentCategorySummary {
  category: DocumentCategory;
  total: number;
  passed: number;
  passRate: number;
  averages: DocumentEvalAverages;
}

export interface DocumentEvalRun {
  generatedAt: string;
  metadata?: DocumentEvalMetadata;
  questions: number;
  k: number;
  scores: DocumentQuestionScore[];
  summary: DocumentEvalSummary;
  byCategory: DocumentCategorySummary[];
}

export const DEFAULT_DOCUMENT_THRESHOLDS: DocumentEvalThresholds = {
  recallAtK: 1,
  citationRecall: 0.8,
  numericGrounding: 0.9,
};
