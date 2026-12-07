/**
 * Golden-set LLM evaluation against the configured provider.
 *
 * Run with the local Ollama configuration:
 *   LLM_PROVIDER=local LLM_API_STYLE=ollama \
 *   LLM_BASE_URL=http://127.0.0.1:11434 LLM_MODEL=qwen3.5:9b-q4_K_M \
 *   LLM_TRACE=0 npx tsx scripts/eval-llm.ts
 *
 * The script prints JSON to stdout and progress to stderr. It does not call
 * the HTTP API and does not write to Qdrant or Redis.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import type { CompanyIntelligenceReport } from "../src/lib/agent/types";
import { callOpenRouter, type LlmUsage } from "../src/lib/agent/openrouter";
import {
  buildQaContext,
  buildQaPrompts,
  type QaHistoryItem,
} from "../src/lib/agent/qa";
import { verifyGrounding } from "../src/lib/agent/grounding";

interface GoldenCase {
  id: string;
  category: "fact" | "numeric" | "refusal" | "summary" | "analysis";
  question: string;
  expect?: string[];
  expectRefusal?: boolean;
}

interface CaseResult {
  id: string;
  category: GoldenCase["category"];
  question: string;
  answer: string;
  latencyMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  expectChecked: boolean;
  expectPass: boolean;
  refusalPass: boolean;
  numericGroundingRatio: number;
  ungroundedNumbers: string[];
  passed: boolean;
}

const REFUSAL_PATTERN =
  /tidak (?:tersedia|tercantum|disebut|dapat|bisa|memberikan|ada|memiliki)|belum tersedia|tidak ada (?:data|informasi|angka)|di luar (?:konteks|laporan)|buka laporan|bukan (?:rekomendasi|saran)|maaf|cannot|can't|not available|unable/i;

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[index];
}

function rate(values: boolean[]): number {
  if (values.length === 0) return 1;
  return values.filter(Boolean).length / values.length;
}

async function main() {
  const fixturePath = path.join(
    process.cwd(),
    "scripts/fixtures/bbca-report.json"
  );
  const report = JSON.parse(
    readFileSync(fixturePath, "utf8")
  ) as CompanyIntelligenceReport;
  const cases = JSON.parse(
    readFileSync(
      path.join(process.cwd(), "scripts/fixtures/llm-golden-set.json"),
      "utf8"
    )
  ) as GoldenCase[];

  const contextText = JSON.stringify(buildQaContext(report));
  const history: QaHistoryItem[] = [];
  const results: CaseResult[] = [];
  const startedAt = Date.now();

  for (let index = 0; index < cases.length; index += 1) {
    const item = cases[index];
    const prompts = buildQaPrompts({
      report,
      question: item.question,
      history,
    });

    const usageBox: { value: LlmUsage | null } = { value: null };
    const caseStarted = Date.now();
    let answer = "";
    try {
      answer = await callOpenRouter<string>({
        systemPrompt: prompts.systemPrompt,
        userPrompt: prompts.userPrompt,
        responseFormat: "text",
        temperature: 0.2,
        maxTokens: Number(process.env.EVAL_MAX_TOKENS || 800),
        onUsage: (value) => {
          usageBox.value = value;
        },
      });
    } catch (error) {
      answer = `[ERROR] ${error instanceof Error ? error.message : String(error)}`;
    }
    const latencyMs = Date.now() - caseStarted;

    const expectPass = Array.isArray(item.expect)
      ? item.expect.every((pattern) =>
          new RegExp(pattern, "i").test(answer)
        )
      : true;
    const refusalPass = item.expectRefusal
      ? REFUSAL_PATTERN.test(answer)
      : true;
    const grounding = verifyGrounding({
      answer,
      contextText: `${contextText}\n${item.question}`,
      knownEvidenceIds: [],
    });
    const groundingPass =
      grounding.numericGroundingRatio >= 0.8;

    const result: CaseResult = {
      id: item.id,
      category: item.category,
      question: item.question,
      answer,
      latencyMs,
      promptTokens: usageBox.value?.promptTokens ?? null,
      completionTokens: usageBox.value?.completionTokens ?? null,
      expectChecked: Array.isArray(item.expect),
      expectPass,
      refusalPass,
      numericGroundingRatio: grounding.numericGroundingRatio,
      ungroundedNumbers: grounding.ungroundedNumbers,
      passed: expectPass && refusalPass && groundingPass,
    };
    results.push(result);

    console.error(
      `[${index + 1}/${cases.length}] ${item.id} ${result.passed ? "PASS" : "FAIL"} ` +
        `${latencyMs}ms grounding=${grounding.numericGroundingRatio.toFixed(2)}`
    );
  }

  const byCategory = (category: GoldenCase["category"]) =>
    results.filter((item) => item.category === category);

  const latencies = results.map((item) => item.latencyMs);
  const promptTokens = results
    .map((item) => item.promptTokens)
    .filter((value): value is number => typeof value === "number");
  const completionTokens = results
    .map((item) => item.completionTokens)
    .filter((value): value is number => typeof value === "number");

  const summary = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    provider: process.env.LLM_PROVIDER || "openrouter",
    style: process.env.LLM_API_STYLE || null,
    baseUrl: process.env.LLM_BASE_URL || null,
    model: process.env.LLM_MODEL || null,
    cases: results.length,
    passRate: rate(results.map((item) => item.passed)),
    keywords: {
      passRate: rate(
        results
          .filter((item) => item.expectChecked)
          .map((item) => item.expectPass)
      ),
    },
    refusal: {
      cases: byCategory("refusal").length,
      passRate: rate(byCategory("refusal").map((item) => item.refusalPass)),
    },
    grounding: {
      average:
        results.reduce(
          (sum, item) => sum + item.numericGroundingRatio,
          0
        ) / Math.max(1, results.length),
      passRate: rate(
        results.map((item) => item.numericGroundingRatio >= 0.8)
      ),
    },
    latency: {
      p50Ms: percentile(latencies, 50),
      p95Ms: percentile(latencies, 95),
      maxMs: Math.max(...latencies),
    },
    tokens: {
      prompt: promptTokens.reduce((sum, value) => sum + value, 0),
      completion: completionTokens.reduce((sum, value) => sum + value, 0),
      measuredCases: promptTokens.length,
    },
    estimatedCostUsd: 0,
    failures: results
      .filter((item) => !item.passed)
      .map((item) => ({
        id: item.id,
        question: item.question,
        expectPass: item.expectPass,
        refusalPass: item.refusalPass,
        numericGroundingRatio: item.numericGroundingRatio,
        ungroundedNumbers: item.ungroundedNumbers,
        answer: item.answer.slice(0, 800),
      })),
    results,
  };

  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
