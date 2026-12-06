import { describe, expect, it } from "vitest";
import {
  citationMetrics,
  matchesDocumentExpectation,
  ndcgAtK,
  reciprocalRank,
  recallAtK,
  renderDocumentMarkdownReport,
  scoreDocumentQuestion,
  summarizeDocumentByCategory,
  summarizeDocumentScores,
} from "../document-metrics";
import { runDocumentEvaluation } from "../document-runner";
import { createFixtureDocumentGenerator } from "../document-fixtures";
import { DOCUMENT_GOLDEN_SET } from "../document-golden-set";
import type {
  DocumentEvalQuestion,
  DocumentEvalRun,
} from "../document-types";
import type { RetrievedDocument } from "@/lib/rag/types";

function makeDocument(
  overrides: Partial<RetrievedDocument> = {}
): RetrievedDocument {
  return {
    evidenceId: "doc_aaa111bbb222",
    documentId: "idx:doc-1",
    chunkId: "chunk-1",
    symbol: "BBCA",
    kind: "filing",
    title: "Laporan Keuangan 9M 2026",
    section: "Manajemen Risiko",
    page: 12,
    sourceUrl: "https://www.idx.co.id/a.pdf",
    publishedAt: "2026-10-30T00:00:00.000Z",
    text: "Risiko likuiditas meningkat karena jatuh tempo utang.",
    score: 1,
    ...overrides,
  };
}

const QUESTION: DocumentEvalQuestion = {
  id: "doc-risk",
  category: "risk",
  prompt: "Apa risiko utama BBCA?",
  symbol: "BBCA",
  expectation: {
    symbol: "BBCA",
    kinds: ["filing"],
    sectionContainsAny: ["risiko"],
  },
};

describe("document expectation matching", () => {
  it("matches symbol, kind, section, page, and evidence id", () => {
    const document = makeDocument();
    expect(
      matchesDocumentExpectation(document, {
        symbol: "bbca",
        kinds: ["filing"],
        sectionContainsAny: ["risiko", "lain"],
        page: 12,
        evidenceId: "doc_aaa111bbb222",
      })
    ).toBe(true);
    expect(
      matchesDocumentExpectation(document, { symbol: "BBRI" })
    ).toBe(false);
    expect(
      matchesDocumentExpectation(document, { kinds: ["news"] })
    ).toBe(false);
    expect(
      matchesDocumentExpectation(document, { page: 99 })
    ).toBe(false);
  });
});

describe("document retrieval metrics", () => {
  it("computes recall, MRR, and nDCG at k", () => {
    const relevant = makeDocument();
    const irrelevant = makeDocument({
      evidenceId: "doc_other",
      section: "Ikhtisar",
      text: "Pendapatan tumbuh.",
    });
    expect(recallAtK([irrelevant, relevant], QUESTION.expectation, 5)).toBe(1);
    expect(reciprocalRank([irrelevant, relevant], QUESTION.expectation, 5)).toBe(
      0.5
    );
    expect(ndcgAtK([irrelevant, relevant], QUESTION.expectation, 5)).toBeCloseTo(
      1 / Math.log2(3)
    );
    expect(recallAtK([irrelevant], QUESTION.expectation, 5)).toBe(0);
    expect(reciprocalRank([irrelevant], QUESTION.expectation, 5)).toBe(0);
    expect(ndcgAtK([irrelevant], QUESTION.expectation, 5)).toBe(0);
  });
});

describe("citation metrics", () => {
  it("computes precision and recall against relevant documents", () => {
    const relevant = makeDocument();
    const other = makeDocument({ evidenceId: "doc_other", section: "Ikhtisar" });
    expect(
      citationMetrics([relevant.evidenceId], [relevant, other], QUESTION.expectation)
    ).toEqual({ precision: 1, recall: 1 });
    expect(
      citationMetrics([other.evidenceId], [relevant, other], QUESTION.expectation)
    ).toEqual({ precision: 0, recall: 0 });
    expect(
      citationMetrics([], [relevant, other], QUESTION.expectation)
    ).toEqual({ precision: 0, recall: 0 });
  });
});

describe("document question scoring", () => {
  it("passes when the expected document is retrieved", () => {
    const score = scoreDocumentQuestion(QUESTION, {
      documents: [makeDocument()],
    });
    expect(score.passed).toBe(true);
    expect(score.failures).toEqual([]);
    expect(score.recallAtK).toBe(1);
  });

  it("fails when the expected document is missing", () => {
    const score = scoreDocumentQuestion(QUESTION, {
      documents: [makeDocument({ section: "Ikhtisar" })],
    });
    expect(score.passed).toBe(false);
    expect(score.failures.join(" ")).toContain("recall@5");
  });

  it("checks numeric grounding when an answer is supplied", () => {
    const document = makeDocument({ text: "Laba Rp 2,66 triliun." });
    const score = scoreDocumentQuestion(QUESTION, {
      documents: [document],
      answer: "Laba Rp 9,99 triliun.",
      citations: [document.evidenceId],
    });
    expect(score.numericGrounding).toBe(0);
    expect(score.failures.join(" ")).toContain("numeric grounding");
  });
});

