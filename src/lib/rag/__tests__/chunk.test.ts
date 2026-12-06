import { describe, expect, it } from "vitest";
import { chunkDocument, isHeadingLine, splitSections } from "../chunk";
import type { SourceDocument } from "../types";

const LONG_PARAGRAPH = [
  "Pendapatan konsolidasi meningkat seiring pertumbuhan volume dan harga jual rata-rata.",
  "Beban pokok pendapatan juga naik, sehingga margin bruto sedikit turun dibanding periode sebelumnya.",
  "Manajemen mencatat kenaikan beban operasional terutama dari biaya distribusi dan pemasaran.",
  "Laba bersih tetap tumbuh karena pendapatan lain-lain dan efisiensi beban keuangan.",
  "Arus kas operasi positif, sementara belanja modal meningkat untuk ekspansi kapasitas.",
].join(" ");

function makeDocument(overrides: Partial<SourceDocument> = {}): SourceDocument {
  return {
    id: "filing-bbca-9m-2026",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    source: "IDX",
    sourceUrl: "https://www.idx.co.id/filing.pdf",
    publishedAt: "2026-10-30T00:00:00.000Z",
    periodEnd: "2026-09-30",
    text: [
      "RINGKASAN KINERJA",
      "Pendapatan dan laba bersih tumbuh pada periode sembilan bulan.",
      "",
      "ANALISIS SEGMEN",
      "Segmen kredit konsumer dan korporasi mencatat pertumbuhan dua digit.",
    ].join("\n"),
    ...overrides,
  };
}

describe("heading detection", () => {
  it("detects common filing headings", () => {
    expect(isHeadingLine("RINGKASAN KINERJA")).toBe(true);
    expect(isHeadingLine("# Analisis Segmen")).toBe(true);
    expect(isHeadingLine("BAB II PEMBAHASAN")).toBe(true);
    expect(isHeadingLine("1.2 Ikhtisar Keuangan")).toBe(true);
    expect(isHeadingLine("Catatan atas laporan keuangan:")).toBe(true);
  });

  it("does not treat normal sentences as headings", () => {
    expect(
      isHeadingLine(
        "Pendapatan meningkat 12% menjadi Rp 2,66 triliun pada 9M 2026."
      )
    ).toBe(false);
    expect(isHeadingLine("2026")).toBe(false);
    expect(isHeadingLine("Rp 2.660")).toBe(false);
  });

  it("rejects financial-statement table rows and dates", () => {
    expect(isHeadingLine("30 September 2026")).toBe(false);
    expect(isHeadingLine("30 September 2026 31 December 2025")).toBe(false);
    expect(isHeadingLine("0 0 Increase (decrease) in")).toBe(false);
    expect(isHeadingLine("1 PT Bank")).toBe(false);
    expect(isHeadingLine("USD USD")).toBe(false);
    expect(isHeadingLine("213 10,332 Lease investments third")).toBe(false);
    expect(isHeadingLine("Bagian atas laba (rugi)")).toBe(false);
    expect(
      isHeadingLine(
        "Catatan 2g untuk kebijakan akuntansi atas aset keuangan yang diukur pada biaya perolehan"
      )
    ).toBe(false);
    expect(
      isHeadingLine(
        "2.754.719. Pada tanggal 30 September 2026 dan 31 Desember 2025, Bank tidak mempunyai aset"
      )
    ).toBe(false);
    expect(isHeadingLine("0.0517 0.0526 Annual")).toBe(false);
    expect(isHeadingLine("Catatan pinjaman Notes for borrowings")).toBe(false);
  });

  it("keeps real statement headings after rejecting table rows", () => {
    expect(isHeadingLine("LAPORAN POSISI KEUANGAN")).toBe(true);
    expect(isHeadingLine("CATATAN ATAS LAPORAN KEUANGAN")).toBe(true);
    expect(isHeadingLine("LAPORAN ARUS KAS")).toBe(true);
    expect(isHeadingLine("1. Pendahuluan")).toBe(true);
    expect(isHeadingLine("Laporan arus kas Statement of cash flows")).toBe(
      true
    );
    expect(isHeadingLine("Catatan 45.")).toBe(true);
  });

  it("splits sections and keeps the heading as the title", () => {
    const sections = splitSections(makeDocument().text);
    expect(sections.map((section) => section.title)).toEqual([
      "RINGKASAN KINERJA",
      "ANALISIS SEGMEN",
    ]);
    expect(sections[0].text).toContain("Pendapatan dan laba bersih");
  });
});

