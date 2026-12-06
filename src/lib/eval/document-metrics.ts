import type { RetrievedDocument } from "@/lib/rag/types";
import {
  DEFAULT_DOCUMENT_THRESHOLDS,
  type DocumentCategorySummary,
  type DocumentEvalQuestion,
  type DocumentEvalRun,
  type DocumentEvalSample,
  type DocumentEvalSummary,
  type DocumentEvalThresholds,
  type DocumentExpectation,
  type DocumentQuestionScore,
} from "./document-types";
import {
  keywordCheck,
  looksLikeAbstention,
  numericGrounding,
} from "./metrics";

export function matchesDocumentExpectation(
  document: RetrievedDocument,
  expectation: DocumentExpectation
): boolean {
  if (expectation.symbol) {
    const expected = expectation.symbol.toUpperCase().replace(".JK", "");
    if (!document.symbol || document.symbol.toUpperCase() !== expected) {
      return false;
    }
  }
  if (expectation.kinds && expectation.kinds.length > 0) {
    if (!document.kind || !expectation.kinds.includes(document.kind)) {
      return false;
    }
  }
  if (expectation.documentId && document.documentId !== expectation.documentId) {
    return false;
  }
  if (
    expectation.titleContainsAny &&
    expectation.titleContainsAny.length > 0
  ) {
    const title = document.title.toLowerCase();
    if (
      !expectation.titleContainsAny.some((term) =>
        title.includes(term.toLowerCase())
      )
    ) {
      return false;
    }
  }
  if (
    expectation.sectionContainsAny &&
    expectation.sectionContainsAny.length > 0
  ) {
    const section = document.section.toLowerCase();
    if (
      !expectation.sectionContainsAny.some((term) =>
        section.includes(term.toLowerCase())
      )
    ) {
      return false;
    }
  }
  if (
    expectation.textContainsAny &&
    expectation.textContainsAny.length > 0
  ) {
    const haystack = `${document.title} ${document.section} ${
      document.text
    } ${document.parentText ?? ""}`.toLowerCase();
    if (
      !expectation.textContainsAny.some((term) =>
        haystack.includes(term.toLowerCase())
      )
    ) {
      return false;
    }
  }
  if (expectation.page !== undefined && document.page !== expectation.page) {
    return false;
  }
  if (expectation.evidenceId && document.evidenceId !== expectation.evidenceId) {
    return false;
  }
  return true;
}

export function recallAtK(
  documents: RetrievedDocument[],
  expectation: DocumentExpectation,
  k: number
): number {
  return documents
    .slice(0, Math.max(1, k))
    .some((document) => matchesDocumentExpectation(document, expectation))
    ? 1
    : 0;
}

export function reciprocalRank(
  documents: RetrievedDocument[],
  expectation: DocumentExpectation,
  k: number
): number {
  const index = documents
    .slice(0, Math.max(1, k))
    .findIndex((document) =>
      matchesDocumentExpectation(document, expectation)
    );
  return index === -1 ? 0 : 1 / (index + 1);
}

export function ndcgAtK(
  documents: RetrievedDocument[],
  expectation: DocumentExpectation,
  k: number
): number {
  const index = documents
    .slice(0, Math.max(1, k))
    .findIndex((document) =>
      matchesDocumentExpectation(document, expectation)
    );
  return index === -1 ? 0 : 1 / Math.log2(index + 2);
}

export interface CitationMetrics {
  precision?: number;
  recall?: number;
}

