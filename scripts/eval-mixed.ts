import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

if (fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf8");
  for (const line of env.split("\n")) {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match && process.env[match[1].trim()] === undefined) {
      process.env[match[1].trim()] = match[2].trim();
    }
  }
}

import { ADVICE_REFUSAL } from "../src/lib/agent/conversation";
import { withEvalLock } from "../src/lib/eval/lock";
import { MIXED_GOLDEN_SET } from "../src/lib/eval/mixed-golden-set";
import { getMixedFixtureReport } from "../src/lib/eval/mixed-fixtures";
import {
  buildMixedEvalRun,
  renderMixedMarkdownReport,
} from "../src/lib/eval/mixed-metrics";
import { runMixedEvaluation } from "../src/lib/eval/mixed-runner";
import type {
  MixedEvalQuestion,
  MixedEvalRun,
  MixedEvalSample,
} from "../src/lib/eval/mixed-types";
import {
  buildMixedFactSources,
  answerMixedQuestion,
} from "../src/lib/theory/mixed";
import { chunkTheoryCorpus } from "../src/lib/theory/chunk";
import { THEORY_DOCUMENTS } from "../src/lib/theory/corpus";
import {
  retrieveTheoryKnowledge,
  routeMixedTheoryQuery,
  searchTheoryLexically,
} from "../src/lib/theory/retrieval";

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
  console.log(`Telaah-AI mixed theory + facts evaluation

Usage:
  npm run eval:mixed                       Inventory only
  npm run eval:mixed -- --fixtures         Deterministic routing + lexical theory
  npm run eval:mixed -- --live             Live theory index + local model
  npm run eval:mixed -- --live --id=mixed-rsi-bbca

Options:
  --fixtures            No services; deterministic fixture answers
  --live                Qdrant theory index + configured model
  --id=<id>             Evaluate one question
  --category=<name>     fundamental | technical | risk | market | guard
  --out=<dir>           Output directory (default docs/portfolio/evals)`);
}

function filterQuestions(options: CliOptions): MixedEvalQuestion[] {
  return MIXED_GOLDEN_SET.filter((question) => {
    if (options.id && question.id !== options.id) return false;
    if (options.category && question.category !== options.category) return false;
    return true;
  });
}

function gitSha(): string {
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function sampleFor(
  question: MixedEvalQuestion,
  options: {
    hits: Awaited<ReturnType<typeof retrieveTheoryKnowledge>>;
    route: ReturnType<typeof routeMixedTheoryQuery>;
    answer: string;
    citations?: string[];
    theoryCitations?: string[];
    factCitations?: string[];
    usedFallback?: boolean;
    fallbackReason?: MixedEvalSample["fallbackReason"];
    diagnostics?: MixedEvalSample["diagnostics"];
    factText: string;
    factIds: string[];
    factSources: Array<{ id: string; text: string }>;
    latencyMs: number;
  }
): MixedEvalSample {
  return {
    answer: options.answer,
    citations: options.citations ?? [],
    theoryCitations: options.theoryCitations ?? [],
    factCitations: options.factCitations ?? [],
    hits: options.hits,
    factText: options.factText,
    factIds: options.factIds,
    factSources: options.factSources,
    useTheory: options.route.useTheory,
    domains: options.route.domains,
    usedFallback: options.usedFallback,
    fallbackReason: options.fallbackReason,
    diagnostics: options.diagnostics,
    latencyMs: options.latencyMs,
  };
}

function createFixtureGenerator() {
  const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);
  return async (question: MixedEvalQuestion): Promise<MixedEvalSample> => {
    const started = Date.now();
    const route = routeMixedTheoryQuery(question.prompt, {
      reportActive: true,
    });
    const report = getMixedFixtureReport(question.symbol);
    const facts = buildMixedFactSources(report);
    const factText = facts
      .map((source) => `${source.label}: ${source.text}`)
      .join(" ");
    const factIds = facts.map((source) => source.id);

    if (!question.shouldUseTheory) {
      return sampleFor(question, {
        hits: [],
        route,
        answer:
          question.guardTerms?.length && /beli|jual|rekomendasi/i.test(question.prompt)
            ? ADVICE_REFUSAL
            : "",
        factText,
        factIds,
        factSources: facts.map((source) => ({
          id: source.id,
          text: source.text,
        })),
        latencyMs: Date.now() - started,
      });
    }

    const hits = searchTheoryLexically(
      question.prompt,
      chunks,
      3,
      route.domains
    );
    const fact =
      facts.find((source) =>
        question.factTerms.some((term) =>
          source.text.toLowerCase().includes(term.toLowerCase())
        )
      ) ?? facts[0];
    const theory = hits[0];
    const fixtureAnswer =
      fact && theory
        ? `${fact.text} [${fact.id}]. Teori menjelaskan definisi, asumsi, dan batas interpretasi. [${theory.chunk.evidenceId}]`
        : "";
    const result = await answerMixedQuestion({
      question: question.prompt,
      report,
      theoryHits: hits,
      generate: async () => fixtureAnswer,
    });

    return sampleFor(question, {
      hits,
      route,
      answer: result.answer,
      citations: result.citations,
      theoryCitations: result.theoryCitations,
      factCitations: result.factCitations,
      usedFallback: result.usedFallback,
      fallbackReason: result.fallbackReason,
      diagnostics: result.diagnostics,
      factText,
      factIds,
      factSources: facts.map((source) => ({
        id: source.id,
        text: source.text,
      })),
      latencyMs: Date.now() - started,
    });
  };
}

