import fs from "node:fs";

if (fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf8");
  for (const line of env.split("\n")) {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
}

import { withEvalLock } from "../src/lib/eval/lock";
import { getEmbedding } from "../src/lib/vector/embeddings";
import { chunkTheoryCorpus } from "../src/lib/theory/chunk";
import { THEORY_DOCUMENTS } from "../src/lib/theory/corpus";
import { QdrantTheoryStore } from "../src/lib/theory/store";

interface CliOptions {
  dryRun: boolean;
  batchSize: number;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { dryRun: false, batchSize: 8 };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg.startsWith("--batch=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isInteger(value) && value > 0) options.batchSize = value;
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI theory knowledge indexer

Usage:
  npx tsx scripts/theory-index.ts
  npx tsx scripts/theory-index.ts --dry-run
  npx tsx scripts/theory-index.ts --batch=8

Options:
  --dry-run       Chunk and count documents without embedding or writing
  --batch=<n>     Embedding batch size (default 8)
  --help          Show this help

Environment:
  QDRANT_URL             Qdrant URL
  EMBEDDING_DIMENSIONS   Vector size (defaults to the embedding provider)
  OPENCODE_GO_API_KEY    Hosted embedding key when configured

The dense vectors are written to telaah_theory_chunks. Theory text contains
no current prices or issuer-specific facts.`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }

  const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);
  console.log(
    `Prepared ${chunks.length} theory chunks from ${THEORY_DOCUMENTS.length} documents.`
  );
  if (options.dryRun) {
    for (const document of THEORY_DOCUMENTS) {
      console.log(`- ${document.domain}/${document.topic}: ${document.title}`);
    }
    return;
  }

  const store = new QdrantTheoryStore();
  const validChunks: typeof chunks = [];
  const vectors: number[][] = [];

  for (let start = 0; start < chunks.length; start += options.batchSize) {
    const batch = chunks.slice(start, start + options.batchSize);
    const batchVectors = await Promise.all(
      batch.map((chunk) =>
        getEmbedding(`${chunk.title}\n${chunk.section}\n${chunk.text}`, {
          kind: "document",
        }).catch(() => null)
      )
    );
    batch.forEach((chunk, index) => {
      const vector = batchVectors[index];
      if (Array.isArray(vector) && vector.length > 0) {
        validChunks.push(chunk);
        vectors.push(vector);
      }
    });
    console.log(
      `Embedded ${Math.min(start + options.batchSize, chunks.length)}/${chunks.length}`
    );
  }

  const indexed = await store.upsert(validChunks, vectors);
  const skipped = chunks.length - indexed;
  if (indexed === 0) {
    console.error(
      "Theory indexing failed: no chunks were written. Check embeddings, QDRANT_URL, and the collection dimensions."
    );
    process.exitCode = 1;
    return;
  }
  console.log(`Indexed ${indexed} theory chunks; skipped ${skipped}.`);
}

withEvalLock("theory-cli", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("Theory indexing failed:", error);
    process.exit(1);
  });
