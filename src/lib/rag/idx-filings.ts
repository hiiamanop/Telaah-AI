import {
  ScraperClient,
  type ScraperAnnouncement,
  type ScraperFilingDocument,
} from "@/lib/market/scraper-client";
import type { DocumentKind, DocumentPage, SourceDocument } from "./types";

const FINANCIAL_REPORT_PATTERN =
  /laporan keuangan|financial statement|lapkeu|laporan tahunan|annual report/i;
const NEWS_PATTERN = /berita|news|siaran pers|press release|pengumuman pasar/i;
const OWNERSHIP_PATTERN =
  /kepemilikan|insider|transaksi saham|major holder|pemegang saham/i;

export interface AnnouncementListClient {
  readonly isConfigured: boolean;
  getAnnouncements(
    symbol: string,
    days?: number
  ): Promise<ScraperAnnouncement[] | null>;
}

export interface AnnouncementDocumentClient {
  readonly isConfigured: boolean;
  getAnnouncementDocument(
    symbol: string,
    announcementId: string,
    days?: number
  ): Promise<ScraperFilingDocument | null>;
}

export function filingKindFromAnnouncement(
  category?: string | null,
  title?: string | null
): DocumentKind {
  const haystack = `${category ?? ""} ${title ?? ""}`;
  if (FINANCIAL_REPORT_PATTERN.test(haystack)) return "filing";
  if (NEWS_PATTERN.test(haystack)) return "news";
  if (OWNERSHIP_PATTERN.test(haystack)) return "announcement";
  return "announcement";
}

function toIsoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const dateOnly = value.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    return `${dateOnly}T00:00:00.000Z`;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function toSourceDocument(
  payload: ScraperFilingDocument
): SourceDocument | null {
  if (!payload?.id || !payload?.symbol) return null;

  const pages: DocumentPage[] = Array.isArray(payload.pages)
    ? payload.pages
        .filter(
          (page) => typeof page.text === "string" && page.text.trim().length > 0
        )
        .map((page) => ({ page: page.page, text: page.text }))
    : [];
  const text =
    pages.length > 0
      ? pages.map((page) => page.text.trim()).join("\n\n")
      : (payload.text ?? "").trim();

  if (!text) return null;

  return {
    id: `idx:${payload.id}`,
    symbol: payload.symbol.toUpperCase().replace(".JK", ""),
    kind: filingKindFromAnnouncement(payload.category, payload.title),
    title: payload.title || "IDX announcement",
    source: "IDX",
    sourceUrl:
      payload.source_url || payload.attachment_url || "https://www.idx.co.id",
    publishedAt: toIsoDate(payload.date) ?? new Date().toISOString(),
    periodEnd: null,
    text,
    pages,
    metadata: {
      category: payload.category ?? null,
      pageCount: payload.page_count ?? pages.length,
      unparsed: Boolean(payload.unparsed),
      scraperSource: payload.source ?? "idx-announcement-pdf",
      attachmentUrl: payload.attachment_url ?? null,
    },
  };
}

export async function listIdxAnnouncements(
  symbol: string,
  options: { client?: AnnouncementListClient; days?: number } = {}
): Promise<ScraperAnnouncement[]> {
  const client = options.client ?? new ScraperClient();
  if (!client.isConfigured) return [];
  const results = await client.getAnnouncements(symbol, options.days ?? 365);
  return results ?? [];
}

export async function fetchIdxFilingDocument(
  symbol: string,
  announcementId: string,
  options: { client?: AnnouncementDocumentClient; days?: number } = {}
): Promise<SourceDocument | null> {
  const client = options.client ?? new ScraperClient();
  if (!client.isConfigured) return null;
  const payload = await client.getAnnouncementDocument(
    symbol,
    announcementId,
    options.days ?? 365
  );
  return payload ? toSourceDocument(payload) : null;
}