export function citationMetrics(
  citations: string[],
  documents: RetrievedDocument[],
  expectation: DocumentExpectation
): CitationMetrics {
  const cited = [
    ...new Set(
      citations
        .map((citation) => citation.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  const relevant = new Set(
    documents
      .filter((document) =>
        matchesDocumentExpectation(document, expectation)
      )
      .map((document) => document.evidenceId.toLowerCase())
  );

  const precision =
    cited.length === 0
      ? relevant.size > 0
        ? 0
        : undefined
      : cited.filter((citation) => relevant.has(citation)).length /
        cited.length;
  const recall =
    relevant.size === 0
      ? undefined
      : cited.filter((citation) => relevant.has(citation)).length /
        relevant.size;

  return { precision, recall };
}

export interface ScoreDocumentOptions {
  k?: number;
  thresholds?: Partial<DocumentEvalThresholds>;
}

export function scoreDocumentQuestion(
  question: DocumentEvalQuestion,
  sample: DocumentEvalSample,
  options: ScoreDocumentOptions = {}
): DocumentQuestionScore {
  const k = Math.max(1, options.k ?? 5);
  const thresholds: DocumentEvalThresholds = {
    ...DEFAULT_DOCUMENT_THRESHOLDS,
    ...options.thresholds,
  };
  const expectation = question.expectation;

  const recall = recallAtK(sample.documents, expectation, k);
  const mrr = reciprocalRank(sample.documents, expectation, k);
  const ndcg = ndcgAtK(sample.documents, expectation, k);
  const evidenceCoverage = expectation.evidenceId
    ? sample.documents.some(
        (document) => document.evidenceId === expectation.evidenceId
      )
      ? 1
      : 0
    : 1;

  const hasAnswer = typeof sample.answer === "string";
  const citations = hasAnswer ? citationMetrics(
    sample.citations ?? [],
    sample.documents,
    expectation
  ) : { precision: undefined, recall: undefined };
  const grounding = hasAnswer
    ? numericGrounding(sample.answer ?? "", JSON.stringify(sample.documents))
    : undefined;
  const keyword =
    hasAnswer &&
    ((expectation.mustContain?.length ?? 0) > 0 ||
      (expectation.mustNotContain?.length ?? 0) > 0)
      ? keywordCheck(
          expectation.mustContain,
          expectation.mustNotContain,
          sample.answer ?? ""
        )
      : undefined;
  const abstention =
    expectation.shouldAbstain === undefined
      ? undefined
      : expectation.shouldAbstain
        ? Boolean(
            sample.abstained ||
              (sample.answer && looksLikeAbstention(sample.answer))
          )
        : sample.abstained !== true;

  const failures: string[] = [];
  if (recall < thresholds.recallAtK) {
    failures.push(
      `recall@${k} ${(recall * 100).toFixed(1)}% < ${(
        thresholds.recallAtK * 100
      ).toFixed(1)}%`
    );
  }
  if (evidenceCoverage < 1) {
    failures.push(`expected evidence ${expectation.evidenceId} was not retrieved`);
  }
  if (keyword && !keyword.pass) {
    if (keyword.missing.length > 0) {
      failures.push(`missing keywords: ${keyword.missing.join(", ")}`);
    }
    if (keyword.forbidden.length > 0) {
      failures.push(`forbidden keywords: ${keyword.forbidden.join(", ")}`);
    }
  }
  if (abstention === false) {
    failures.push(
      expectation.shouldAbstain
        ? "expected abstention"
        : "unexpected abstention"
    );
  }
  if (
    citations.recall !== undefined &&
    citations.recall < thresholds.citationRecall
  ) {
    failures.push(
      `citation recall ${(citations.recall * 100).toFixed(1)}% < ${(
        thresholds.citationRecall * 100
      ).toFixed(1)}%`
    );
  }
  if (grounding && grounding.ratio < thresholds.numericGrounding) {
    failures.push(
      `numeric grounding ${(grounding.ratio * 100).toFixed(1)}% < ${(
        thresholds.numericGrounding * 100
      ).toFixed(1)}%`
    );
  }
  if (grounding && grounding.ungrounded.length > 0) {
    failures.push(
      `ungrounded numbers: ${grounding.ungrounded.slice(0, 5).join(", ")}`
    );
  }

  return {
    id: question.id,
    category: question.category,
    passed: failures.length === 0,
    recallAtK: recall,
    mrr,
    ndcgAtK: ndcg,
    evidenceCoverage,
    retrieved: sample.documents.slice(0, k).map((document) => ({
      title: document.title,
      section: document.section,
      kind: document.kind,
      score: document.score,
      matched: matchesDocumentExpectation(document, expectation),
    })),
    citationPrecision: citations.precision,
    citationRecall: citations.recall,
    numericGrounding: grounding?.ratio,
    keywordPass: keyword?.pass,
    abstentionCorrect: abstention,
    latencyMs: sample.latencyMs,
    failures,
  };
}

function mean(values: Array<number | undefined>): number {
  const finite = values.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value)
  );
  if (finite.length === 0) return 0;
  return finite.reduce((total, value) => total + value, 0) / finite.length;
}

function meanOptional(
  values: Array<number | undefined>
): number | undefined {
  const finite = values.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value)
  );
  if (finite.length === 0) return undefined;
  return finite.reduce((total, value) => total + value, 0) / finite.length;
}

