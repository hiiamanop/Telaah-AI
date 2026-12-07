import { describe, expect, it } from "vitest";
import { extractNumbers, verifyGrounding } from "../grounding";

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

  it("ignores years and evidence ids", () => {
    const numbers = extractNumbers("Pada 2026, [ev_fin_01] menunjukkan 10%.");
    expect(numbers.some((token) => token.value === 2026)).toBe(false);
    expect(numbers.some((token) => token.value === 10)).toBe(true);
  });
});
