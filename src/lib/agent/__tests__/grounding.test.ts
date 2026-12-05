import { describe, expect, it } from "vitest";
import {
  groundingLimitations,
  verifySynthesisGrounding,
} from "../grounding";

describe("synthesis grounding", () => {
  it("accepts numbers and citations that exist in the context", () => {
    const report = verifySynthesisGrounding({
      answer:
        "Pendapatan BBCA Rp 2,66 triliun dengan laba Rp 1,2 triliun.",
      contextText:
        '{"financials":{"latest":{"revenue":"Rp 2.66 T","netIncome":"Rp 1.2 T"}}}',
      evidenceIds: ["ev_fin_01", "ev_tech_01"],
      citedEvidenceIds: ["ev_fin_01"],
      claimEvidenceIds: ["EV_FIN_01"],
    });
    expect(report.numericGroundingRatio).toBe(1);
    expect(report.ungroundedNumbers).toEqual([]);
    expect(report.citedEvidenceIds).toEqual(["ev_fin_01"]);
    expect(report.invalidEvidenceIds).toEqual([]);
    expect(report.citationPrecision).toBe(1);
    expect(groundingLimitations(report)).toEqual([]);
  });

  it("flags ungrounded numbers and unknown citations", () => {
    const report = verifySynthesisGrounding({
      answer: "Pendapatan Rp 9,99 triliun [ev_missing_01].",
      contextText: '{"revenue":"Rp 2.66 T"}',
      evidenceIds: ["ev_fin_01"],
      citedEvidenceIds: ["ev_missing_01"],
    });
    expect(report.numericGroundingRatio).toBe(0);
    expect(report.ungroundedNumbers).toContain("9,99 triliun");
    expect(report.citedEvidenceIds).toEqual([]);
    expect(report.invalidEvidenceIds).toEqual(["ev_missing_01"]);
    expect(report.citationPrecision).toBe(0);

    const limitations = groundingLimitations(report).join(" ");
    expect(limitations).toContain("Verifikasi angka");
    expect(limitations).toContain("Sitasi bukti tidak dikenal");
  });

  it("flags a synthesis without citations", () => {
    const report = verifySynthesisGrounding({
      answer: "Pendapatan Rp 2,66 triliun.",
      contextText: '{"revenue":"Rp 2.66 T"}',
      evidenceIds: ["ev_fin_01"],
    });
    expect(report.citedEvidenceIds).toEqual([]);
    expect(report.citationPrecision).toBe(1);
    expect(groundingLimitations(report).join(" ")).toContain(
      "belum menyertakan sitasi bukti"
    );
  });
});