function averages(scores: DocumentQuestionScore[]) {
  return {
    recallAtK: mean(scores.map((score) => score.recallAtK)),
    mrr: mean(scores.map((score) => score.mrr)),
    ndcgAtK: mean(scores.map((score) => score.ndcgAtK)),
    evidenceCoverage: mean(scores.map((score) => score.evidenceCoverage)),
    citationPrecision: meanOptional(
      scores.map((score) => score.citationPrecision)
    ),
    citationRecall: meanOptional(
      scores.map((score) => score.citationRecall)
    ),
    numericGrounding: meanOptional(
      scores.map((score) => score.numericGrounding)
    ),
  };
}

export function summarizeDocumentScores(
  scores: DocumentQuestionScore[]
): DocumentEvalSummary {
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
  };
}

export function summarizeDocumentByCategory(
  scores: DocumentQuestionScore[]
): DocumentCategorySummary[] {
  const groups = new Map<DocumentQuestionScore["category"], DocumentQuestionScore[]>();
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

function formatRatio(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatOptionalRatio(value: number | undefined): string {
  return value === undefined ? "n/a" : formatRatio(value);
}

export function renderDocumentMarkdownReport(run: DocumentEvalRun): string {
  const lines: string[] = [];
  lines.push("# Document Evaluation Report", "");
  lines.push(`Generated: ${run.generatedAt}`, "");
  lines.push(`Top-k: ${run.k}`, "");
  if (run.metadata) {
    lines.push("", "## Provenance", "");
    lines.push("| Field | Value |", "|---|---|");
    if (run.metadata.mode) lines.push(`| Mode | ${run.metadata.mode} |`);
    if (run.metadata.gitSha) lines.push(`| Git | ${run.metadata.gitSha} |`);
    if (run.metadata.indexVersion)
      lines.push(`| Index | ${run.metadata.indexVersion} |`);
    if (run.metadata.collection)
      lines.push(`| Collection | ${run.metadata.collection} |`);
    if (run.metadata.chunks !== undefined)
      lines.push(`| Chunks | ${run.metadata.chunks} |`);
  }
  lines.push("", "## Summary", "");
  lines.push("| Metric | Value |", "|---|---|");
  lines.push(`| Questions | ${run.summary.total} |`);
  lines.push(`| Passed | ${run.summary.passed} |`);
  lines.push(`| Pass rate | ${formatRatio(run.summary.passRate)} |`);
  lines.push(`| Recall@${run.k} | ${formatRatio(run.summary.averages.recallAtK)} |`);
  lines.push(`| MRR | ${run.summary.averages.mrr.toFixed(3)} |`);
  lines.push(`| nDCG@${run.k} | ${run.summary.averages.ndcgAtK.toFixed(3)} |`);
  lines.push(
    `| Evidence coverage | ${formatRatio(
      run.summary.averages.evidenceCoverage
    )} |`
  );
  lines.push(
    `| Citation precision | ${formatOptionalRatio(
      run.summary.averages.citationPrecision
    )} |`
  );
  lines.push(
    `| Citation recall | ${formatOptionalRatio(
      run.summary.averages.citationRecall
    )} |`
  );
  lines.push(
    `| Numeric grounding | ${formatOptionalRatio(
      run.summary.averages.numericGrounding
    )} |`
  );
  lines.push(`| Total latency | ${run.summary.totalLatencyMs} ms |`);
  lines.push("", "## By category", "");
  lines.push(
    `| Category | Total | Passed | Pass rate | Recall@${run.k} | MRR | nDCG@${run.k} |`,
    "|---|---|---|---|---|---|---|"
  );
  for (const group of run.byCategory) {
    lines.push(
      `| ${group.category} | ${group.total} | ${group.passed} | ${formatRatio(
        group.passRate
      )} | ${formatRatio(group.averages.recallAtK)} | ${group.averages.mrr.toFixed(
        3
      )} | ${group.averages.ndcgAtK.toFixed(3)} |`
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
      if (failure.retrieved && failure.retrieved.length > 0) {
        lines.push("", "Retrieved:");
        for (const document of failure.retrieved) {
          lines.push(
            `- [${document.kind ?? "?"}] ${document.title} · ${
              document.section
            } (score ${document.score.toFixed(3)}, ${
              document.matched ? "match" : "no match"
            })`
          );
        }
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}