describe("document evaluation summaries", () => {
  it("aggregates overall and by category", () => {
    const pass = scoreDocumentQuestion(QUESTION, {
      documents: [makeDocument()],
      latencyMs: 100,
    });
    const fail = scoreDocumentQuestion(
      { ...QUESTION, id: "doc-fail", category: "news" },
      { documents: [] }
    );
    const summary = summarizeDocumentScores([pass, fail]);
    expect(summary.total).toBe(2);
    expect(summary.passed).toBe(1);
    expect(summary.passRate).toBe(0.5);
    expect(summary.totalLatencyMs).toBe(100);

    const categories = summarizeDocumentByCategory([pass, fail]);
    expect(categories.map((group) => group.category)).toEqual([
      "news",
      "risk",
    ]);
  });

  it("records retrieved summaries and marks unmeasured metrics", () => {
    const relevant = makeDocument();
    const irrelevant = makeDocument({
      evidenceId: "doc_other",
      section: "Ikhtisar",
      text: "Pendapatan tumbuh.",
    });
    const score = scoreDocumentQuestion(
      { ...QUESTION, id: "doc-risk-2" },
      { documents: [irrelevant] }
    );
    expect(score.retrieved?.[0]).toMatchObject({
      section: "Ikhtisar",
      matched: false,
    });

    const run: DocumentEvalRun = {
      generatedAt: "2026-12-05T00:00:00.000Z",
      metadata: { mode: "live", chunks: 5871 },
      questions: 1,
      k: 5,
      scores: [score],
      summary: summarizeDocumentScores([score]),
      byCategory: summarizeDocumentByCategory([score]),
    };
    const report = renderDocumentMarkdownReport(run);
    expect(report).toContain("## Provenance");
    expect(report).toContain("| Chunks | 5871 |");
    expect(report).toContain("| Citation precision | n/a |");
    expect(report).toContain("Retrieved:");
    expect(report).toContain("no match");
  });

  it("renders a markdown report with failures", () => {
    const fail = scoreDocumentQuestion(QUESTION, { documents: [] });
    const run: DocumentEvalRun = {
      generatedAt: "2026-12-05T00:00:00.000Z",
      questions: 1,
      k: 5,
      scores: [fail],
      summary: summarizeDocumentScores([fail]),
      byCategory: summarizeDocumentByCategory([fail]),
    };
    const report = renderDocumentMarkdownReport(run);
    expect(report).toContain("# Document Evaluation Report");
    expect(report).toContain("Recall@5");
    expect(report).toContain("## Failures");
    expect(report).toContain("doc-risk");
  });
});

describe("document golden set", () => {
  it("has unique measurable questions", () => {
    expect(DOCUMENT_GOLDEN_SET.length).toBeGreaterThanOrEqual(10);
    expect(new Set(DOCUMENT_GOLDEN_SET.map((q) => q.id)).size).toBe(
      DOCUMENT_GOLDEN_SET.length
    );
    expect(new Set(DOCUMENT_GOLDEN_SET.map((q) => q.prompt)).size).toBe(
      DOCUMENT_GOLDEN_SET.length
    );
    for (const question of DOCUMENT_GOLDEN_SET) {
      expect(question.symbol, question.id).toBeDefined();
      const expectation = question.expectation;
      const measurable =
        (expectation.sectionContainsAny?.length ?? 0) > 0 ||
        (expectation.textContainsAny?.length ?? 0) > 0 ||
        (expectation.titleContainsAny?.length ?? 0) > 0 ||
        Boolean(expectation.documentId) ||
        Boolean(expectation.evidenceId) ||
        expectation.shouldAbstain === true;
      expect(measurable, question.id).toBe(true);
    }
  });
});

describe("fixture document evaluation", () => {
  it("runs the full retrieval evaluation against the fixture index", async () => {
    const run = await runDocumentEvaluation(
      DOCUMENT_GOLDEN_SET,
      createFixtureDocumentGenerator(),
      { k: 5 }
    );
    expect(run.questions).toBe(DOCUMENT_GOLDEN_SET.length);
    expect(run.scores).toHaveLength(DOCUMENT_GOLDEN_SET.length);
    expect(run.summary.passRate).toBe(1);
    expect(run.summary.averages.recallAtK).toBe(1);
  });

  it("records generator errors as failures", async () => {
    const run = await runDocumentEvaluation(
      [QUESTION],
      async () => {
        throw new Error("index down");
      },
      { k: 5 }
    );
    expect(run.scores[0].passed).toBe(false);
    expect(run.scores[0].failures.join(" ")).toContain("generator error: index down");
  });
});
