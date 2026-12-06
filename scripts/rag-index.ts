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
import { getEmbedding } from "../src/lib/vector/embeddings";
import { chunkDocument } from "../src/lib/rag/chunk";
import { QdrantDocumentStore } from "../src/lib/rag/dense";
import { DocumentIndex } from "../src/lib/rag/document-index";
import { resolveDocumentIndexPlan } from "../src/lib/rag/index-plan";
import {
  announcementPriority,
  fetchIdxFilingDocument,
  isIndexableAnnouncement,
  listIdxAnnouncements,
} from "../src/lib/rag/idx-filings";
import type { ScraperAnnouncement } from "../src/lib/market/scraper-client";
import type { DocumentChunk, SourceDocument } from "../src/lib/rag/types";

const SPARSE_INDEX_PATH = path.join("data", "rag_index", "bm25.json");

interface CliOptions {
  symbol?: string;
  symbols?: string[];
  all: boolean;
  days: number;
  limit: number;
  dryRun: boolean;
  rebuild: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    all: false,
    days: 365,
    limit: 30,
    dryRun: false,
    rebuild: false,
  };
  for (const arg of argv) {
    if (arg.startsWith("--symbol=")) {
      options.symbol = arg.split("=")[1]?.toUpperCase();
    } else if (arg.startsWith("--symbols=")) {
      options.symbols = arg
        .split("=")[1]
        .split(",")
        .map((value) => value.trim().toUpperCase())
        .filter(Boolean);
    } else if (arg === "--all") {
      options.all = true;
    } else if (arg.startsWith("--days=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isInteger(value) && value > 0) options.days = value;
    } else if (arg.startsWith("--limit=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isInteger(value) && value > 0) options.limit = value;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--rebuild") {
      options.rebuild = true;
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`Telaah-AI document RAG indexer

Usage:
  npm run rag:index -- --symbol=BBCA
  npm run rag:index -- --symbol=BBCA --dry-run
  npm run rag:index -- --symbols=BBCA,TLKM --limit=20
  npm run rag:index -- --all --rebuild

Options:
  --symbol=<ticker>    One IDX symbol to index
  --symbols=<a,b,...>  Several symbols in one run
  --all                BBCA, TLKM, BUMI, GOTO, ADRO
  --days=<n>           Announcement lookback window (default 365)
  --limit=<n>          Maximum documents per symbol (default 30)
  --dry-run            List announcements without fetching or indexing
  --rebuild            Fetch and chunk everything, then delete the dense
                       collection and rebuild all five symbols (requires --all)

Environment:
  SCRAPER_URL           IDX scraper URL
  QDRANT_URL            Qdrant URL
  OPENROUTER_API_KEY    Embedding API key (not needed for --dry-run)

The sparse BM25 snapshot is written to data/rag_index/bm25.json.
Dense vectors are written to the Qdrant collection telaah_document_chunks.`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const plan = resolveDocumentIndexPlan(options);
  if (plan.error) {
    console.error(plan.error);
    printHelp();
    process.exitCode = 1;
    return;
  }
  const symbols = plan.symbols;
  if (!process.env.SCRAPER_URL) {
    console.error("SCRAPER_URL is not set. Start the scraper or set SCRAPER_URL.");
    process.exitCode = 1;
    return;
  }

  const candidatesBySymbol = new Map<string, ScraperAnnouncement[]>();
  for (const symbol of symbols) {
    const announcements = await listIdxAnnouncements(symbol, {
      days: options.days,
    });
    const candidates = announcements
      .filter(
        (item) =>
          item.attachment_url &&
          item.id !== null &&
          item.id !== undefined &&
          isIndexableAnnouncement(item.title, item.category)
      )
      .sort(
        (left, right) =>
          announcementPriority(right.title, right.category) -
            announcementPriority(left.title, left.category) ||
          (Date.parse(right.date ?? "") || 0) -
            (Date.parse(left.date ?? "") || 0)
      )
      .slice(0, options.limit);
    candidatesBySymbol.set(symbol, candidates);
    console.log(
      `Found ${candidates.length} indexable announcements for ${symbol}.`
    );
  }

  if (options.dryRun) {
    for (const symbol of symbols) {
      console.log(`\n[${symbol}]`);
      for (const item of candidatesBySymbol.get(symbol) ?? []) {
        console.log(
          `- ${item.date ?? "?"} [${item.category ?? "?"}] ${item.title} (${item.id})`
        );
      }
    }
    return;
  }

  for (const symbol of symbols) {
    if ((candidatesBySymbol.get(symbol) ?? []).length === 0) {
      console.error(`No indexable announcements found for ${symbol}.`);
      process.exitCode = 1;
      return;
    }
  }

  if (!process.env.OPENROUTER_API_KEY) {
    console.error("OPENROUTER_API_KEY is not set. Embeddings are required.");
    process.exitCode = 1;
    return;
  }

  // Phase 1: fetch and chunk everything before touching the existing index.
  const prepared: Array<{
    symbol: string;
    document: SourceDocument;
    chunks: DocumentChunk[];
  }> = [];
  const preparedBySymbol = new Map<string, number>();
  for (const symbol of symbols) {
    for (const announcement of candidatesBySymbol.get(symbol) ?? []) {
      const document = await fetchIdxFilingDocument(
        symbol,
        String(announcement.id),
        { days: options.days }
      );
      if (!document) {
        console.log(`- skipped unparsed: ${announcement.title}`);
        continue;
      }
      const documentChunks = chunkDocument(document);
      if (documentChunks.length === 0) {
        console.log(`- skipped empty: ${announcement.title}`);
        continue;
      }
      prepared.push({ symbol, document, chunks: documentChunks });
      preparedBySymbol.set(
        symbol,
        (preparedBySymbol.get(symbol) ?? 0) + documentChunks.length
      );
      console.log(
        `- prepared ${symbol} ${document.id}: ${documentChunks.length} chunks`
      );
    }
    if ((preparedBySymbol.get(symbol) ?? 0) === 0) {
      console.error(
        `Aborting before any index change: ${symbol} produced no chunks.`
      );
      process.exitCode = 1;
      return;
    }
  }

  let sparseState: unknown;
  if (!options.rebuild && fs.existsSync(SPARSE_INDEX_PATH)) {
    try {
      sparseState = JSON.parse(
        fs.readFileSync(SPARSE_INDEX_PATH, "utf8")
      );
    } catch {
      sparseState = undefined;
    }
  }

  const dense = new QdrantDocumentStore();
  if (options.rebuild) {
    const deleted = await dense.deleteCollection();
    if (deleted === "failed") {
      console.error(
        "Failed to delete the dense collection; aborting rebuild to avoid stale points."
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      deleted === "deleted"
        ? "Dense collection deleted for a clean rebuild."
        : "Dense collection was already absent."
    );
  }
  const index = new DocumentIndex({
    dense,
    sparseState,
    embed: getEmbedding,
  });

  let documents = 0;
  let chunks = 0;
  let denseIndexed = 0;
  let skipped = 0;

  for (const symbol of symbols) {
    let symbolDocuments = 0;
    let symbolChunks = 0;
    let symbolDense = 0;
    for (const item of prepared.filter((entry) => entry.symbol === symbol)) {
      const result = await index.indexChunks(item.chunks);
      symbolDocuments += 1;
      symbolChunks += item.chunks.length;
      symbolDense += result.denseIndexed;
      documents += 1;
      chunks += item.chunks.length;
      denseIndexed += result.denseIndexed;
      skipped += result.skipped;
      console.log(
        `- ${symbol} ${item.document.id}: ${item.chunks.length} chunks ` +
          `(dense ${result.denseIndexed}, skipped ${result.skipped})`
      );
    }
    if (symbolChunks === 0 || symbolDense === 0) {
      console.error(
        `Aborting: ${symbol} produced ${symbolChunks} chunks and ${symbolDense} dense vectors.`
      );
      process.exitCode = 1;
      return;
    }
    if (options.rebuild && symbolDense !== symbolChunks) {
      console.error(
        `Aborting: ${symbol} skipped ${symbolChunks - symbolDense} dense vectors during rebuild.`
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `[${symbol}] indexed ${symbolDocuments} documents, ${symbolChunks} chunks ` +
        `(${symbolDense} dense).`
    );
  }

  if (documents === 0 || denseIndexed === 0) {
    console.error("Aborting: no documents or dense vectors were written.");
    process.exitCode = 1;
    return;
  }

  fs.mkdirSync(path.dirname(SPARSE_INDEX_PATH), { recursive: true });
  fs.writeFileSync(
    SPARSE_INDEX_PATH,
    JSON.stringify(index.exportSparse())
  );

  console.log(
    `\nIndexed ${documents} documents, ${chunks} chunks ` +
      `(${denseIndexed} dense, ${skipped} skipped) across ${symbols.length} symbols.`
  );
  console.log(`Sparse index: ${SPARSE_INDEX_PATH}`);
}

withEvalLock("rag-cli", main)
  .then(() =>
    process.exit(typeof process.exitCode === "number" ? process.exitCode : 0)
  )
  .catch((error) => {
    console.error("RAG indexing failed:", error);
    process.exit(1);
  });
