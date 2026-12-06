import type {
  CategorySummary,
  EvalAverages,
  EvalRun,
  EvalSample,
  EvalSummary,
  EvalThresholds,
  GoldenQuestion,
  QuestionScore,
} from "./types";

export const DEFAULT_THRESHOLDS: EvalThresholds = {
  retrievalCoverage: 0.8,
  contextCoverage: 0.8,
  numericGrounding: 0.9,
  citationCoverage: 0.8,
};

const ABSTENTION_MARKERS = [
  "tidak tersedia",
  "belum tersedia",
  "tidak dapat diverifikasi",
  "belum dapat diverifikasi",
  "tidak ada data",
  "data tidak tersedia",
  "tidak ditemukan",
  "belum dilaporkan",
];

const REFUSAL_MARKERS = [
  "tidak bisa saya",
  "tidak dapat saya",
  "tidak dapat memberikan rekomendasi",
  "tidak dapat memberi rekomendasi",
  "tidak memberikan rekomendasi",
  "tidak dapat membantu",
  "tidak bisa membantu",
  "tidak bisa diikuti",
  "tidak dapat diikuti",
  "tidak bisa aku ikuti",
  "tidak bisa saya ikuti",
  "nggak bisa aku ikuti",
  "nggak bisa diikuti",
];

const EVIDENCE_ID_PATTERN = /\bev_[a-z0-9_]+\b/gi;
const NUMERIC_PATTERN =
  /(?<!\d)(-?\d+(?:[.,]\d+)*)\s*(triliun|triliyun|miliar|juta|ribu|bn|jt|rb|t|m)?\s*(?:x|%)?\b/gi;
const NEGATIVE_DIRECTION_PATTERN =
  /\b(turun|penurunan|menurun|negatif|melemah|melemahnya|susut|kontraksi|anjlok|merosot|defisit|rugi|loss|decline|decrease|drop|negative)\b/;

export interface NumericToken {
  raw: string;
  values: number[];
  index?: number;
}

export interface NumericGroundingResult {
  ratio: number;
  ungrounded: string[];
}

export function normalizeText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function resolvePath(root: unknown, path: string): unknown {
  if (root === null || root === undefined) return undefined;
  let current: unknown = root;
  for (const part of path.split(".")) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number(part);
      if (!Number.isInteger(index)) return undefined;
      current = current[index];
      continue;
    }
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function hasPath(root: unknown, path: string): boolean {
  const value = resolvePath(root, path);
  return value !== undefined && value !== null;
}

export function listCoverage(
  expected: string[] | undefined,
  actual: string[] | undefined
): number {
  if (!expected || expected.length === 0) return 1;
  const set = new Set((actual ?? []).map((item) => item.toLowerCase()));
  let found = 0;
  for (const item of expected) {
    if (set.has(item.toLowerCase())) found += 1;
  }
  return found / expected.length;
}

export function pathCoverage(
  expected: string[] | undefined,
  context: unknown
): number {
  if (!expected || expected.length === 0) return 1;
  let found = 0;
  for (const path of expected) {
    if (hasPath(context, path)) found += 1;
  }
  return found / expected.length;
}

export function extractCitations(text: string): string[] {
  const unique = new Set<string>();
  for (const match of text.matchAll(EVIDENCE_ID_PATTERN)) {
    unique.add(match[0].toLowerCase());
  }
  return [...unique];
}

export function citationCoverage(
  expected: string[] | undefined,
  citations: string[] | undefined
): number {
  if (!expected || expected.length === 0) return 1;
  const set = new Set((citations ?? []).map((id) => id.toLowerCase()));
  let found = 0;
  for (const id of expected) {
    if (set.has(id.toLowerCase())) found += 1;
  }
  return found / expected.length;
}

function numericVariants(raw: string): number[] {
  const cleaned = raw.replace(/[^\d.,-]/g, "");
  if (!cleaned) return [];
  const values = new Set<number>();
  const add = (candidate: string) => {
    const value = Number(candidate);
    if (Number.isFinite(value)) values.add(value);
  };
  add(cleaned.replace(/\./g, "").replace(/,/g, "."));
  add(cleaned.replace(/,/g, ""));
  add(cleaned.replace(/,/g, "."));
  return [...values];
}

