import { describe, expect, it } from "vitest";
import {
  buildNumericCitations,
  extractNumbers,
  verifyGrounding,
} from "../grounding";

describe("grounding verifier", () => {
  it("matches Indonesian formatted numbers to raw values", () => {
    const numbers = extractNumbers("Pendapatan Rp 13,17 T dan laba Rp 1,76 T, PER 5,17x, margin 13,37%.");
    expect(numbers.some((token) => Math.abs(token.value - 13.17e12) < 1)).toBe(true);
    expect(numbers.some((token) => Math.abs(token.value - 1.76e12) < 1)).toBe(true);
    expect(numbers.some((token) => Math.abs(token.value - 5.17) < 0.001)).toBe(true);
    expect(numbers.some((token) => Math.abs(token.value - 13.37) < 0.001)).toBe(true);
  });

  it("flags an answer number that is absent from context", () => {
    const report = verifyGrounding({
      answer: "Laba bersih Rp 9,99 T.",
      contextText: JSON.stringify({ netIncome: 1_760_000_000_000 }),
      knownEvidenceIds: ["ev_fin_01"],
      citedEvidenceIds: ["ev_fin_01", "ev_missing"],
    });
    expect(report.numericGroundingRatio).toBeLessThan(1);
    expect(report.ungroundedNumbers.length).toBeGreaterThan(0);
    expect(report.invalidEvidenceIds).toContain("ev_missing");
    expect(report.citationPrecision).toBe(0.5);
  });

  it("ignores years, quarter labels, and evidence ids", () => {
    const numbers = extractNumbers(
      "Pada Q3 2026 dan H1 2025, [ev_fin_01] menunjukkan 10%."
    );
    expect(numbers.some((token) => token.value === 2026)).toBe(false);
    expect(numbers.some((token) => token.value === 3)).toBe(false);
    expect(numbers.some((token) => token.value === 1)).toBe(false);
    expect(numbers.some((token) => token.value === 10)).toBe(true);
  });

  it("does not treat the first letter of a following word as a scale unit", () => {
    const numbers = extractNumbers("PER 11,85, tanpa rekomendasi.");
    expect(numbers).toHaveLength(1);
    expect(numbers[0].value).toBeCloseTo(11.85, 5);

    const scaled = extractNumbers("Laba Rp 1,76 T.");
    expect(scaled[0].value).toBeCloseTo(1.76e12, 0);
  });

  it("maps narrative numbers to matching evidence modules", () => {
    const citations = buildNumericCitations(
      "Laba bersih Rp 1,76 T dengan margin 13,4% dan PER 8,2x.",
      [
        {
          id: "ev_fin_01",
          module: "financials",
          summary: "Laba bersih Rp 1,76 T, margin 13,4%.",
          rawData: { netIncome: 1_760_000_000_000, netMarginPct: 13.4 },
        },
        {
          id: "ev_valuation_01",
          module: "valuation",
          summary: "PER 8,2x.",
          rawData: { pe: 8.2 },
        },
      ]
    );

    expect(citations.find((item) => item.raw === "Rp 1,76 T")?.evidenceIds).toEqual([
      "ev_fin_01",
    ]);
    expect(citations.find((item) => item.raw === "13,4%")?.evidenceIds).toEqual([
      "ev_fin_01",
    ]);
    expect(citations.find((item) => item.raw === "8,2")?.evidenceIds).toEqual([
      "ev_valuation_01",
    ]);
  });

  it("does not cite numbers that are absent from every evidence record", () => {
    const citations = buildNumericCitations("Laba bersih Rp 9,99 T.", [
      {
        id: "ev_fin_01",
        module: "financials",
        summary: "Laba bersih Rp 1,76 T.",
        rawData: { netIncome: 1_760_000_000_000 },
      },
    ]);
    expect(citations).toEqual([]);
  });

  it("skips incidental list and quarter numbers", () => {
    const citations = buildNumericCitations("Q1 2026 dan nomor 1.", [
      {
        id: "ev_fin_01",
        module: "financials",
        summary: "Tidak ada angka material.",
        rawData: { q1: 1 },
      },
    ]);
    expect(citations).toEqual([]);
  });
});
