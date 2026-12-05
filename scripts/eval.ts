import fs from "node:fs";
import path from "node:path";

if (fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf8");
  for (const line of env.split("\n")) {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
}

import { withEvalLock } from "../src/lib/eval/lock";
import { GOLDEN_SET } from "../src/lib/eval/golden-set";
import { createLiveEvalGenerator } from "../src/lib/eval/live";
import { renderMarkdownReport } from "../src/lib/eval/metrics";
import { runEvaluation } from "../src/lib/eval/runner";
import type { EvalRun } from "../src/lib/eval/types";

interface CliOptions {
  live: boolean;
  category?: string;
  route?: string;
  id?: string;
  concurrency: number;
  classifier: boolean;
  saveSamples: boolean;
  outDir: string;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    live: process.env.EVAL_LIVE === "1",
    concurrency: 1,
    classifier: false,
    saveSamples: false,
    outDir: path.join("docs", "portfolio", "evals"),
  };
  for (const arg of argv) {
    if (arg === "--live") options.live = true;
    else if (arg === "--classifier") options.classifier = true;
    else if (arg === "--save-samples") options.saveSamples = true;
    else if (arg.startsWith("--category=")) options.category = arg.split("=")[1];
    else if (arg.startsWith("--route=")) options.route = arg.split("=")[1];
    else if (arg.startsWith("--id=")) options.id = arg.split("=")[1];
    else if (arg.startsWith("--out=")) options.outDir = arg.split("=")[1];
    else if (arg.startsWith("--concurrency=")) {
      const parsed = Number(arg.split("=")[1]);
      if (Number.isInteger(parsed) && parsed > 0) options.concurrency = parsed;
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI evaluation runner

Usage:
  npm run eval                         Show the golden set inventory (no API calls)
  npm run eval -- --live               Run the live evaluation (real API calls)
  npm run eval -- --live --id=fin-bbca-overview
  npm run eval -- --live --category=valuation
  npm run eval -- --live --route=analysis --concurrency=1
  npm run eval -- --live --classifier  Use the LLM classifier for intent/claims
  npm run eval -- --live --save-samples  Save failed answer/context samples

Options:
  --live                 Run against the real pipeline and market data
  --id=<id>             Evaluate one golden question
  --category=<name>     Filter by category
  --route=<name>        Filter by expected route
  --concurrency=<n>     Parallel questions (default 1; keep low for rate limits)
  --classifier          Use the LLM classifier (costs an extra model call)
  --save-samples        Save failed answer/context samples for debugging
  --out=<dir>           Output directory (default docs/portfolio/evals)

Environment:
  OPENROUTER_API_KEY    Required for --live
  EVAL_LIVE=1           Same as --live

Live runs are intentionally guarded because they use paid model calls and
network data. CI should use the unit tests, not this script.`);
}

function inventory(questions: typeof GOLDEN_SET): void {
  const byCategory = new Map<string, number>();
  const byRoute = new Map<string, number>();
  for (const question of questions) {
    byCategory.set(
      question.category,
      (byCategory.get(question.category) ?? 0) + 1
    );
    byRoute.set(question.route, (byRoute.get(question.route) ?? 0) + 1);
  }
  console.log(`Golden set: ${questions.length} questions`);
  console.log("\nBy category:");
  for (const [category, count] of [...byCategory.entries()].sort()) {
    console.log(`  ${category.padEnd(22)} ${count}`);
  }
  console.log("\nBy route:");
  for (const [route, count] of [...byRoute.entries()].sort()) {
    console.log(`  ${route.padEnd(22)} ${count}`);
  }
}

function filterQuestions(options: CliOptions): typeof GOLDEN_SET {
  return GOLDEN_SET.filter((question) => {
    if (options.id && question.id !== options.id) return false;
    if (options.category && question.category !== options.category) return false;
    if (options.route && question.route !== options.route) return false;
    return true;
  });
}

function writeReport(
  run: EvalRun,
  outDir: string
): { json: string; md: string; samples?: string } {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const json = path.join(outDir, `baseline-${stamp}.json`);
  const md = path.join(outDir, `baseline-${stamp}.md`);
  const { samples, ...report } = run;
  const jsonText = JSON.stringify(report, null, 2);
  const markdown = renderMarkdownReport(run);
  fs.writeFileSync(json, jsonText);
  fs.writeFileSync(md, markdown);
  fs.writeFileSync(path.join(outDir, "latest.json"), jsonText);
  fs.writeFileSync(path.join(outDir, "latest.md"), markdown);

  let samplesPath: string | undefined;
  const failedSamples = (samples ?? []).filter(
    (record) => !record.score.passed
  );
  if (failedSamples.length > 0) {
    samplesPath = path.join(outDir, `samples-${stamp}.json`);
    const samplesText = JSON.stringify(failedSamples, null, 2);
    fs.writeFileSync(samplesPath, samplesText);
    fs.writeFileSync(path.join(outDir, "latest-samples.json"), samplesText);
  }

  return { json, md, samples: samplesPath };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }

  const questions = filterQuestions(options);
  if (questions.length === 0) {
    console.error("No golden questions matched the filters.");
    process.exitCode = 1;
    return;
  }

  if (!options.live) {
    inventory(questions);
    console.log(
      "\nDry run only. Add --live (and OPENROUTER_API_KEY) to run the pipeline."
    );
    return;
  }

  if (!process.env.OPENROUTER_API_KEY) {
    console.error(
      "OPENROUTER_API_KEY is not set. Live evaluation is blocked to avoid unexpected failures."
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `Running ${questions.length} live questions with concurrency ${options.concurrency}...`
  );
  console.log(
    "This uses paid model calls and live market data. Keep concurrency low."
  );

  const generator = createLiveEvalGenerator({
    useClassifier: options.classifier,
  });
  const run = await runEvaluation(questions, generator, {
    concurrency: options.concurrency,
    includeSamples: options.saveSamples,
  });
  const files = writeReport(run, options.outDir);

  console.log(
    `\nPassed ${run.summary.passed}/${run.summary.total} (${(
      run.summary.passRate * 100
    ).toFixed(1)}%).`
  );
  console.log(`Report: ${files.md}`);
  console.log(`Raw:    ${files.json}`);
  if (files.samples) {
    console.log(`Samples: ${files.samples}`);
  }
  if (run.summary.passed < run.summary.total) {
    process.exitCode = 1;
  }
}

withEvalLock("rag-cli", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Evaluation failed:", error);
    process.exit(1);
  });
