import { describe, expect, it } from "vitest";
import type {
  ScraperAnnouncement,
  ScraperFilingDocument,
} from "@/lib/market/scraper-client";
import {
  announcementPriority,
  fetchIdxFilingDocument,
  filingKindFromAnnouncement,
  isIndexableAnnouncement,
  listIdxAnnouncements,
  toSourceDocument,
  type AnnouncementDocumentClient,
  type AnnouncementListClient,
} from "../idx-filings";

function makePayload(
  overrides: Partial<ScraperFilingDocument> = {}
): ScraperFilingDocument {
  return {
    id: "20261030-1",
    symbol: "bbca",
    title: "Laporan Keuangan 9M 2026",
    date: "2026-10-30",
    category: "FINANCIAL",
    body: "Ringkasan laporan",
    source_url: "https://www.idx.co.id/a.pdf",
    attachment_url: "https://www.idx.co.id/a.pdf",
    pages: [
      { page: 1, text: "Pendapatan konsolidasi naik." },
      { page: 2, text: "Laba bersih tumbuh." },
    ],
    page_count: 2,
    text: "Pendapatan konsolidasi naik.\n\nLaba bersih tumbuh.",
    unparsed: false,
    source: "idx-announcement-pdf",
    ...overrides,
  };
}

describe("IDX filing adapter", () => {
  it("maps a scraped document to the source document contract", () => {
    const document = toSourceDocument(makePayload());
    expect(document).not.toBeNull();
    expect(document?.id).toBe("idx:20261030-1");
    expect(document?.symbol).toBe("BBCA");
    expect(document?.kind).toBe("filing");
    expect(document?.source).toBe("IDX");
    expect(document?.sourceUrl).toBe("https://www.idx.co.id/a.pdf");
    expect(document?.publishedAt).toBe("2026-10-30T00:00:00.000Z");
    expect(document?.pages).toHaveLength(2);
    expect(document?.text).toContain("Laba bersih");
    expect(document?.metadata?.pageCount).toBe(2);
  });

  it("falls back to combined text when pages are missing", () => {
    const document = toSourceDocument(
      makePayload({ pages: [], text: "Teks gabungan dari PDF." })
    );
    expect(document?.text).toBe("Teks gabungan dari PDF.");
    expect(document?.pages).toEqual([]);
  });

  it("returns null for documents with no extractable text", () => {
    expect(
      toSourceDocument(makePayload({ pages: [], text: "", unparsed: true }))
    ).toBeNull();
  });

  it("maps announcement categories to document kinds", () => {
    expect(
      filingKindFromAnnouncement("FINANCIAL", "Laporan Keuangan 9M 2026")
    ).toBe("filing");
    expect(
      filingKindFromAnnouncement("STOCK", "Laporan Kepemilikan Saham")
    ).toBe("announcement");
    expect(filingKindFromAnnouncement("NEWS", "Siaran Pers Perseroan")).toBe(
      "news"
    );
    expect(filingKindFromAnnouncement(null, "Pengumuman lain")).toBe(
      "announcement"
    );
  });

  it("skips low-value registry and administrative announcements", () => {
    expect(
      isIndexableAnnouncement("Laporan Bulanan Registrasi Pemegang Efek")
    ).toBe(false);
    expect(
      isIndexableAnnouncement(
        "LAPORAN KEPEMILIKAN ATAU SETIAP PERUBAHAN KEPEMILIKAN SAHAM PERUSAHAAN TERBUKA"
      )
    ).toBe(false);
    expect(
      isIndexableAnnouncement("Penyampaian Bukti Iklan Informasi Laporan Keuangan")
    ).toBe(false);
    expect(isIndexableAnnouncement("Perubahan Corporate Secretary")).toBe(
      false
    );
    expect(isIndexableAnnouncement("Saham Hilang")).toBe(false);
    expect(
      isIndexableAnnouncement(
        "Rencana Penyampaian Laporan Keuangan Kuartal III 2026"
      )
    ).toBe(false);
    expect(isIndexableAnnouncement("Pergantian Direksi Perseroan")).toBe(
      false
    );
    expect(
      isIndexableAnnouncement("Perubahan Susunan Komisaris")
    ).toBe(false);
    expect(isIndexableAnnouncement("Pengunduran Diri Direktur")).toBe(false);
    expect(
      isIndexableAnnouncement("Pengalihan Saham Hasil Pembelian Kembali")
    ).toBe(false);
    expect(
      isIndexableAnnouncement("Perubahan Kepemilikan Saham Perseroan")
    ).toBe(false);
  });

  it("keeps narrative and financial documents", () => {
    expect(isIndexableAnnouncement("Penyampaian Laporan Tahunan")).toBe(true);
    expect(
      isIndexableAnnouncement("Penyampaian Laporan Keuangan Interim")
    ).toBe(true);
    expect(
      isIndexableAnnouncement("Penyampaian Press Release Perseroan")
    ).toBe(true);
    expect(
      isIndexableAnnouncement("Penjelasan atas Pemberitaan Media Massa")
    ).toBe(true);
    expect(
      isIndexableAnnouncement("Penyampaian Materi Public Expose - Tahunan")
    ).toBe(true);
  });

  it("orders annual reports before statements and generic announcements", () => {
    expect(announcementPriority("Penyampaian Laporan Tahunan")).toBeGreaterThan(
      announcementPriority("Penyampaian Laporan Keuangan Interim")
    );
    expect(
      announcementPriority("Penyampaian Laporan Keuangan Interim")
    ).toBeGreaterThan(
      announcementPriority("Penyampaian Press Release Perseroan")
    );
    expect(
      announcementPriority("Penyampaian Press Release Perseroan")
    ).toBeGreaterThan(announcementPriority("Pengumuman lain"));
  });

  it("fetches and maps a document through an injected client", async () => {
    const client: AnnouncementDocumentClient = {
      isConfigured: true,
      getAnnouncementDocument: async () => makePayload(),
    };
    const document = await fetchIdxFilingDocument("BBCA", "20261030-1", {
      client,
    });
    expect(document?.id).toBe("idx:20261030-1");
  });

  it("returns null when the scraper is not configured", async () => {
    const client: AnnouncementDocumentClient = {
      isConfigured: false,
      getAnnouncementDocument: async () => makePayload(),
    };
    expect(
      await fetchIdxFilingDocument("BBCA", "20261030-1", { client })
    ).toBeNull();
  });

  it("lists announcements through an injected client", async () => {
    const announcements: ScraperAnnouncement[] = [
      {
        id: "20261030-1",
        date: "2026-10-30",
        title: "Laporan Keuangan 9M 2026",
        body: "",
        symbol: "BBCA",
        category: "FINANCIAL",
        attachment_url: "https://www.idx.co.id/a.pdf",
        attachments: [],
      },
    ];
    const client: AnnouncementListClient = {
      isConfigured: true,
      getAnnouncements: async () => announcements,
    };
    expect(await listIdxAnnouncements("BBCA", { client })).toEqual(announcements);

    const offline: AnnouncementListClient = {
      isConfigured: false,
      getAnnouncements: async () => announcements,
    };
    expect(await listIdxAnnouncements("BBCA", { client: offline })).toEqual([]);
  });
});
