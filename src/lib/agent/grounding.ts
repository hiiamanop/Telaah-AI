export interface GroundingReport {
  numericGroundingRatio: number;
  ungroundedNumbers: string[];
  citationPrecision: number;
  invalidEvidenceIds: string[];
  checkedAt: string;
}

interface NumericToken {
  raw: string;
  value: number;
}

const NUMBER_PATTERN =
  /(?:rp\s*)?(\d[\d.,]*)\s*(%|persen|triliun|miliar|juta|ribu|t|m|b)?/gi;

function scaleFor(unit: string | undefined): number {
  switch ((unit ?? "").toLowerCase()) {
    case "%":
    case "persen":
      return 1;
    case "triliun":
    case "t":
      return 1e12;
    case "miliar":
    case "m":
      return 1e9;
    case "juta":
      return 1e6;
    case "ribu":
      return 1e3;
    default:
      return 1;
  }
}

function parseNumber(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  let normalized = value;
  const hasDot = normalized.includes(".");
  const hasComma = normalized.includes(",");

  if (hasDot && hasComma) {
    // Indonesian: 1.234,56. English: 1,234.56.
    if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else if (hasComma) {
    const tail = normalized.split(",").pop() ?? "";
    normalized =
      tail.length === 3
        ? normalized.replace(/,/g, "")
        : normalized.replace(",", ".");
  } else if (hasDot) {
    const tail = normalized.split(".").pop() ?? "";
    if (tail.length === 3 && normalized.split(".").length > 1) {
      normalized = normalized.replace(/\./g, "");
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function isYear(value: number): boolean {
  return Number.isInteger(value) && value >= 1900 && value <= 2100;
}

export function extractNumbers(text: string): NumericToken[] {
  const tokens: NumericToken[] = [];
  const source = text.replace(
    /\b(?:ev|doc|theory)_[A-Za-z0-9_-]+\b/g,
    " "
  );
  let match: RegExpExecArray | null;
  while ((match = NUMBER_PATTERN.exec(source)) !== null) {
    const value = parseNumber(match[1]);
    if (value === null || isYear(value)) continue;
    const scaled = value * scaleFor(match[2]);
    if (!Number.isFinite(scaled) || scaled === 0) continue;
    tokens.push({ raw: match[0].trim(), value: scaled });
  }
  return tokens;
}

function approximatelyEqual(left: number, right: number): boolean {
  if (left === right) return true;
  const scale = Math.max(Math.abs(left), Math.abs(right), 1);
  return Math.abs(left - right) <= Math.max(0.01, scale * 0.02);
}

export function verifyGrounding(params: {
  answer: string;
  contextText: string;
  knownEvidenceIds: string[];
  citedEvidenceIds?: string[];
}): GroundingReport {
  const answerNumbers = extractNumbers(params.answer);
  const contextNumbers = extractNumbers(params.contextText).map(
    (token) => token.value
  );
  const ungroundedNumbers: string[] = [];
  let matched = 0;

  for (const token of answerNumbers) {
    const found = contextNumbers.some((candidate) =>
      approximatelyEqual(token.value, candidate)
    );
    if (found) matched += 1;
    else ungroundedNumbers.push(token.raw);
  }

  const known = new Set(
    params.knownEvidenceIds.map((id) => id.trim().toLowerCase()).filter(Boolean)
  );
  const cited = [
    ...new Set(
      (params.citedEvidenceIds ?? [])
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  const invalidEvidenceIds = cited.filter((id) => !known.has(id));
  const valid = cited.length - invalidEvidenceIds.length;

  return {
    numericGroundingRatio:
      answerNumbers.length === 0 ? 1 : matched / answerNumbers.length,
    ungroundedNumbers,
    citationPrecision: cited.length === 0 ? 1 : valid / cited.length,
    invalidEvidenceIds,
    checkedAt: new Date().toISOString(),
  };
}
