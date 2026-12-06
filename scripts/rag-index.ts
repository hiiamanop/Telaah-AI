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
import {
  announcementPriority,
  fetchIdxFilingDocument,
  isIndexableAnnouncement,
  listIdxAnnouncements,
} from "../src/lib/rag/idx-filings";

const SPARSE_INDEX_PATH = path.join("data", "rag_index", "bm25.json");

interface CliOptions {
  symbol?: string;
  days: number;
  limit: number;
  dryRun: boolean;
  rebuild: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    days: 365,
    limit: 30,
    dryRun: false,
    rebuild: false,
  };
  for (const arg of argv) {
    if (arg.startsWith("--symbol=")) {
      options.symbol = arg.split("=")[1]?.toUpperCase();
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
  npm run rag:index -- --symbol=BBCA --limit=5 --rebuild

Options:
  --symbol=<ticker>   IDX symbol to index (required)
  --days=<n>          Announcement lookback window (default 365)
  --limit=<n>         Maximum documents to index (default 30)
  --dry-run           List announcements without fetching or indexing
  --rebuild           Ignore the saved BM25 snapshot and rebuild sparse state

Environment:
  SCRAPER_URL           IDX scraper URL
  QDRANT_URL            Qdrant URL
  OPENROUTER_API_KEY    Embedding API key (not needed for --dry-run)

The sparse BM25 snapshot is written to data/rag_index/bm25.json.
Dense vectors are written to the Qdrant collection telaah_document_chunks.`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (!options.symbol) {
    printHelp();
    return;
  }
  if (!process.env.SCRAPER_URL) {
    console.error("SCRAPER_URL is not set. Start the scraper or set SCRAPER_URL.");
    process.exitCode = 1;
    return;
  }

  const announcements = await listIdxAnnouncements(options.symbol, {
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
        Date.parse(right.date ?? "") - Date.parse(left.date ?? "")
    )
    .slice(0, options.limit);

  console.log(
    `Found ${candidates.length} announcements with attachments for ${options.symbol}.`
  );
  if (options.dryRun) {
    for (const item of candidates) {
      console.log(
        `- ${item.date ?? "?"} [${item.category ?? "?"}] ${item.title} (${item.id})`
      );
    }
    return;
  }

  if (!process.env.OPENROUTER_API_KEY) {
    console.error("OPENROUTER_API_KEY is not set. Embeddings are required.");
    process.exitCode = 1;
    return;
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
    console.log(
      deleted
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

  for (const announcement of candidates) {
    const document = await fetchIdxFilingDocument(
      options.symbol,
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
    const result = await index.indexChunks(documentChunks);
    documents += 1;
    chunks += documentChunks.length;
    denseIndexed += result.denseIndexed;
    skipped += result.skipped;
    console.log(
      `- indexed ${document.id}: ${documentChunks.length} chunks ` +
        `(dense ${result.denseIndexed}, skipped ${result.skipped})`
    );
  }

  fs.mkdirSync(path.dirname(SPARSE_INDEX_PATH), { recursive: true });
  fs.writeFileSync(
    SPARSE_INDEX_PATH,
    JSON.stringify(index.exportSparse())
  );

  console.log(
    `\nIndexed ${documents} documents, ${chunks} chunks ` +
      `(${denseIndexed} dense, ${skipped} skipped).`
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
