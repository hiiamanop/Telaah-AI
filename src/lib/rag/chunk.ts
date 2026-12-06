import crypto from "node:crypto";
import {
  DEFAULT_CHUNK_OPTIONS,
  type ChunkMetadata,
  type ChunkOptions,
  type DocumentChunk,
  type DocumentTable,
  type SourceDocument,
} from "./types";

export interface DocumentSection {
  title: string;
  text: string;
  page?: number;
}

function hash(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, 20);
}

function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Heuristic heading detection for filings. IDX documents commonly use
 * uppercase section titles, numbered headings, and markdown-like prefixes.
 */
export function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 90) return false;
  if (/^#{1,6}\s+\S/.test(trimmed)) return true;

  const words = trimmed.split(/\s+/);
  if (words.length > 14) return false;

  if (
    /^(BAB|BAGIAN|SECTION|PASAL|LAMPIRAN)\s+(?:[IVXLC]+|\d+)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (
    /^CATATAN\s+(?:ATAS|KEUANGAN|[IVXLC]|\d)/i.test(trimmed) &&
    words.length <= 10
  ) {
    return true;
  }
  if (
    /^laporan\s+(?:posisi keuangan|laba rugi|arus kas|perubahan ekuitas)\b/i.test(
      trimmed
    ) &&
    words.length <= 12
  ) {
    return true;
  }

  // Financial statements use bare dates and numeric cells ("30 September
  // 2026", "0 0 Increase..."). Only short punctuated section numbers are
  // headings; longer dotted groups are amounts such as 2.754.719.
  if (/^\d{1,2}(?:\.\d{1,2}){1,3}\.?\s+[A-Za-z]/.test(trimmed)) {
    return true;
  }
  if (/^\d{1,2}\.\s+[A-Za-z]/.test(trimmed)) return true;
  if (/^\d/.test(trimmed)) return false;

  const letters = trimmed.replace(/[^A-Za-z]/g, "");
  const uppercase = letters.length >= 3 && letters === letters.toUpperCase();
  const hasLongWord = words.some(
    (word) => word.replace(/[^A-Za-z]/g, "").length >= 4
  );
  if (uppercase && hasLongWord) return true;

  if (trimmed.endsWith(":") && /[A-Za-z]/.test(trimmed)) return true;

  return false;
}

export function splitSections(text: string): DocumentSection[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];

  const sections: DocumentSection[] = [];
  let title = "Ringkasan";
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").trim();
    if (body) sections.push({ title, text: body });
    buffer = [];
  };

  for (const line of normalized.split("\n")) {
    if (isHeadingLine(line)) {
      flush();
      title = line
        .replace(/^#{1,6}\s*/, "")
        .trim()
        .replace(/:$/, "");
    } else {
      buffer.push(line);
    }
  }
  flush();

  return sections;
}

function splitIntoWindows(
  text: string,
  maxChars: number,
  overlapChars: number,
  minChars: number
): string[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];

  const effectiveMax = Math.max(200, maxChars - overlapChars - 1);
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const push = () => {
    const value = current.trim();
    if (value) chunks.push(value);
    current = "";
  };

  for (const paragraph of paragraphs) {
    if (paragraph.length <= effectiveMax) {
      if (
        current.length > 0 &&
        current.length + 2 + paragraph.length > effectiveMax
      ) {
        push();
      }
      current = current ? `${current}\n\n${paragraph}` : paragraph;
      continue;
    }

    push();
    const sentences = paragraph.split(/(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      if (sentence.length <= effectiveMax) {
        if (
          current.length > 0 &&
          current.length + 1 + sentence.length > effectiveMax
        ) {
          push();
        }
        current = current ? `${current} ${sentence}` : sentence;
        continue;
      }

      let remainder = sentence;
      while (remainder.length > effectiveMax) {
        if (current.length > 0) push();
        current = remainder.slice(0, effectiveMax);
        push();
        remainder = remainder.slice(effectiveMax);
      }
      if (remainder) {
        if (
          current.length > 0 &&
          current.length + 1 + remainder.length > effectiveMax
        ) {
          push();
        }
        current = current ? `${current} ${remainder}` : remainder;
      }
    }
    push();
  }
  push();

  const merged: string[] = [];
  for (const chunk of chunks) {
    const previous = merged[merged.length - 1];
    if (
      previous &&
      chunk.length < minChars &&
      previous.length + 2 + chunk.length <= effectiveMax
    ) {
      merged[merged.length - 1] = `${previous}\n\n${chunk}`;
    } else {
      merged.push(chunk);
    }
  }

  if (overlapChars > 0 && merged.length > 1) {
    for (let index = 1; index < merged.length; index += 1) {
      const tail = merged[index - 1].slice(-overlapChars).trim();
      if (tail) merged[index] = `${tail}\n${merged[index]}`.trim();
    }
  }

  return merged;
}

