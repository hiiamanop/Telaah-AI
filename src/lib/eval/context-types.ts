export type ContextEvalCategory =
  | "owner"
  | "session"
  | "cache"
  | "concurrency"
  | "display"
  | "lifecycle";

export interface ContextScenarioResult {
  passed: boolean;
  evidence: string[];
  failures: string[];
  latencyMs?: number;
}

export interface ContextEvalScenario {
  id: string;
  category: ContextEvalCategory;
  description: string;
  run: () => Promise<ContextScenarioResult>;
}

export interface ContextScenarioScore extends ContextScenarioResult {
  id: string;
  category: ContextEvalCategory;
  description: string;
}

export interface ContextEvalSummary {
  total: number;
  passed: number;
  passRate: number;
  totalLatencyMs: number;
}

export interface ContextCategorySummary {
  category: ContextEvalCategory;
  total: number;
  passed: number;
  passRate: number;
}

export interface ContextEvalRun {
  generatedAt: string;
  mode: "offline" | "live";
  baseUrl?: string;
  gitSha?: string;
  scenarios: ContextScenarioScore[];
  summary: ContextEvalSummary;
  byCategory: ContextCategorySummary[];
}
