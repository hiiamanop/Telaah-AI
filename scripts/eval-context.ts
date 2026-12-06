import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

import { withEvalLock } from "../src/lib/eval/lock";
import {
  createOfflineContextScenarios,
} from "../src/lib/eval/context-offline";
import { createLiveContextScenarios } from "../src/lib/eval/context-live";
import {
  renderContextMarkdownReport,
  runContextEvaluation,
} from "../src/lib/eval/context-runner";
import type {
  ContextEvalRun,
  ContextEvalScenario,
} from "../src/lib/eval/context-types";

interface CliOptions {
  offline: boolean;
  live: boolean;
  id?: string;
  category?: string;
  baseUrl: string;
  outDir: string;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    offline: false,
    live: false,
    baseUrl: "http://127.0.0.1:3000",
    outDir: path.join("docs", "portfolio", "evals"),
  };
  for (const arg of argv) {
    if (arg === "--offline") options.offline = true;
    else if (arg === "--live") options.live = true;
    else if (arg.startsWith("--id=")) options.id = arg.split("=")[1];
    else if (arg.startsWith("--category=")) options.category = arg.split("=")[1];
    else if (arg.startsWith("--base-url=")) options.baseUrl = arg.split("=")[1];
    else if (arg.startsWith("--out=")) options.outDir = arg.split("=")[1];
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI context isolation evaluation

Usage:
  npm run eval:context                         Inventory only
  npm run eval:context -- --offline            Store/CAS/display scenarios
  npm run eval:context -- --live               HTTP owner/session scenarios
  npm run eval:context -- --live --base-url=http://127.0.0.1:3000
  npm run eval:context -- --offline --id=owner-session

Options:
  --offline             Real in-process session store scenarios
  --live                Deployed HTTP scenarios; no model calls
  --base-url=<url>      Live app base URL (default http://127.0.0.1:3000)
  --id=<id>             Evaluate one scenario
  --category=<name>     owner | session | cache | concurrency | display | lifecycle
  --out=<dir>           Output directory (default docs/portfolio/evals)`);
}

function filterScenarios(
  scenarios: ContextEvalScenario[],
  options: CliOptions
): ContextEvalScenario[] {
  return scenarios.filter((scenario) => {
    if (options.id && scenario.id !== options.id) return false;
    if (options.category && scenario.category !== options.category) return false;
    return true;
  });
}

function gitSha(): string {
  try {
    const sha = execSync("git rev-parse --short HEAD", {
      encoding: "utf8",
    }).trim();
    const ignored = ["data/", "docs/portfolio/evals/", ".env.bak"];
    const sourceDirs = ["src/", "scripts/", "docs/", "deploy/"];
    const dirty = execSync("git status --porcelain --untracked-files=normal", {
      encoding: "utf8",
    })
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .filter((line) => {
        const file = line.slice(2).trim();
        if (ignored.some((prefix) => file.startsWith(prefix))) return false;
        if (
          line.startsWith("??") &&
          !sourceDirs.some((prefix) => file.startsWith(prefix))
        ) {
          return false;
        }
        return true;
      })
      .join("\n")
      .trim();
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return "unknown";
  }
}

function safeBaseUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.split(/[?#]/)[0];
  }
}

function writeReport(
  run: ContextEvalRun,
  outDir: string,
  prefix: string,
  latest: boolean
): { json: string; md: string } {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const json = path.join(outDir, `${prefix}-${stamp}.json`);
  const md = path.join(outDir, `${prefix}-${stamp}.md`);
  const jsonText = JSON.stringify(run, null, 2);
  const markdown = renderContextMarkdownReport(run);
  fs.writeFileSync(json, jsonText);
  fs.writeFileSync(md, markdown);
  if (latest) {
    fs.writeFileSync(path.join(outDir, `latest-${prefix}.json`), jsonText);
    fs.writeFileSync(path.join(outDir, `latest-${prefix}.md`), markdown);
  }
  return { json, md };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }
  if (options.offline && options.live) {
    console.error("Choose either --offline or --live, not both.");
    process.exitCode = 1;
    return;
  }

  const baseUrl = safeBaseUrl(options.baseUrl);
  const all = options.live
    ? createLiveContextScenarios(baseUrl)
    : createOfflineContextScenarios();
  const scenarios = filterScenarios(all, options);

  if (scenarios.length === 0) {
    console.error("No context scenarios matched the filters.");
    process.exitCode = 1;
    return;
  }

  if (!options.offline && !options.live) {
    const categories = new Map<string, number>();
    for (const scenario of scenarios) {
      categories.set(
        scenario.category,
        (categories.get(scenario.category) ?? 0) + 1
      );
    }
    console.log(`Context isolation scenarios: ${scenarios.length}`);
    for (const [category, count] of [...categories.entries()].sort()) {
      console.log(`  ${category.padEnd(14)} ${count}`);
    }
    console.log("\nDry run only. Add --offline or --live to execute.");
    return;
  }

  const run = await runContextEvaluation(scenarios, {
    mode: options.offline ? "offline" : "live",
    baseUrl: options.live ? baseUrl : undefined,
    gitSha: gitSha(),
  });
  const filtered = Boolean(options.id || options.category);
  const files = writeReport(
    run,
    options.outDir,
    options.offline ? "context-offline" : "context-live",
    !filtered
  );

  console.log(
    `\nPassed ${run.summary.passed}/${run.summary.total} (${(
      run.summary.passRate * 100
    ).toFixed(1)}%).`
  );
  for (const group of run.byCategory) {
    console.log(
      `  ${group.category.padEnd(14)} ${group.passed}/${group.total}`
    );
  }
  console.log(`Report: ${files.md}`);
  console.log(`Raw:    ${files.json}`);
  if (run.summary.passed < run.summary.total) {
    process.exitCode = 1;
  }
}

withEvalLock("context-eval", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Context evaluation failed:", error);
    process.exit(1);
  });
