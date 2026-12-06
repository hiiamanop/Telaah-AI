import type {
  ContextCategorySummary,
  ContextEvalRun,
  ContextEvalScenario,
  ContextEvalSummary,
  ContextScenarioScore,
} from "./context-types";

function summarize(scores: ContextScenarioScore[]): ContextEvalSummary {
  const passed = scores.filter((score) => score.passed).length;
  return {
    total: scores.length,
    passed,
    passRate: scores.length === 0 ? 0 : passed / scores.length,
    totalLatencyMs: scores.reduce(
      (total, score) => total + (score.latencyMs ?? 0),
      0
    ),
  };
}

function byCategory(
  scores: ContextScenarioScore[]
): ContextCategorySummary[] {
  const groups = new Map<
    ContextScenarioScore["category"],
    ContextScenarioScore[]
  >();
  for (const score of scores) {
    const group = groups.get(score.category) ?? [];
    group.push(score);
    groups.set(score.category, group);
  }
  return [...groups.entries()]
    .map(([category, group]) => ({
      category,
      total: group.length,
      passed: group.filter((score) => score.passed).length,
      passRate:
        group.length === 0
          ? 0
          : group.filter((score) => score.passed).length / group.length,
    }))
    .sort((left, right) => left.category.localeCompare(right.category));
}

export interface RunContextEvaluationOptions {
  mode: "offline" | "live";
  baseUrl?: string;
  gitSha?: string;
}

export async function runContextEvaluation(
  scenarios: ContextEvalScenario[],
  options: RunContextEvaluationOptions
): Promise<ContextEvalRun> {
  const scores: ContextScenarioScore[] = [];
  for (const scenario of scenarios) {
    const started = Date.now();
    try {
      const result = await scenario.run();
      scores.push({
        id: scenario.id,
        category: scenario.category,
        description: scenario.description,
        ...result,
        latencyMs: Date.now() - started,
      });
    } catch (error) {
      scores.push({
        id: scenario.id,
        category: scenario.category,
        description: scenario.description,
        passed: false,
        evidence: [],
        failures: [
          `scenario error: ${
            error instanceof Error ? error.message : String(error)
          }`,
        ],
        latencyMs: Date.now() - started,
      });
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    mode: options.mode,
    baseUrl: options.baseUrl,
    gitSha: options.gitSha,
    scenarios: scores,
    summary: summarize(scores),
    byCategory: byCategory(scores),
  };
}

export function renderContextMarkdownReport(run: ContextEvalRun): string {
  const lines: string[] = [];
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
  lines.push("# Context Isolation Evaluation", "");
  lines.push(`Generated: ${run.generatedAt}`, "");
  lines.push(`Mode: ${run.mode}`, "");
  if (run.baseUrl) lines.push(`Base URL: ${run.baseUrl}`, "");
  if (run.gitSha) lines.push(`Git: ${run.gitSha}`, "");
  lines.push("## Summary", "");
  lines.push("| Metric | Value |", "|---|---|");
  lines.push(`| Scenarios | ${run.summary.total} |`);
  lines.push(`| Passed | ${run.summary.passed} |`);
  lines.push(`| Pass rate | ${percent(run.summary.passRate)} |`);
  lines.push(`| Total latency | ${run.summary.totalLatencyMs} ms |`);
  lines.push("", "## By category", "");
  lines.push("| Category | Total | Passed | Pass rate |", "|---|---|---|---|");
  for (const group of run.byCategory) {
    lines.push(
      `| ${group.category} | ${group.total} | ${group.passed} | ${percent(
        group.passRate
      )} |`
    );
  }
  const failures = run.scenarios.filter((score) => !score.passed);
  if (failures.length > 0) {
    lines.push("", "## Failures", "");
    for (const failure of failures) {
      lines.push(`### ${failure.id} (${failure.category})`, "");
      for (const reason of failure.failures) lines.push(`- ${reason}`);
      if (failure.evidence.length > 0) {
        lines.push(`- Evidence: ${failure.evidence.join("; ")}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}
