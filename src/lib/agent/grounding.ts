export interface GroundingReport {
  numericGroundingRatio: number;
  ungroundedNumbers: string[];
  citationPrecision: number;
  invalidEvidenceIds: string[];
  checkedAt: string;
}

export interface NumericToken {
  raw: string;
  value: number;
  start: number;
  end: number;
}

export interface NumericCitation {
  raw: string;
  value: number;
  evidenceIds: string[];
  modules: string[];
}

export interface CitationEvidence {
  id: string;
  module?: string;
  summary?: string;
  rawData?: unknown;
}

const NUMBER_PATTERN =
  /(?:rp\s*)?(\d[\d.,]*)(?:\s*(%)|\s*(persen|triliun|miliar|juta|ribu)\b|\s*([tmb])(?![A-Za-z]))?/gi;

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

export function extractNumberSpans(text: string): NumericToken[] {
  const tokens: NumericToken[] = [];
  // Preserve offsets while hiding evidence ids from the number matcher.
  const source = text.replace(
    /\b(?:ev|doc|theory)_[A-Za-z0-9_-]+\b/g,
    (id) => " ".repeat(id.length)
  );
  const pattern = new RegExp(NUMBER_PATTERN.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const numericRaw = match[1].replace(/[.,]+$/, "");
    const value = parseNumber(numericRaw);
    if (value === null || isYear(value)) continue;
    const unit = match[2] || match[3] || match[4];
    const scaled = value * scaleFor(unit);
    if (!Number.isFinite(scaled) || scaled === 0) continue;

    const matchedText = match[0];
    const leading = matchedText.length - matchedText.trimStart().length;
    const trailing = matchedText.length - matchedText.trimEnd().length;
    const trimmedRaw = matchedText.slice(leading, matchedText.length - trailing);
    const trailingPunctuation = trimmedRaw.match(/[.,]+$/)?.[0].length ?? 0;
    const raw = trimmedRaw.slice(0, trimmedRaw.length - trailingPunctuation);
    if (!raw) continue;

    const previous = source[match.index + leading - 1]?.toLowerCase();
    if ((previous === "q" || previous === "h") && value <= 4) {
      // Quarter/half labels such as Q3 or H1 are period markers, not facts.
      continue;
    }

    tokens.push({
      raw,
      value: scaled,
      start: match.index + leading,
      end: match.index + matchedText.length - trailing - trailingPunctuation,
    });
  }
  return tokens;
}

export function extractNumbers(text: string): NumericToken[] {
  return extractNumberSpans(text);
}

function safeStringify(value: unknown): string {
  if (value === undefined || value === null) return "";
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

function isCitableToken(token: NumericToken): boolean {
  if (token.value >= 1000) return true;
  // Decimals, percentages, currency, and scaled units are material enough to
  // cite. This skips incidental single digits such as "Q1" or list numbers.
  return (
    /[.,]/.test(token.raw) ||
    /\brp\b/i.test(token.raw) ||
    /%|persen|triliun|miliar|juta|ribu/i.test(token.raw) ||
    /(?:^|\s)(?:t|m|b)$/i.test(token.raw)
  );
}

/**
 * Map numbers in a narrative to the evidence records that contain the same
 * value. Exact textual matches win over numeric matches to reduce false
 * citations when several modules report the same figure.
 */
export function buildNumericCitations(
  answer: string,
  evidenceRecords: CitationEvidence[]
): NumericCitation[] {
  if (!answer || evidenceRecords.length === 0) return [];

  const records = evidenceRecords
    .filter((record) => record.id)
    .map((record) => {
      const text = `${record.summary ?? ""} ${safeStringify(record.rawData)}`;
      return {
        id: record.id,
        module: record.module ?? "unknown",
        text,
        lowerText: text.toLowerCase(),
        tokens: extractNumbers(text),
      };
    });

  const citations: NumericCitation[] = [];
  const seen = new Set<string>();

  for (const token of extractNumbers(answer)) {
    if (!isCitableToken(token)) continue;

    let matches = records
      .map((record) => {
        const exact = record.lowerText.includes(token.raw.toLowerCase());
        const valueMatch = record.tokens.some((candidate) =>
          approximatelyEqual(candidate.value, token.value)
        );
        return { ...record, exact, valueMatch };
      })
      .filter((record) => record.exact || record.valueMatch);

    if (matches.length === 0) continue;

    const exactMatches = matches.filter((record) => record.exact);
    if (exactMatches.length > 0) matches = exactMatches;

    const evidenceIds = [...new Set(matches.map((record) => record.id))].slice(0, 3);
    if (evidenceIds.length === 0) continue;

    const dedupeKey = `${token.raw.toLowerCase()}|${token.value}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    citations.push({
      raw: token.raw,
      value: token.value,
      evidenceIds,
      modules: [...new Set(matches.map((record) => record.module))],
    });
  }

  return citations;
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