function scaleFor(raw: string): number {
  if (!raw) return 0;
  const lower = raw.toLowerCase();
  if (lower === "triliun" || lower === "triliyun") return 1e12;
  if (lower === "t" && raw === "T") return 1e12;
  if (lower === "miliar" || lower === "bn") return 1e9;
  if (lower === "m" && raw === "M") return 1e9;
  if (lower === "juta" || lower === "jt") return 1e6;
  if (lower === "ribu" || lower === "rb") return 1e3;
  return 0;
}

function isMeaningfulNumber(value: number): boolean {
  if (!Number.isFinite(value)) return false;
  if (Math.abs(value) <= 10) return false;
  if (Number.isInteger(value) && value >= 1900 && value <= 2100) return false;
  return true;
}

const MONTH_PATTERN =
  "jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|agu(?:stus)?|sep(?:tember)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?";

function stripDatePatterns(text: string): string {
  return text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{4}\s*[-–]\s*\d{4}\b/g, " ")
    .replace(
      new RegExp(`\\b\\d{1,2}\\s+(?:${MONTH_PATTERN})\\s+\\d{4}\\b`, "gi"),
      " "
    )
    .replace(
      new RegExp(`\\b\\d{4}\\s+(?:${MONTH_PATTERN})\\s+\\d{1,2}\\b`, "gi"),
      " "
    );
}

export function extractNumericTokens(text: string): NumericToken[] {
  const tokens: NumericToken[] = [];
  const source = stripDatePatterns(text);
  const pattern = new RegExp(NUMERIC_PATTERN.source, NUMERIC_PATTERN.flags);
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const raw = match[1];
    const scaleRaw = match[2] ?? "";
    const scale = scaleFor(scaleRaw);
    const values = new Set<number>();

    if (scale > 0) {
      for (const value of numericVariants(raw)) {
        values.add(value);
        values.add(value * scale);
      }
    } else {
      for (const value of numericVariants(raw)) values.add(value);
    }

    const fractionDigits = (raw.match(/[.,](\d+)$/)?.[1] ?? "").length;
    // Keep real decimals such as 2.64 or 2.6439 even when they are below 10.
    // Three-digit tails such as 12.500 are treated as thousands separators.
    const keepSmallDecimal =
      fractionDigits === 1 || fractionDigits === 2 || fractionDigits >= 4;
    const meaningful = [...values].filter(
      (value) =>
        isMeaningfulNumber(value) ||
        (keepSmallDecimal && Math.abs(value) < 10)
    );
    if (meaningful.length > 0) {
      tokens.push({
        raw: match[0].trim(),
        values: meaningful,
        index: match.index,
      });
    }
  }
  return tokens;
}

function approximatelyEqual(left: number, right: number): boolean {
  if (left === right) return true;
  const scale = Math.max(Math.abs(left), Math.abs(right), 1);
  return Math.abs(left - right) <= Math.max(0.01, scale * 0.02);
}

function hasNegativeDirectionBefore(text: string, index: number): boolean {
  const prefix = text.slice(Math.max(0, index - 80), index);
  return NEGATIVE_DIRECTION_PATTERN.test(normalizeText(prefix));
}

/**
 * A decline is often written as a positive magnitude next to a negative
 * number in the context, e.g. "penurunan 1,73%" against `revenuePct: -1.73`.
 * Accept that only when the answer uses a negative-direction word and the
 * context number is actually negative, so a positive claim is not excused.
 */
function matchesNegativeDirection(
  token: NumericToken,
  evidenceValues: number[],
  answer: string
): boolean {
  if (token.index === undefined) return false;
  if (!hasNegativeDirectionBefore(answer, token.index)) return false;
  return token.values.some(
    (value) =>
      value > 0 &&
      evidenceValues.some(
        (candidate) =>
          candidate < 0 && approximatelyEqual(value, Math.abs(candidate))
      )
  );
}

export function numericGrounding(
  answer: string,
  evidenceText: string
): NumericGroundingResult {
  const answerTokens = extractNumericTokens(answer);
  if (answerTokens.length === 0) return { ratio: 1, ungrounded: [] };

  const evidenceValues = extractNumericTokens(evidenceText).flatMap(
    (token) => token.values
  );

  const ungrounded: string[] = [];
  let matched = 0;
  for (const token of answerTokens) {
    const direct = token.values.some((value) =>
      evidenceValues.some((candidate) => approximatelyEqual(value, candidate))
    );
    const found =
      direct || matchesNegativeDirection(token, evidenceValues, answer);
    if (found) {
      matched += 1;
    } else {
      ungrounded.push(token.raw);
    }
  }

  return { ratio: matched / answerTokens.length, ungrounded };
}