describe("document chunking", () => {
  it("chunks narrative sections with metadata and deterministic ids", () => {
    const document = makeDocument();
    const first = chunkDocument(document, { maxChars: 400, overlapChars: 80 });
    const second = chunkDocument(document, { maxChars: 400, overlapChars: 80 });

    expect(first.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
    expect(first.map((chunk) => chunk.section)).toContain("RINGKASAN KINERJA");
    expect(first.map((chunk) => chunk.section)).toContain("ANALISIS SEGMEN");

    const chunk = first[0];
    expect(chunk.metadata.symbol).toBe("BBCA");
    expect(chunk.metadata.periodEnd).toBe("2026-09-30");
    expect(chunk.metadata.sourceUrl).toBe("https://www.idx.co.id/filing.pdf");
    expect(chunk.metadata.chunkType).toBe("text");
    expect(chunk.metadata.contentHash).toHaveLength(20);
    expect(chunk.metadata.documentHash).toHaveLength(20);
  });

  it("keeps chunks within the configured size and adds overlap", () => {
    const document = makeDocument({
      text: ["RINGKASAN KINERJA", LONG_PARAGRAPH, LONG_PARAGRAPH].join("\n"),
    });
    const chunks = chunkDocument(document, {
      maxChars: 420,
      overlapChars: 80,
      minChars: 60,
    });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(420);
    }

    const firstTail = chunks[0].text.slice(-80).trim();
    expect(chunks[1].text.startsWith(firstTail)).toBe(true);
    expect(chunks.some((chunk) => chunk.parentText !== undefined)).toBe(true);
  });

  it("keeps tables intact and repeats the header when split", () => {
    const document = makeDocument({
      text: "",
      tables: [
        {
          id: "labarugi",
          title: "Laba Rugi",
          headers: ["Pos", "9M 2026"],
          rows: [
            ["Pendapatan", "2.660"],
            ["Laba bruto", "1.200"],
            ["Laba usaha", "800"],
            ["Laba bersih", "500"],
            ["EPS", "120"],
          ],
        },
      ],
    });

    const chunks = chunkDocument(document, { maxTableRows: 2 });
    expect(chunks).toHaveLength(3);
    for (const chunk of chunks) {
      expect(chunk.metadata.chunkType).toBe("table");
      expect(chunk.metadata.tableId).toBe("labarugi");
      expect(chunk.section).toBe("Laba Rugi");
      expect(chunk.text).toContain("| Pos | 9M 2026 |");
      expect(chunk.text).toContain("---");
    }
    expect(chunks[0].text).toContain("Pendapatan");
    expect(chunks[1].text).toContain("Laba usaha");
    expect(chunks[2].text).toContain("EPS");
    expect(chunks.every((chunk) => chunk.parentText !== undefined)).toBe(true);
  });

  it("preserves page numbers when pages are provided", () => {
    const chunks = chunkDocument(
      makeDocument({
        text: "",
        pages: [
          {
            page: 1,
            text: "RINGKASAN KINERJA\nPendapatan tumbuh pada periode berjalan.",
          },
          {
            page: 2,
            text: "ANALISIS SEGMEN\nSegmen kredit tumbuh dua digit.",
          },
        ],
      })
    );
    expect(chunks.map((chunk) => chunk.page)).toContain(1);
    expect(chunks.map((chunk) => chunk.page)).toContain(2);
    expect(chunks.map((chunk) => chunk.section)).toContain("RINGKASAN KINERJA");
    expect(chunks.map((chunk) => chunk.section)).toContain("ANALISIS SEGMEN");
  });

  it("returns no chunks for an empty document", () => {
    expect(chunkDocument(makeDocument({ text: "", tables: [] }))).toEqual([]);
  });
});
