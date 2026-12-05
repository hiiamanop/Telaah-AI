import fs from "node:fs";

if (fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf8");
  for (const line of env.split("\n")) {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
}

import { withEvalLock } from "../src/lib/eval/lock";
import { getDocumentIndex } from "../src/lib/rag/service";
import { retrieveDocuments } from "../src/lib/rag/retrieval";
import type { DocumentSearchFilter } from "../src/lib/rag/types";

interface CliOptions {
  query?: string;
  symbol?: string;
  limit: number;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { limit: 5 };
  for (const arg of argv) {
    if (arg.startsWith("--query=")) options.query = arg.split("=").slice(1).join("=");
    else if (arg.startsWith("--symbol=")) {
      options.symbol = arg.split("=")[1]?.toUpperCase();
    } else if (arg.startsWith("--limit=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isInteger(value) && value > 0) options.limit = value;
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI document search

Usage:
  npm run rag:search -- --symbol=BBCA --query="risiko likuiditas"
  npm run rag:search -- --symbol=BBCA --query="alasan margin turun" --limit=3

Options:
  --query=<text>      Search query (required)
  --symbol=<ticker>   Filter to one IDX symbol
  --limit=<n>         Number of documents (default 5)

The search uses the hybrid dense + BM25 index. Run
\`npm run rag:index -- --symbol=BBCA\` first.`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (!options.query) {
    printHelp();
    return;
  }

  const filter: DocumentSearchFilter = options.symbol
    ? { symbol: options.symbol }
    : {};
  const documents = await retrieveDocuments(options.query, {
    searcher: getDocumentIndex(),
    filter,
    limit: options.limit,
  });

  if (documents.length === 0) {
    console.log(
      "No documents found. Build the index with `npm run rag:index -- --symbol=BBCA`."
    );
    return;
  }

  console.log(
    `Found ${documents.length} documents for "${options.query}":\n`
  );
  documents.forEach((document, index) => {
    console.log(
      `${index + 1}. ${document.title} · ${document.section}` +
        `${document.page ? ` · page ${document.page}` : ""}`
    );
    console.log(`   evidence: ${document.evidenceId}`);
    console.log(`   source:   ${document.sourceUrl}`);
    console.log(`   text:     ${document.text.slice(0, 240)}`);
    console.log("");
  });
}

withEvalLock("rag-cli", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Document search failed:", error);
    process.exit(1);
  });