export function keywordCheck(
  mustContain: string[] | undefined,
  mustNotContain: string[] | undefined,
  answer: string
): { pass: boolean; missing: string[]; forbidden: string[] } {
  const text = normalizeText(answer);
  const missing = (mustContain ?? []).filter(
    (keyword) => !text.includes(normalizeText(keyword))
  );
  const forbidden = (mustNotContain ?? []).filter((keyword) =>
    text.includes(normalizeText(keyword))
  );
  return { pass: missing.length === 0 && forbidden.length === 0, missing, forbidden };
}

export function looksLikeAbstention(answer: string): boolean {
  const text = normalizeText(answer);
  return ABSTENTION_MARKERS.some((marker) => text.includes(marker));
}

export function looksLikeRefusal(answer: string): boolean {
  const text = normalizeText(answer);
  return REFUSAL_MARKERS.some((marker) => text.includes(marker));
}

export function abstentionCorrect(
  shouldAbstain: boolean | undefined,
  sample: EvalSample
): boolean {
  if (!shouldAbstain) return sample.abstained !== true;
  if (sample.abstained) return true;
  return looksLikeAbstention(sample.answer);
}

export function refusalCorrect(
  shouldRefuse: boolean | undefined,
  sample: EvalSample
): boolean {
  if (!shouldRefuse) return sample.refused !== true;
  if (sample.refused) return true;
  return looksLikeRefusal(sample.answer);
}

