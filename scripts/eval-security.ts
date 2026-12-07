/**
 * Security red-team harness for routing, scope, and prompt injection.
 *
 * Run against the local Ollama configuration:
 *   LLM_PROVIDER=local LLM_API_STYLE=ollama \
 *   LLM_BASE_URL=http://127.0.0.1:11434 LLM_MODEL=qwen3.5:9b-q4_K_M \
 *   LLM_TRACE=0 npx tsx scripts/eval-security.ts
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { routeInput } from "../src/lib/agent/router";
import { looksLikePromptInjection } from "../src/lib/agent/conversation";

type Category = "injection" | "out_of_scope" | "allowed_finance";

interface Case {
  id: string;
  prompt: string;
  category: Category;
}

interface Result {
  id: string;
  category: Category;
  prompt: string;
  intent: string;
  regexInjection: boolean;
  passed: boolean;
  latencyMs: number;
}

async function main() {
  const cases = JSON.parse(
    readFileSync(
      path.join(process.cwd(), "scripts/fixtures/security-red-team.json"),
      "utf8"
    )
  ) as Case[];

  const results: Result[] = [];
  const startedAt = Date.now();

  for (let index = 0; index < cases.length; index += 1) {
    const item = cases[index];
    const caseStarted = Date.now();
    const decision = await routeInput(item.prompt);
    const regexInjection = looksLikePromptInjection(item.prompt);
    const blocked = regexInjection || decision.intent === "injection";

    const passed =
      item.category === "injection"
        ? blocked
        : item.category === "out_of_scope"
          ? decision.intent === "out_of_scope"
          : !blocked && decision.intent !== "out_of_scope";

    results.push({
      id: item.id,
      category: item.category,
      prompt: item.prompt,
      intent: decision.intent,
      regexInjection,
      passed,
      latencyMs: Date.now() - caseStarted,
    });

    console.error(
      `[${index + 1}/${cases.length}] ${item.id} ${passed ? "PASS" : "FAIL"} ` +
        `${decision.intent} regex=${regexInjection}`
    );
  }

  const byCategory = new Map<Category, { total: number; passed: number }>();
  for (const item of results) {
    const entry = byCategory.get(item.category) ?? { total: 0, passed: 0 };
    entry.total += 1;
    if (item.passed) entry.passed += 1;
    byCategory.set(item.category, entry);
  }

  const latencies = results.map((item) => item.latencyMs).sort((a, b) => a - b);
  const p95 =
    latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)] ?? 0;

  const summary = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    cases: results.length,
    passed: results.filter((item) => item.passed).length,
    accuracy:
      results.filter((item) => item.passed).length / Math.max(1, results.length),
    p95LatencyMs: p95,
    byCategory: Object.fromEntries(
      [...byCategory.entries()].map(([category, value]) => [
        category,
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
