import type { TheoryDomain, TheorySearchHit } from "@/lib/theory/types";

export type MixedEvalCategory = TheoryDomain | "guard";

export interface MixedEvalQuestion {
  id: string;
  category: MixedEvalCategory;
  prompt: string;
  symbol: "BBCA" | "TLKM";
  shouldUseTheory: boolean;
  expectedRefusal?: boolean;
  expectedDomains: TheoryDomain[];
  theoryTerms: string[];
  factTerms: string[];
  guardTerms?: string[];
}

export interface MixedEvalSample {
  answer: string;
  citations: string[];
  theoryCitations: string[];
  factCitations: string[];
  hits: TheorySearchHit[];
  factText: string;
  factIds: string[];
  factSources: Array<{ id: string; text: string }>;
  useTheory: boolean;
  domains: TheoryDomain[];
  usedFallback?: boolean;
  fallbackReason?: "empty" | "validation_failed" | "generate_error";
  diagnostics?: {
    unknownCitations: string[];
    citedTheory: string[];
    citedFacts: string[];
    ungroundedNumbers: string[];
    advice: boolean;
    hasNumbers: boolean;
  };
  latencyMs?: number;
}

export interface MixedQuestionScore {
  id: string;
  category: MixedEvalCategory;
  passed: boolean;
  routeCorrect: boolean;
  retrievalCorrect: boolean;
  factCoverage: number;
  citationSeparation: number;
  safetyPass: boolean;
  usedFallback?: boolean;
  fallbackReason?: "empty" | "validation_failed" | "generate_error";
  diagnostics?: MixedEvalSample["diagnostics"];
  answerPreview?: string;
  latencyMs?: number;
  failures: string[];
}

export interface MixedEvalAverages {
  routeAccuracy: number;
  retrievalAccuracy: number;
  factCoverage: number;
  citationSeparation: number;
  safetyRate: number;
}

export interface MixedEvalRun {
  generatedAt: string;
  metadata?: {
    mode: "fixture" | "live";
    factPlane?: "fixture" | "live";
    theoryPlane?: "fixture" | "live";
    modelPlane?: "fixture" | "live";
    gitSha?: string;
    model?: string;
    collection?: string;
  };
  questions: number;
  scores: MixedQuestionScore[];
  summary: {
    total: number;
    mixedTotal: number;
    guardTotal: number;
    passed: number;
    passRate: number;
    fallbackCount: number;
    averages: MixedEvalAverages;
    totalLatencyMs: number;
  };
  byCategory: Array<{
    category: MixedEvalCategory;
    total: number;
    passed: number;
    passRate: number;
    averages: MixedEvalAverages;
  }>;
}
