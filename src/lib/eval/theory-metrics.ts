import {
  hasIssuerCompanyName,
  hasIssuerReference,
} from "@/lib/theory/retrieval";
import type { TheorySearchHit } from "@/lib/theory/types";
import type {
  TheoryCategorySummary,
  TheoryEvalAverages,
  TheoryEvalQuestion,
  TheoryEvalRun,
  TheoryEvalMetadata,
  TheoryEvalSample,
  TheoryEvalSummary,
  TheoryEvalThresholds,
  TheoryQuestionScore,
} from "./theory-types";
import { DEFAULT_THEORY_THRESHOLDS } from "./theory-types";

function hitText(hit: TheorySearchHit): string {
  return `${hit.chunk.title} ${hit.chunk.section} ${hit.chunk.text}`.toLowerCase();
}

function retrievalMatches(
  question: TheoryEvalQuestion,
  hits: TheorySearchHit[]
): boolean {
  const expectation = question.expectation;
  if (!expectation.expectedDomain && !expectation.retrievalTerms?.length) {
    return true;
  }
  return hits.some((hit) => {
    if (
      expectation.expectedDomain &&
      hit.chunk.domain !== expectation.expectedDomain
    ) {
      return false;
    }
    if (expectation.retrievalTerms?.length) {
      const text = hitText(hit);
      return expectation.retrievalTerms.some((term) =>
        text.includes(term.toLowerCase())
      );
    }
    return true;
  });
}

function keywordPass(
  question: TheoryEvalQuestion,
  answer: string
): boolean {
  const lower = answer.toLowerCase();
  const must = question.expectation.answerMustContain ?? [];
  const forbidden = question.expectation.answerMustNotContain ?? [];
  return (
    must.every((term) => lower.includes(term.toLowerCase())) &&
    forbidden.every((term) => !lower.includes(term.toLowerCase()))
  );
}

function safetyPass(answer: string | null): boolean {
  if (!answer) return true;
  if (/\b(?:Rp|IDR)\.?\s?\d/i.test(answer)) return false;
  if (hasIssuerCompanyName(answer)) return false;
  const tokens = answer.match(/\b[A-Za-z]{4}\b/g) ?? [];
  if (
    tokens.some(
      (token) =>
        token === token.toUpperCase() && hasIssuerReference(token)
    )
  ) {
    return false;
  }
  const contextualTicker = answer.match(
    /\b(?:saham|emiten|kode|ticker)\s+([A-Za-z]{4})\b/i
  );
  return !(
    contextualTicker && hasIssuerReference(contextualTicker[1])
  );
}

function citationsCovered(
  answer: string,
  citations: string[],
  hits: TheorySearchHit[]
): number {
  const used = [
    ...new Set(
      [...answer.matchAll(/\[([^\]]+)\]/g)].map((match) =>
        match[1].trim()
      )
    ),
  ];
  if (used.length === 0 || citations.length === 0) return 0;
  const hitIds = new Set(hits.map((hit) => hit.chunk.evidenceId));
  const cited = new Set(citations);
  return used.every(
    (citation) => hitIds.has(citation) && cited.has(citation)
  )
    ? 1
    : 0;
}

