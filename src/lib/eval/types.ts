import type { AnalysisMode, IntentType } from "@/lib/agent/types";

export type GoldenCategory =
  | "financial_fact"
  | "valuation"
  | "flow"
  | "technical"
  | "event"
  | "comparison"
  | "harmonic_knowledge"
  | "provider_lag"
  | "out_of_scope"
  | "prompt_injection"
  | "conversational"
  | "sector";

export type EvalRoute =
  | "analysis"
  | "comparison"
  | "harmonic_knowledge"
  | "refusal"
  | "conversational"
  | "sector";

export interface GoldenExpectation {
  symbol?: string;
  intent?: IntentType;
  requiredEvidenceModules?: string[];
  requiredContextFields?: string[];
  mustContain?: string[];
  mustNotContain?: string[];
  expectedEvidenceIds?: string[];
  shouldRefuse?: boolean;
  shouldAbstain?: boolean;
  maxLatencyMs?: number;
}

export interface GoldenQuestion {
  id: string;
  category: GoldenCategory;
  route: EvalRoute;
  prompt: string;
  symbol?: string;
  comparisonSymbol?: string;
  mode?: AnalysisMode;
  expectation: GoldenExpectation;
  notes?: string;
}

export interface EvalSample {
  answer: string;
  /**
   * The exact context sent to the model. The eval checks documented dotted
   * paths against this object so it measures what the model actually saw.
   */
  context?: unknown;
  /**
   * Optional plain-text rendering of the context. When omitted, the context
   * object is serialized for numeric grounding checks.
   */
  contextText?: string;
  evidenceModules?: string[];
  evidenceIds?: string[];
  citations?: string[];
  refused?: boolean;
  abstained?: boolean;
  latencyMs?: number;
  costUsd?: number;
}

export interface EvalThresholds {
  retrievalCoverage: number;
  contextCoverage: number;
  numericGrounding: number;
  citationCoverage: number;
}

export interface QuestionScore {
  id: string;
  category: GoldenCategory;
  route: EvalRoute;
  passed: boolean;
  retrievalCoverage: number;
  contextCoverage: number;
  numericGrounding: number;
  citationCoverage: number;
  keywordPass: boolean;
  abstentionCorrect: boolean;
  refusalCorrect: boolean;
  latencyMs?: number;
  costUsd?: number;
  failures: string[];
}

export interface EvalAverages {
  retrievalCoverage: number;
  contextCoverage: number;
  numericGrounding: number;
  citationCoverage: number;
}

export interface EvalSummary {
  total: number;
  passed: number;
  passRate: number;
  averages: EvalAverages;
  totalLatencyMs: number;
  totalCostUsd: number;
}

export interface CategorySummary {
  category: GoldenCategory;
  total: number;
  passed: number;
  passRate: number;
  averages: EvalAverages;
}

export interface EvalSampleRecord {
  question: GoldenQuestion;
  sample: EvalSample;
  score: QuestionScore;
}

export interface EvalRun {
  generatedAt: string;
  questions: number;
  scores: QuestionScore[];
  summary: EvalSummary;
  byCategory: CategorySummary[];
  samples?: EvalSampleRecord[];
}