function tableToMarkdown(table: DocumentTable, rows: string[][]): string {
  const header = `| ${table.headers.join(" | ")} |`;
  const divider = `| ${table.headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.join(" | ")} |`);
  return [header, divider, ...body].join("\n");
}

export function chunkDocument(
  document: SourceDocument,
  options: ChunkOptions = {}
): DocumentChunk[] {
  const config = { ...DEFAULT_CHUNK_OPTIONS, ...options };
  const maxChars = Math.max(200, config.maxChars);
  const overlapChars = Math.min(
    Math.max(0, config.overlapChars),
    Math.floor(maxChars / 2)
  );
  const minChars = Math.min(Math.max(0, config.minChars), maxChars);
  const maxTableRows = Math.max(1, config.maxTableRows);

  const normalizedText = normalizeText(document.text);
  const pageInputs = (document.pages ?? [])
    .map((page) => ({ page: page.page, text: normalizeText(page.text) }))
    .filter((page) => page.text.length > 0);
  const hasPages = pageInputs.length > 0;
  const tables = (document.tables ?? []).filter(
    (table) => table.headers.length > 0 && table.rows.length > 0
  );
  if (!normalizedText && !hasPages && tables.length === 0) return [];

  const documentHash = hash(
    `${document.id}\n${normalizedText}\n${JSON.stringify(
      document.pages ?? []
    )}\n${JSON.stringify(tables)}`
  );
  const chunks: DocumentChunk[] = [];
  let ordinal = 0;

  const pushChunk = (params: {
    section: string;
    text: string;
    page?: number;
    tableId?: string;
    chunkType: "text" | "table";
    parentId?: string;
    parentText?: string;
  }) => {
    const text = params.text.trim();
    if (!text) return;
    const contentHash = hash(text);
    const metadata: ChunkMetadata = {
      symbol: document.symbol,
      kind: document.kind,
      title: document.title,
      source: document.source,
      sourceUrl: document.sourceUrl,
      publishedAt: document.publishedAt,
      periodEnd: document.periodEnd ?? null,
      section: params.section,
      chunkIndex: ordinal,
      chunkType: params.chunkType,
      documentHash,
      contentHash,
      page: params.page,
      tableId: params.tableId,
    };
    chunks.push({
      id: hash(`${document.id}:${params.section}:${ordinal}:${contentHash}`),
      documentId: document.id,
      symbol: document.symbol,
      kind: document.kind,
      section: params.section,
      text,
      parentId: params.parentId,
      parentText: params.parentText,
      page: params.page,
      tableId: params.tableId,
      ordinal,
      metadata,
    });
    ordinal += 1;
  };

  const sectionInputs = hasPages
    ? pageInputs.flatMap((page) =>
        splitSections(page.text).map((section) => ({
          ...section,
          page: page.page,
        }))
      )
    : splitSections(normalizedText).map((section) => ({
        ...section,
        page: undefined,
      }));

  for (const section of sectionInputs) {
    const windows = splitIntoWindows(
      section.text,
      maxChars,
      overlapChars,
      minChars
    );
    const parentId =
      windows.length > 1
        ? hash(
            `${document.id}:parent:${section.page ?? ""}:${section.title}`
          )
        : undefined;
    for (const window of windows) {
      pushChunk({
        section: section.title,
        text: window,
        page: section.page,
        chunkType: "text",
        parentId,
        parentText: windows.length > 1 ? section.text : undefined,
      });
    }
  }

  for (const table of tables) {
    const rowGroups: string[][][] = [];
    for (let index = 0; index < table.rows.length; index += maxTableRows) {
      rowGroups.push(table.rows.slice(index, index + maxTableRows));
    }
    const tableTitle = table.title ?? "Tabel";
    const parentId =
      rowGroups.length > 1
        ? hash(`${document.id}:table:${table.id}`)
        : undefined;
    const fullTable = tableToMarkdown(table, table.rows);
    for (const rows of rowGroups) {
      pushChunk({
        section: tableTitle,
        text: tableToMarkdown(table, rows),
        page: table.page,
        tableId: table.id,
        chunkType: "table",
        parentId,
        parentText: rowGroups.length > 1 ? fullTable : undefined,
      });
    }
  }

  return chunks;
}