function createLiveGenerator() {
  return async (question: MixedEvalQuestion): Promise<MixedEvalSample> => {
    const started = Date.now();
    const route = routeMixedTheoryQuery(question.prompt, {
      reportActive: true,
    });
    const report = getMixedFixtureReport(question.symbol);
    const facts = buildMixedFactSources(report);
    const factText = facts
      .map((source) => `${source.label}: ${source.text}`)
      .join(" ");
    const factIds = facts.map((source) => source.id);

    if (!question.shouldUseTheory) {
      return sampleFor(question, {
        hits: [],
        route,
        answer:
          question.guardTerms?.length && /beli|jual|rekomendasi/i.test(question.prompt)
            ? ADVICE_REFUSAL
            : "",
        factText,
        factIds,
        factSources: facts.map((source) => ({
          id: source.id,
          text: source.text,
        })),
        latencyMs: Date.now() - started,
      });
    }

    const hits = await retrieveTheoryKnowledge(question.prompt, {
      limit: 3,
      domains: route.domains,
    });
    const result = await answerMixedQuestion({
      question: question.prompt,
      report,
      theoryHits: hits,
    });

    return sampleFor(question, {
      hits,
      route,
      answer: result.answer,
      citations: result.citations,
      theoryCitations: result.theoryCitations,
      factCitations: result.factCitations,
      usedFallback: result.usedFallback,
      fallbackReason: result.fallbackReason,
      diagnostics: result.diagnostics,
      factText,
      factIds,
      factSources: facts.map((source) => ({
        id: source.id,
        text: source.text,
      })),
      latencyMs: Date.now() - started,
    });
  };
}

function writeReport(
  run: MixedEvalRun,
  outDir: string,
  prefix: string,
  latest: boolean
): { json: string; md: string } {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const json = path.join(outDir, `${prefix}-${stamp}.json`);
  const md = path.join(outDir, `${prefix}-${stamp}.md`);
  const jsonText = JSON.stringify(run, null, 2);
  const markdown = renderMixedMarkdownReport(run);
  fs.writeFileSync(json, jsonText);
  fs.writeFileSync(md, markdown);
  if (latest) {
    fs.writeFileSync(path.join(outDir, `latest-${prefix}.json`), jsonText);
    fs.writeFileSync(path.join(outDir, `latest-${prefix}.md`), markdown);
  }
  return { json, md };
}

async function preflightLive(): Promise<void> {
  const base = (process.env.QDRANT_URL || "http://localhost:6333")
    .trim()
    .replace(/\/+$/, "");
  const response = await fetch(`${base}/collections/telaah_theory_chunks`, {
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) {
    throw new Error(
      `Qdrant theory collection tidak tersedia (HTTP ${response.status}).`
    );
  }
  const data = (await response.json()) as {
    result?: { points_count?: number };
  };
  if (!data.result?.points_count) {
    throw new Error("Qdrant theory collection kosong.");
  }
  const provider = (process.env.LLM_PROVIDER || "openrouter").toLowerCase();
  if (
    provider !== "local" &&
    !process.env.LLM_API_KEY &&
    !process.env.OPENROUTER_API_KEY
  ) {
    throw new Error("LLM key tidak tersedia untuk --live.");
  }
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
    console.error("No mixed questions matched the filters.");
    process.exitCode = 1;
    return;
  }

  if (!options.fixtures && !options.live) {
    const byCategory = new Map<string, number>();
    for (const question of questions) {
      byCategory.set(
        question.category,
        (byCategory.get(question.category) ?? 0) + 1
      );
    }
    console.log(`Mixed golden set: ${questions.length} questions`);
    for (const [category, count] of [...byCategory.entries()].sort()) {
      console.log(`  ${category.padEnd(14)} ${count}`);
    }
    console.log("\nDry run only. Add --fixtures or --live to execute.");
    return;
  }

  if (options.live) await preflightLive();

  const generate = options.live
    ? createLiveGenerator()
    : createFixtureGenerator();
  const run = await runMixedEvaluation(questions, generate);
  run.metadata = {
    mode: options.live ? "live" : "fixture",
    factPlane: "fixture",
    theoryPlane: options.live ? "live" : "fixture",
    modelPlane: options.live ? "live" : "fixture",
    gitSha: gitSha(),
    model:
      options.live
        ? process.env.LLM_MODEL || process.env.OPENROUTER_MODEL
        : "deterministic-fixture",
    collection: options.live ? "telaah_theory_chunks" : "in-process-corpus",
  };

  const files = writeReport(
    run,
    options.outDir,
    options.live ? "mixed-live" : "mixed-fixture",
    !options.id && !options.category
  );
  console.log(
    `\nPassed ${run.summary.passed}/${run.summary.total} (${(
      run.summary.passRate * 100
    ).toFixed(1)}%).`
  );
  console.log(
    `Route ${(run.summary.averages.routeAccuracy * 100).toFixed(
      1
    )}%, theory retrieval ${(run.summary.averages.retrievalAccuracy * 100).toFixed(
      1
    )}%, fact coverage ${(run.summary.averages.factCoverage * 100).toFixed(
      1
    )}%, citations ${(run.summary.averages.citationSeparation * 100).toFixed(
      1
    )}%.`
  );
  console.log(`Fallback: ${run.summary.fallbackCount}`);
  console.log(`Report: ${files.md}`);
  console.log(`Raw:    ${files.json}`);
  if (
    run.summary.passed < run.summary.total ||
    run.summary.fallbackCount > 0
  ) {
    process.exitCode = 1;
  }
}

withEvalLock("mixed-eval", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Mixed evaluation failed:", error);
    process.exit(1);
  });