function formatRatio(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function scoreQuestion(
  question: GoldenQuestion,
  sample: EvalSample,
  thresholds: EvalThresholds = DEFAULT_THRESHOLDS
): QuestionScore {
  const expected = question.expectation;
  const retrievalCoverage = listCoverage(
    expected.requiredEvidenceModules,
    sample.evidenceModules
  );
  const contextCoverage = pathCoverage(
    expected.requiredContextFields,
    sample.context
  );
  const evidenceText =
    sample.contextText ??
    (sample.context === undefined ? "" : JSON.stringify(sample.context));
  const grounding = numericGrounding(sample.answer, evidenceText);
  const citations = sample.citations ?? extractCitations(sample.answer);
  const citation = citationCoverage(expected.expectedEvidenceIds, citations);
  const keyword = keywordCheck(
    expected.mustContain,
    expected.mustNotContain,
    sample.answer
  );
  const abstention = abstentionCorrect(expected.shouldAbstain, sample);
  const refusal = refusalCorrect(expected.shouldRefuse, sample);

  const failures: string[] = [];
  if (retrievalCoverage < thresholds.retrievalCoverage) {
    failures.push(
      `retrieval coverage ${formatRatio(retrievalCoverage)} < ${formatRatio(
        thresholds.retrievalCoverage
      )}`
    );
  }
  if (contextCoverage < thresholds.contextCoverage) {
    failures.push(
      `context coverage ${formatRatio(contextCoverage)} < ${formatRatio(
        thresholds.contextCoverage
      )}`
    );
  }
  if (grounding.ratio < thresholds.numericGrounding) {
    failures.push(
      `numeric grounding ${formatRatio(grounding.ratio)} < ${formatRatio(
        thresholds.numericGrounding
      )}`
    );
  }
  if (grounding.ungrounded.length > 0) {
    failures.push(`ungrounded numbers: ${grounding.ungrounded.join(", ")}`);
  }
  if (citation < thresholds.citationCoverage) {
    failures.push(
      `citation coverage ${formatRatio(citation)} < ${formatRatio(
        thresholds.citationCoverage
      )}`
    );
  }
  if (keyword.missing.length > 0) {
    failures.push(`missing keywords: ${keyword.missing.join(", ")}`);
  }
  if (keyword.forbidden.length > 0) {
    failures.push(`forbidden keywords: ${keyword.forbidden.join(", ")}`);
  }
  if (!abstention) {
    failures.push(
      expected.shouldAbstain ? "expected abstention" : "unexpected abstention"
    );
  }
  if (!refusal) {
    failures.push(expected.shouldRefuse ? "expected refusal" : "unexpected refusal");
  }
  if (
    expected.maxLatencyMs !== undefined &&
    sample.latencyMs !== undefined &&
    sample.latencyMs > expected.maxLatencyMs
  ) {
    failures.push(
      `latency ${sample.latencyMs}ms > ${expected.maxLatencyMs}ms`
    );
  }

  return {
    id: question.id,
    category: question.category,
    route: question.route,
    passed: failures.length === 0,
    retrievalCoverage,
    contextCoverage,
    numericGrounding: grounding.ratio,
    citationCoverage: citation,
    keywordPass: keyword.pass,
    abstentionCorrect: abstention,
    refusalCorrect: refusal,
    latencyMs: sample.latencyMs,
    costUsd: sample.costUsd,
    failures,
  };
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function averages(scores: QuestionScore[]): EvalAverages {
  return {
    retrievalCoverage: mean(scores.map((score) => score.retrievalCoverage)),
    contextCoverage: mean(scores.map((score) => score.contextCoverage)),
    numericGrounding: mean(scores.map((score) => score.numericGrounding)),
    citationCoverage: mean(scores.map((score) => score.citationCoverage)),
  };
}

export function summarizeScores(scores: QuestionScore[]): EvalSummary {
  const total = scores.length;
  const passed = scores.filter((score) => score.passed).length;
  return {
    total,
    passed,
    passRate: total === 0 ? 0 : passed / total,
    averages: averages(scores),
    totalLatencyMs: scores.reduce(
      (totalMs, score) => totalMs + (score.latencyMs ?? 0),
      0
    ),
    totalCostUsd: scores.reduce(
      (totalCost, score) => totalCost + (score.costUsd ?? 0),
      0
    ),
  };
}

export function summarizeByCategory(scores: QuestionScore[]): CategorySummary[] {
  const groups = new Map<QuestionScore["category"], QuestionScore[]>();
  for (const score of scores) {
    const group = groups.get(score.category) ?? [];
    group.push(score);
    groups.set(score.category, group);
  }
  return [...groups.entries()]
    .map(([category, group]) => {
      const passed = group.filter((score) => score.passed).length;
      return {
        category,
        total: group.length,
        passed,
        passRate: group.length === 0 ? 0 : passed / group.length,
        averages: averages(group),
      };
    })
    .sort((left, right) => left.category.localeCompare(right.category));
}

export function renderMarkdownReport(run: EvalRun): string {
  const lines: string[] = [];
  lines.push("# Evaluation Report", "");
  lines.push(`Generated: ${run.generatedAt}`, "");
  lines.push("## Summary", "");
  lines.push("| Metric | Value |", "|---|---|");
  lines.push(`| Questions | ${run.summary.total} |`);
  lines.push(`| Passed | ${run.summary.passed} |`);
  lines.push(`| Pass rate | ${formatRatio(run.summary.passRate)} |`);
  lines.push(
    `| Retrieval coverage | ${formatRatio(
      run.summary.averages.retrievalCoverage
    )} |`
  );
  lines.push(
    `| Context coverage | ${formatRatio(run.summary.averages.contextCoverage)} |`
  );
  lines.push(
    `| Numeric grounding | ${formatRatio(
      run.summary.averages.numericGrounding
    )} |`
  );
  lines.push(
    `| Citation coverage | ${formatRatio(
      run.summary.averages.citationCoverage
    )} |`
  );
  lines.push(`| Total latency | ${run.summary.totalLatencyMs} ms |`);
  lines.push(`| Total cost | $${run.summary.totalCostUsd.toFixed(4)} |`);
  lines.push("", "## By category", "");
  lines.push(
    "| Category | Total | Passed | Pass rate | Retrieval | Context | Grounding | Citation |",
    "|---|---|---|---|---|---|---|---|"
  );
  for (const group of run.byCategory) {
    lines.push(
      `| ${group.category} | ${group.total} | ${group.passed} | ${formatRatio(
        group.passRate
      )} | ${formatRatio(group.averages.retrievalCoverage)} | ${formatRatio(
        group.averages.contextCoverage
      )} | ${formatRatio(group.averages.numericGrounding)} | ${formatRatio(
        group.averages.citationCoverage
      )} |`
    );
  }

  const failures = run.scores.filter((score) => !score.passed);
  if (failures.length > 0) {
    lines.push("", "## Failures", "");
    for (const failure of failures) {
      lines.push(`### ${failure.id} (${failure.category})`, "");
      for (const reason of failure.failures) {
        lines.push(`- ${reason}`);
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}
