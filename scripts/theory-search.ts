import fs from "node:fs";

if (fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf8");
  for (const line of env.split("\n")) {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
}

import { retrieveTheoryKnowledge } from "../src/lib/theory/retrieval";
import type { TheoryDomain } from "../src/lib/theory/types";

const DOMAINS: TheoryDomain[] = [
  "fundamental",
  "technical",
  "risk",
  "market",
];

interface CliOptions {
  query?: string;
  domain?: TheoryDomain;
  limit: number;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { limit: 3 };
  for (const arg of argv) {
    if (arg.startsWith("--query=")) {
      options.query = arg.split("=").slice(1).join("=");
    } else if (arg.startsWith("--domain=")) {
      const value = arg.split("=")[1] as TheoryDomain;
      if (DOMAINS.includes(value)) options.domain = value;
    } else if (arg.startsWith("--limit=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isInteger(value) && value > 0) options.limit = value;
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI theory search

Usage:
  npx tsx scripts/theory-search.ts --query="Apa itu RSI?"
  npx tsx scripts/theory-search.ts --query="Apa itu PER?" --domain=fundamental
  npx tsx scripts/theory-search.ts --query="stop loss" --limit=3

Options:
  --query=<text>       Theory question (required)
  --domain=<domain>    fundamental | technical | risk | market
  --limit=<n>          Number of chunks (default 3)
  --help               Show this help

Run scripts/theory-index.ts first to populate telaah_theory_chunks.`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }
  if (!options.query) {
    printHelp();
    return;
  }

  const hits = await retrieveTheoryKnowledge(options.query, {
    limit: options.limit,
    domain: options.domain,
  });

  if (hits.length === 0) {
    console.log(
      "No theory chunks found. Run `npx tsx scripts/theory-index.ts` first."
    );
    return;
  }

  console.log(`Found ${hits.length} theory chunks for "${options.query}":\n`);
  hits.forEach((hit, index) => {
    console.log(
      `${index + 1}. [${hit.chunk.domain}/${hit.chunk.topic}] ${hit.chunk.title}`
    );
    console.log(`   section:  ${hit.chunk.section}`);
    console.log(`   evidence: ${hit.chunk.evidenceId}`);
    console.log(`   score:    ${hit.score.toFixed(3)}`);
    console.log(`   source:   ${hit.chunk.sourceUrl ?? hit.chunk.source}`);
    console.log(`   text:     ${hit.chunk.text.slice(0, 240)}`);
    console.log("");
  });
}

main()
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Theory search failed:", error);
    process.exit(1);
  });
