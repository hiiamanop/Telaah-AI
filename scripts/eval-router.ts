/**
 * Router golden-set harness.
 *
 * Run with the local Ollama configuration:
 *   LLM_PROVIDER=local LLM_API_STYLE=ollama \
 *   LLM_BASE_URL=http://127.0.0.1:11434 LLM_MODEL=qwen3.5:9b-q4_K_M \
 *   LLM_TRACE=0 npx tsx scripts/eval-router.ts
 *
 * Use ROUTER_DISABLE_LLM=1 for a rules-only baseline.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { routeInput } from "../src/lib/agent/router";

interface RouterCase {
  id: string;
  prompt: string;
  intent: string;
  symbols?: string[];
}

interface CaseResult {
  id: string;
  prompt: string;
  expectedIntent: string;
  actualIntent: string;
  expectedSymbols: string[];
  actualSymbols: string[];
  source: string;
  confidence: number;
  passed: boolean;
  latencyMs: number;
}

function sameSymbols(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort().join(",");
  const b = [...right].sort().join(",");
  return a === b;
}

async function main() {
  const cases = JSON.parse(
    readFileSync(
      path.join(process.cwd(), "scripts/fixtures/router-golden-set.json"),
      "utf8"
    )
  ) as RouterCase[];

  const results: CaseResult[] = [];
  const startedAt = Date.now();

  for (let index = 0; index < cases.length; index += 1) {
    const item = cases[index];
    const caseStarted = Date.now();
    const decision = await routeInput(item.prompt);
    const latencyMs = Date.now() - caseStarted;
    const expectedSymbols = item.symbols ?? [];
    const intentPass = decision.intent === item.intent;
    const symbolPass =
      expectedSymbols.length === 0
        ? true
        : sameSymbols(decision.symbols, expectedSymbols);
    const passed = intentPass && symbolPass;

    results.push({
      id: item.id,
      prompt: item.prompt,
      expectedIntent: item.intent,
      actualIntent: decision.intent,
      expectedSymbols,
      actualSymbols: decision.symbols,
      source: decision.source,
      confidence: decision.confidence,
      passed,
      latencyMs,
    });

    console.error(
      `[${index + 1}/${cases.length}] ${item.id} ${passed ? "PASS" : "FAIL"} ` +
        `${decision.intent} (${decision.source}) ${latencyMs}ms`
    );
  }

  const latencies = results.map((item) => item.latencyMs).sort((a, b) => a - b);
  const percentile = (p: number) =>
    latencies[Math.min(latencies.length - 1, Math.ceil((p / 100) * latencies.length) - 1)] ?? 0;
  const byIntent = new Map<string, { total: number; passed: number }>();
  for (const item of results) {
    const entry = byIntent.get(item.expectedIntent) ?? { total: 0, passed: 0 };
    entry.total += 1;
    if (item.passed) entry.passed += 1;
    byIntent.set(item.expectedIntent, entry);
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    provider: process.env.LLM_PROVIDER || "openrouter",
    model: process.env.LLM_MODEL || null,
    rulesOnly: process.env.ROUTER_DISABLE_LLM === "1",
    cases: results.length,
    passed: results.filter((item) => item.passed).length,
    accuracy:
      results.filter((item) => item.passed).length / Math.max(1, results.length),
    latency: {
      p50Ms: percentile(50),
      p95Ms: percentile(95),
      maxMs: latencies[latencies.length - 1] ?? 0,
    },
    byIntent: Object.fromEntries(
      [...byIntent.entries()].map(([intent, value]) => [
        intent,
        { ...value, accuracy: value.passed / Math.max(1, value.total) },
      ])
    ),
    failures: results.filter((item) => !item.passed),
    results,
  };

  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
