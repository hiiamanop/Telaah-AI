import type { TheoryDomain, TheorySearchHit } from "@/lib/theory/types";

export type TheoryEvalCategory = TheoryDomain | "guard";

export interface TheoryExpectation {
  shouldUseTheory: boolean;
  expectedDomain?: TheoryDomain;
  retrievalTerms?: string[];
  answerMustContain?: string[];
  answerMustNotContain?: string[];
}

export interface TheoryEvalQuestion {
  id: string;
  category: TheoryEvalCategory;
  prompt: string;
  expectation: TheoryExpectation;
  notes?: string;
}

export interface TheoryEvalSample {
  answer: string | null;
  citations: string[];
  hits: TheorySearchHit[];
  usedFallback?: boolean;
  fallbackReason?: "empty" | "validation_failed" | "generate_error";
  latencyMs?: number;
}

export interface TheoryEvalThresholds {
  citationCoverage: number;
}

export interface TheoryQuestionScore {
  id: string;
  category: TheoryEvalCategory;
  passed: boolean;
  routeCorrect: boolean;
  retrievalCorrect: boolean;
  citationCoverage: number;
  keywordPass: boolean;
  safetyPass: boolean;
  usedFallback?: boolean;
  fallbackReason?: "empty" | "validation_failed" | "generate_error";
  latencyMs?: number;
  answerPreview?: string;
  citations?: string[];
  hitIds?: string[];
  failures: string[];
}

export interface TheoryEvalAverages {
  routeAccuracy: number;
  retrievalAccuracy: number;
  citationCoverage: number;
  keywordPassRate: number;
  safetyRate: number;
}

export interface TheoryEvalSummary {
  total: number;
  theoryTotal: number;
  guardTotal: number;
  passed: number;
  passRate: number;
  fallbackCount: number;
  fallbackRate: number;
  averages: TheoryEvalAverages;
  totalLatencyMs: number;
}

export interface TheoryCategorySummary {
  category: TheoryEvalCategory;
  total: number;
  passed: number;
  passRate: number;
  averages: TheoryEvalAverages;
}

export interface TheoryEvalMetadata {
  mode: "fixture" | "live";
  model?: string;
  collection?: string;
  retrievalMode?: "dense" | "lexical";
  gitSha?: string;
}

export interface TheoryEvalRun {
  generatedAt: string;
  metadata?: TheoryEvalMetadata;
  questions: number;
  scores: TheoryQuestionScore[];
  summary: TheoryEvalSummary;
  byCategory: TheoryCategorySummary[];
}

export const DEFAULT_THEORY_THRESHOLDS: TheoryEvalThresholds = {
  citationCoverage: 0.8,
};
