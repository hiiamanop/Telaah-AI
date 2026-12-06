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
import { THEORY_GOLDEN_SET } from "../src/lib/eval/theory-golden-set";
import { renderTheoryMarkdownReport } from "../src/lib/eval/theory-metrics";
import {
  runTheoryEvaluation,
  type TheoryEvalGenerator,
} from "../src/lib/eval/theory-runner";
import type {
  TheoryEvalQuestion,
  TheoryEvalRun,
} from "../src/lib/eval/theory-types";
import { answerTheoryQuestion } from "../src/lib/theory/answer";

interface CliOptions {
  fixtures: boolean;
  live: boolean;
  id?: string;
  category?: string;
  outDir: string;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    fixtures: false,
    live: false,
    outDir: path.join("docs", "portfolio", "evals"),
  };
  for (const arg of argv) {
    if (arg === "--fixtures") options.fixtures = true;
    else if (arg === "--live") options.live = true;
    else if (arg.startsWith("--id=")) options.id = arg.split("=")[1];
    else if (arg.startsWith("--category=")) options.category = arg.split("=")[1];
    else if (arg.startsWith("--out=")) options.outDir = arg.split("=")[1];
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI theory evaluation

Usage:
  npm run eval:theory                       Inventory only
  npm run eval:theory -- --fixtures         Deterministic lexical + fallback
  npm run eval:theory -- --live             Live theory index + local model
  npm run eval:theory -- --live --id=theory-rsi
  npm run eval:theory -- --live --category=technical

Options:
  --fixtures            No services; lexical retrieval + deterministic fallback
  --live                Qdrant theory index + configured generator
  --id=<id>             Evaluate one question
  --category=<name>     fundamental | technical | risk | market | guard
  --out=<dir>           Output directory (default docs/portfolio/evals)`);
}

function inventory(questions: TheoryEvalQuestion[]): void {
  const byCategory = new Map<string, number>();
  for (const question of questions) {
    byCategory.set(
      question.category,
      (byCategory.get(question.category) ?? 0) + 1
    );
  }
  console.log(`Theory golden set: ${questions.length} questions`);
  console.log("\nBy category:");
  for (const [category, count] of [...byCategory.entries()].sort()) {
    console.log(`  ${category.padEnd(22)} ${count}`);
  }
}

function filterQuestions(options: CliOptions): TheoryEvalQuestion[] {
  return THEORY_GOLDEN_SET.filter((question) => {
    if (options.id && question.id !== options.id) return false;
    if (options.category && question.category !== options.category) return false;
    return true;
  });
}

function createFixtureGenerator(): TheoryEvalGenerator {
  return async (question) => {
    const started = Date.now();
    const result = await answerTheoryQuestion(question.prompt, {
      limit: 3,
      embed: async () => [],
      generate: async () => {
        throw new Error("fixture deterministic fallback");
      },
    });
    return {
      answer: result?.answer ?? null,
      citations: result?.citations ?? [],
      hits: result?.hits ?? [],
      usedFallback: result?.usedFallback,
      latencyMs: Date.now() - started,
    };
  };
}

function createLiveGenerator(): TheoryEvalGenerator {
  return async (question) => {
    const started = Date.now();
    const result = await answerTheoryQuestion(question.prompt, { limit: 3 });
    return {
      answer: result?.answer ?? null,
      citations: result?.citations ?? [],
      hits: result?.hits ?? [],
      usedFallback: result?.usedFallback,
      latencyMs: Date.now() - started,
    };
  };
}

function writeReport(
  run: TheoryEvalRun,
  outDir: string,
  prefix: string
): { json: string; md: string } {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const json = path.join(outDir, `${prefix}-${stamp}.json`);
  const md = path.join(outDir, `${prefix}-${stamp}.md`);
  const jsonText = JSON.stringify(run, null, 2);
  const markdown = renderTheoryMarkdownReport(run);
  fs.writeFileSync(json, jsonText);
  fs.writeFileSync(md, markdown);
  fs.writeFileSync(path.join(outDir, `latest-${prefix}.json`), jsonText);
  fs.writeFileSync(path.join(outDir, `latest-${prefix}.md`), markdown);
  return { json, md };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }
  if (options.fixtures && options.live) {
    console.error("Choose either --fixtures or --live, not both.");
    process.exitCode = 1;
    return;
  }

  const questions = filterQuestions(options);
  if (questions.length === 0) {
    console.error("No theory questions matched the filters.");
    process.exitCode = 1;
    return;
  }

  if (!options.fixtures && !options.live) {
    inventory(questions);
    console.log(
      "\nDry run only. Add --fixtures or --live to run the evaluation."
    );
    return;
  }

  const run = await runTheoryEvaluation(
    questions,
    options.fixtures ? createFixtureGenerator() : createLiveGenerator()
  );
  const files = writeReport(
    run,
    options.outDir,
    options.fixtures ? "theory-fixture" : "theory-live"
  );

  console.log(
    `\nPassed ${run.summary.passed}/${run.summary.total} (${(
      run.summary.passRate * 100
    ).toFixed(1)}%).`
  );
  console.log(
    `Route ${(run.summary.averages.routeAccuracy * 100).toFixed(1)}%, ` +
      `retrieval ${(run.summary.averages.retrievalAccuracy * 100).toFixed(1)}%, ` +
      `citation ${(run.summary.averages.citationCoverage * 100).toFixed(1)}%, ` +
      `safety ${(run.summary.averages.safetyRate * 100).toFixed(1)}%.`
  );
  console.log(`Report: ${files.md}`);
  console.log(`Raw:    ${files.json}`);
  if (run.summary.passed < run.summary.total) {
    process.exitCode = 1;
  }
}

withEvalLock("theory-eval", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Theory evaluation failed:", error);
    process.exit(1);
  });
