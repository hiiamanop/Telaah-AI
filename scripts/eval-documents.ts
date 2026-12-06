import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

if (fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf8");
  for (const line of env.split("\n")) {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
}

import { withEvalLock } from "../src/lib/eval/lock";
import { createFixtureDocumentGenerator } from "../src/lib/eval/document-fixtures";
import { DOCUMENT_GOLDEN_SET } from "../src/lib/eval/document-golden-set";
import { renderDocumentMarkdownReport } from "../src/lib/eval/document-metrics";
import {
  runDocumentEvaluation,
  type DocumentEvalGenerator,
} from "../src/lib/eval/document-runner";
import type {
  DocumentEvalQuestion,
  DocumentEvalRun,
} from "../src/lib/eval/document-types";
import { DOCUMENT_COLLECTION } from "../src/lib/rag/dense";
import {
  getDocumentIndexSummary,
  retrieveDocumentEvidence,
} from "../src/lib/rag/service";

interface CliOptions {
  fixtures: boolean;
  live: boolean;
  id?: string;
  category?: string;
  k: number;
  outDir: string;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    fixtures: false,
    live: false,
    k: 5,
    outDir: path.join("docs", "portfolio", "evals"),
  };
  for (const arg of argv) {
    if (arg === "--fixtures") options.fixtures = true;
    else if (arg === "--live") options.live = true;
    else if (arg.startsWith("--id=")) options.id = arg.split("=")[1];
    else if (arg.startsWith("--category=")) options.category = arg.split("=")[1];
    else if (arg.startsWith("--out=")) options.outDir = arg.split("=")[1];
    else if (arg.startsWith("--k=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isInteger(value) && value > 0) options.k = value;
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI document evaluation

Usage:
  npm run eval:docs                          Inventory only (no retrieval)
  npm run eval:docs -- --fixtures            Run against the built-in fixture corpus
  npm run eval:docs -- --live                Run against the local document index
  npm run eval:docs -- --live --id=doc-risk-bbca
  npm run eval:docs -- --live --k=3

Options:
  --fixtures            Use the deterministic fixture index (no services needed)
  --live                Use the local hybrid index (run npm run rag:index first)
  --id=<id>             Evaluate one question
  --category=<name>     Filter by category
  --k=<n>               Top-k retrieval (default 5)
  --out=<dir>           Output directory (default docs/portfolio/evals)

Live mode reads data/rag_index/bm25.json and the Qdrant document collection.
It does not call the scraper.`);
}

function inventory(questions: DocumentEvalQuestion[]): void {
  const byCategory = new Map<string, number>();
  for (const question of questions) {
    byCategory.set(
      question.category,
      (byCategory.get(question.category) ?? 0) + 1
    );
  }
  console.log(`Document golden set: ${questions.length} questions`);
  console.log("\nBy category:");
  for (const [category, count] of [...byCategory.entries()].sort()) {
    console.log(`  ${category.padEnd(22)} ${count}`);
  }
}

function filterQuestions(options: CliOptions): DocumentEvalQuestion[] {
  return DOCUMENT_GOLDEN_SET.filter((question) => {
    if (options.id && question.id !== options.id) return false;
    if (options.category && question.category !== options.category) return false;
    return true;
  });
}

function gitSha(): string {
  try {
    return execSync("git rev-parse --short HEAD", {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

function createLiveGenerator(k: number): DocumentEvalGenerator {
  return async (question) => {
    const started = Date.now();
    const result = await retrieveDocumentEvidence(question.prompt, {
      symbol: question.symbol,
      limit: k,
    });
    return {
      documents: result.documents,
      latencyMs: Date.now() - started,
    };
  };
}

function writeReport(
  run: DocumentEvalRun,
  outDir: string,
  prefix: string
): { json: string; md: string } {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const json = path.join(outDir, `${prefix}-${stamp}.json`);
  const md = path.join(outDir, `${prefix}-${stamp}.md`);
  const jsonText = JSON.stringify(run, null, 2);
  const markdown = renderDocumentMarkdownReport(run);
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
    console.error("No document questions matched the filters.");
    process.exitCode = 1;
    return;
  }

  if (!options.fixtures && !options.live) {
    inventory(questions);
    console.log(
      "\nDry run only. Add --fixtures or --live to run the retrieval evaluation."
    );
    return;
  }

  const generator = options.fixtures
    ? createFixtureDocumentGenerator()
    : createLiveGenerator(options.k);

  if (options.live) {
    console.log(
      "Live mode uses the local document index. Build it first with " +
        "`npm run rag:index -- --symbol=BBCA`."
    );
  }

  const run = await runDocumentEvaluation(questions, generator, {
    k: options.k,
  });
  if (options.live) {
    const summary = getDocumentIndexSummary();
    run.metadata = {
      mode: "live",
      gitSha: gitSha(),
      indexVersion: summary.version,
      collection: DOCUMENT_COLLECTION,
      chunks: summary.chunks,
    };
  } else {
    run.metadata = { mode: "fixture" };
  }
  const files = writeReport(
    run,
    options.outDir,
    options.fixtures ? "documents-fixture" : "documents-live"
  );

  console.log(
    `\nPassed ${run.summary.passed}/${run.summary.total} (${(
      run.summary.passRate * 100
    ).toFixed(1)}%).`
  );
  console.log(
    `Recall@${run.k} ${(run.summary.averages.recallAtK * 100).toFixed(1)}%, ` +
      `MRR ${run.summary.averages.mrr.toFixed(3)}, ` +
      `nDCG@${run.k} ${run.summary.averages.ndcgAtK.toFixed(3)}.`
  );
  console.log(`Report: ${files.md}`);
  console.log(`Raw:    ${files.json}`);
  if (run.summary.passed < run.summary.total) {
    process.exitCode = 1;
  }
}

withEvalLock("rag-cli", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Document evaluation failed:", error);
    process.exit(1);
  });
