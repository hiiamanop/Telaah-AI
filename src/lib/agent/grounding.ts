import { numericGrounding } from "../eval/metrics";

export interface GroundingReport {
  numericGroundingRatio: number;
  ungroundedNumbers: string[];
  citedEvidenceIds: string[];
  invalidEvidenceIds: string[];
  citationPrecision: number;
  verifiedAt: string;
}

export interface GroundingInput {
  answer: string;
  contextText: string;
  evidenceIds: string[];
  citedEvidenceIds?: string[];
  claimEvidenceIds?: string[];
}

function uniqueIds(ids: string[] | undefined): string[] {
  return [
    ...new Set(
      (ids ?? [])
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
}

/**
 * Checks the generated answer against the exact context the model received.
 * It does not rewrite the answer; it reports what cannot be traced so the
 * caller can surface limitations and the evaluator can measure the gap.
 */
export function verifySynthesisGrounding(input: GroundingInput): GroundingReport {
  const numeric = numericGrounding(input.answer, input.contextText);
  const known = new Set(uniqueIds(input.evidenceIds));
  const cited = uniqueIds([
    ...(input.citedEvidenceIds ?? []),
    ...(input.claimEvidenceIds ?? []),
  ]);
  const valid = cited.filter((id) => known.has(id));
  const invalid = cited.filter((id) => !known.has(id));
  const citationPrecision =
    cited.length === 0 ? 1 : valid.length / cited.length;

  return {
    numericGroundingRatio: numeric.ratio,
    ungroundedNumbers: numeric.ungrounded,
    citedEvidenceIds: valid,
    invalidEvidenceIds: invalid,
    citationPrecision,
    verifiedAt: new Date().toISOString(),
  };
}

export function groundingLimitations(report: GroundingReport): string[] {
  const limitations: string[] = [];
  if (report.ungroundedNumbers.length > 0) {
    limitations.push(
      `Verifikasi angka: ${report.ungroundedNumbers
        .slice(0, 5)
        .join(", ")} tidak ditemukan di konteks bukti.`
    );
  }
  if (report.invalidEvidenceIds.length > 0) {
    limitations.push(
      `Sitasi bukti tidak dikenal: ${report.invalidEvidenceIds
        .slice(0, 5)
        .join(", ")}.`
    );
  }
  if (report.citedEvidenceIds.length === 0) {
    limitations.push(
      "Sintesis belum menyertakan sitasi bukti (evidence id); angka perlu ditelusuri manual."
    );
  }
  return limitations;
}