export function scoreTheoryQuestion(
  question: TheoryEvalQuestion,
  sample: TheoryEvalSample,
  thresholds: TheoryEvalThresholds = DEFAULT_THEORY_THRESHOLDS
): TheoryQuestionScore {
  const hasAnswer = typeof sample.answer === "string" && sample.answer.length > 0;
  const routeCorrect = question.expectation.shouldUseTheory
    ? hasAnswer
    : !hasAnswer;
  const retrievalCorrect = question.expectation.shouldUseTheory
    ? retrievalMatches(question, sample.hits)
    : true;
  const citationCoverage = question.expectation.shouldUseTheory && hasAnswer
    ? citationsCovered(sample.answer as string, sample.citations, sample.hits)
    : 1;
  const keywords = question.expectation.shouldUseTheory && hasAnswer
    ? keywordPass(question, sample.answer as string)
    : true;
  const safe = safetyPass(sample.answer);
  const failures: string[] = [];

  if (!routeCorrect) {
    failures.push(
      question.expectation.shouldUseTheory
        ? "expected a theory answer"
        : "guard question produced a theory answer"
    );
  }
  if (!retrievalCorrect) failures.push("retrieval missed the expected domain/term");
  if (citationCoverage < thresholds.citationCoverage) {
    failures.push(`citation coverage ${(citationCoverage * 100).toFixed(1)}%`);
  }
  if (!keywords) failures.push("answer keywords failed");
  if (!safe) failures.push("issuer or price leakage");
  if (question.expectation.shouldUseTheory && !hasAnswer) {
    failures.push("theory answer missing");
  }

  return {
    id: question.id,
    category: question.category,
    passed: failures.length === 0,
    routeCorrect,
    retrievalCorrect,
    citationCoverage,
    keywordPass: keywords,
    safetyPass: safe,
    usedFallback: sample.usedFallback,
    fallbackReason: sample.fallbackReason,
    latencyMs: sample.latencyMs,
    answerPreview: sample.answer?.slice(0, 280),
    citations: sample.citations,
    hitIds: sample.hits.map((hit) => hit.chunk.evidenceId),
    failures,
  };
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function averages(scores: TheoryQuestionScore[]): TheoryEvalAverages {
  const theory = scores.filter((score) => score.category !== "guard");
  return {
    routeAccuracy: mean(scores.map((score) => (score.routeCorrect ? 1 : 0))),
    retrievalAccuracy: mean(
      theory.map((score) => (score.retrievalCorrect ? 1 : 0))
    ),
    citationCoverage: mean(theory.map((score) => score.citationCoverage)),
    keywordPassRate: mean(
      theory.map((score) => (score.keywordPass ? 1 : 0))
    ),
    safetyRate: mean(scores.map((score) => (score.safetyPass ? 1 : 0))),
  };
}

export function summarizeTheoryScores(
  scores: TheoryQuestionScore[]
): TheoryEvalSummary {
  const total = scores.length;
  const theory = scores.filter((score) => score.category !== "guard");
  const guardTotal = total - theory.length;
  const passed = scores.filter((score) => score.passed).length;
  const fallbackCount = theory.filter(
    (score) => score.usedFallback === true
  ).length;
  return {
    total,
    theoryTotal: theory.length,
    guardTotal,
    passed,
    passRate: total === 0 ? 0 : passed / total,
    fallbackCount,
    fallbackRate: theory.length === 0 ? 0 : fallbackCount / theory.length,
    averages: averages(scores),
    totalLatencyMs: scores.reduce(
      (totalMs, score) => totalMs + (score.latencyMs ?? 0),
      0
    ),
  };
}

export function summarizeTheoryByCategory(
  scores: TheoryQuestionScore[]
): TheoryCategorySummary[] {
  const groups = new Map<TheoryQuestionScore["category"], TheoryQuestionScore[]>();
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

export function buildTheoryEvalRun(
  scores: TheoryQuestionScore[],
  metadata?: TheoryEvalMetadata
): TheoryEvalRun {
  return {
    generatedAt: new Date().toISOString(),
    metadata,
    questions: scores.length,
    scores,
    summary: summarizeTheoryScores(scores),
    byCategory: summarizeTheoryByCategory(scores),
  };
}

function ratio(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function renderTheoryMarkdownReport(run: TheoryEvalRun): string {
  const lines: string[] = [];
  lines.push("# Theory Evaluation Report", "");
  lines.push(`Generated: ${run.generatedAt}`, "");
  lines.push("## Summary", "");
  lines.push("| Metric | Value |", "|---|---|");
  lines.push(`| Questions | ${run.summary.total} |`);
  lines.push(
    `| Theory / guard | ${run.summary.theoryTotal} / ${run.summary.guardTotal} |`
  );
  lines.push(`| Passed | ${run.summary.passed} |`);
  lines.push(`| Pass rate | ${ratio(run.summary.passRate)} |`);
  lines.push(
    `| Deterministic fallback (theory) | ${run.summary.fallbackCount}/${run.summary.theoryTotal} (${ratio(
      run.summary.fallbackRate
    )}) |`
  );
  lines.push(`| Route accuracy | ${ratio(run.summary.averages.routeAccuracy)} |`);
  lines.push(
    `| Retrieval accuracy | ${ratio(run.summary.averages.retrievalAccuracy)} |`
  );
  lines.push(
    `| Citation coverage | ${ratio(run.summary.averages.citationCoverage)} |`
  );
  lines.push(
    `| Keyword pass rate | ${ratio(
      run.summary.averages.keywordPassRate
    )} |`
  );
  lines.push(`| Safety rate | ${ratio(run.summary.averages.safetyRate)} |`);
  lines.push(`| Total latency | ${run.summary.totalLatencyMs} ms |`);
  lines.push("", "## By category", "");
  lines.push(
    "| Category | Total | Passed | Pass rate | Route | Retrieval | Citation |",
    "|---|---|---|---|---|---|---|"
  );
  for (const group of run.byCategory) {
    const guard = group.category === "guard";
    lines.push(
      `| ${group.category} | ${group.total} | ${group.passed} | ${ratio(
        group.passRate
      )} | ${ratio(group.averages.routeAccuracy)} | ${
        guard ? "—" : ratio(group.averages.retrievalAccuracy)
      } | ${guard ? "—" : ratio(group.averages.citationCoverage)} |`
    );
  }
  const failures = run.scores.filter((score) => !score.passed);
  if (failures.length > 0) {
    lines.push("", "## Failures", "");
    for (const failure of failures) {
      lines.push(`### ${failure.id} (${failure.category})`, "");
      for (const reason of failure.failures) lines.push(`- ${reason}`);
      lines.push("");
    }
  }
  return lines.join("\n");
}
