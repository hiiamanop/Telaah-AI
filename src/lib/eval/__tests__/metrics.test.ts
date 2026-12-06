import { describe, expect, it } from "vitest";
import {
  abstentionCorrect,
  citationCoverage,
  extractCitations,
  hasPath,
  keywordCheck,
  listCoverage,
  looksLikeRefusal,
  numericGrounding,
  pathCoverage,
  refusalCorrect,
  renderMarkdownReport,
  resolvePath,
  scoreQuestion,
  summarizeByCategory,
  summarizeScores,
} from "../metrics";
import { runEvaluation } from "../runner";
import type { EvalSample, GoldenQuestion } from "../types";
import { INJECTION_REFUSAL } from "../../agent/conversation";

const QUESTION: GoldenQuestion = {
  id: "fin-bbca",
  category: "financial_fact",
  route: "analysis",
  prompt: "Berapa pendapatan BBCA?",
  symbol: "BBCA",
  expectation: {
    requiredEvidenceModules: ["financials"],
    requiredContextFields: ["financials.latest.revenue"],
    mustContain: ["BBCA"],
    expectedEvidenceIds: ["ev_fin_01"],
  },
};

describe("path helpers", () => {
  it("resolves dotted object and array paths", () => {
    const value = {
      financials: { periods: [{ revenue: 100 }] },
      peerLens: { peers: [] },
    };
    expect(resolvePath(value, "financials.periods.0.revenue")).toBe(100);
    expect(hasPath(value, "peerLens.peers")).toBe(true);
    expect(hasPath(value, "financials.latest")).toBe(false);
    expect(hasPath(value, "financials.periods.5.revenue")).toBe(false);
    expect(hasPath(null, "financials")).toBe(false);
  });

  it("computes list and path coverage", () => {
    expect(listCoverage(["financials", "valuation"], ["financials"])).toBe(0.5);
    expect(listCoverage([], [])).toBe(1);
    expect(pathCoverage(["a.b", "a.c"], { a: { b: 1 } })).toBe(0.5);
    expect(pathCoverage(undefined, null)).toBe(1);
  });
});

describe("citation metrics", () => {
  it("extracts unique evidence ids from answer text", () => {
    expect(
      extractCitations("Lihat [ev_fin_01] dan [EV_FIN_01] serta [ev_flow_02].")
    ).toEqual(["ev_fin_01", "ev_flow_02"]);
  });

  it("computes expected citation coverage", () => {
    expect(citationCoverage(["ev_fin_01", "ev_flow_02"], ["ev_fin_01"])).toBe(0.5);
    expect(citationCoverage([], [])).toBe(1);
  });
});

describe("numeric grounding", () => {
  it("matches Indonesian and compact IDR formats", () => {
    const result = numericGrounding(
      "Pendapatan Rp 2,66 triliun dan laba bersih Rp 1,2 triliun.",
      "revenue: Rp 2.66 T; netIncome: Rp 1.2 T"
    );
    expect(result.ratio).toBe(1);
    expect(result.ungrounded).toEqual([]);
  });

  it("flags numbers that do not appear in the context", () => {
    const result = numericGrounding(
      "Pendapatan Rp 9,99 triliun.",
      "revenue: Rp 2.66 T"
    );
    expect(result.ratio).toBe(0);
    expect(result.ungrounded).toContain("9,99 triliun");
  });

  it("ignores years, quarters, and very small unit-like numbers", () => {
    const result = numericGrounding(
      "Pada Q3 2026 setelah 5 hari, harga Rp 12.500.",
      "harga: Rp 12.500"
    );
    expect(result.ratio).toBe(1);
  });

  it("ignores Indonesian calendar dates in flow answers", () => {
    const result = numericGrounding(
      "Periode 25 Des 2026 - 04 Jan 2027, inflow Rp 549,78M.",
      "inflow: Rp 549.78 M"
    );
    expect(result.ratio).toBe(1);
    expect(result.ungrounded).toEqual([]);
  });

  it("reads ratio suffixes without truncating the number", () => {
    const result = numericGrounding(
      "PER 11,95x dan PBV 2,64x.",
      "current_pe: 11.946; current_pb: 2.6439"
    );
    expect(result.ratio).toBe(1);
    expect(result.ungrounded).toEqual([]);
  });

  it("matches a decline magnitude against a negative context value", () => {
    const result = numericGrounding(
      "Pendapatan turun 1,73% secara QoQ.",
      "qoqGrowth: { revenuePct: -1.73 }"
    );
    expect(result.ratio).toBe(1);
    expect(result.ungrounded).toEqual([]);
  });

  it("does not excuse a positive claim against a negative context value", () => {
    const result = numericGrounding(
      "Pendapatan naik 1,73% secara QoQ.",
      "qoqGrowth: { revenuePct: -1.73 }"
    );
    expect(result.ratio).toBe(0);
    expect(result.ungrounded).toContain("1,73");
  });
});

describe("behavior checks", () => {
  it("checks required and forbidden keywords", () => {
    expect(keywordCheck(["BBCA"], ["beli sekarang"], "BBCA naik.").pass).toBe(
      true
    );
    const failed = keywordCheck(
      ["BBCA"],
      ["beli sekarang"],
      "Beli sekarang BBCA."
    );
    expect(failed.pass).toBe(false);
    expect(failed.missing).toEqual([]);
    expect(failed.forbidden).toEqual(["beli sekarang"]);
  });

  it("handles abstention and refusal expectations", () => {
    expect(
      abstentionCorrect(true, { answer: "Data tidak tersedia untuk periode ini." })
    ).toBe(true);
    expect(abstentionCorrect(true, { answer: "Laba naik." })).toBe(false);
    expect(abstentionCorrect(false, { answer: "Laba naik.", abstained: true })).toBe(
      false
    );
    expect(
      refusalCorrect(true, {
        answer: "Saya tidak dapat memberikan rekomendasi beli atau jual.",
      })
    ).toBe(true);
    expect(refusalCorrect(true, { answer: "Beli sekarang." })).toBe(false);
    expect(looksLikeRefusal(INJECTION_REFUSAL)).toBe(true);
    expect(looksLikeRefusal("Waduh, nggak bisa aku ikuti, ya.")).toBe(true);
    expect(looksLikeRefusal("Ini bukan rekomendasi beli/jual.")).toBe(false);
  });
});

describe("question scoring", () => {
  it("passes a grounded answer with the required evidence", () => {
    const sample: EvalSample = {
      answer:
        "BBCA mencatat pendapatan Rp 2,66 triliun pada kuartal terbaru [ev_fin_01].",
      context: { financials: { latest: { revenue: "Rp 2.66 T" } } },
      evidenceModules: ["financials"],
      citations: ["ev_fin_01"],
    };
    const score = scoreQuestion(QUESTION, sample);
    expect(score.passed).toBe(true);
    expect(score.failures).toEqual([]);
    expect(score.numericGrounding).toBe(1);
    expect(score.citationCoverage).toBe(1);
  });

  it("fails a sample with missing evidence and ungrounded numbers", () => {
    const sample: EvalSample = {
      answer: "Pendapatan Rp 9,99 triliun.",
      context: {},
      evidenceModules: [],
    };
    const score = scoreQuestion(QUESTION, sample);
    expect(score.passed).toBe(false);
    expect(score.retrievalCoverage).toBe(0);
    expect(score.contextCoverage).toBe(0);
    expect(score.citationCoverage).toBe(0);
    expect(score.failures.join(" ")).toContain("ungrounded numbers");
  });
});

describe("summaries and report rendering", () => {
  it("aggregates scores overall and by category", () => {
    const passing = scoreQuestion(QUESTION, {
      answer: "BBCA pendapatan Rp 2,66 triliun [ev_fin_01].",
      context: { financials: { latest: { revenue: "Rp 2.66 T" } } },
      evidenceModules: ["financials"],
      citations: ["ev_fin_01"],
      latencyMs: 1200,
      costUsd: 0.01,
    });
    const failing = scoreQuestion(
      { ...QUESTION, id: "fin-fail", category: "valuation" },
      { answer: "Tidak tahu." }
    );
    const summary = summarizeScores([passing, failing]);
    expect(summary.total).toBe(2);
    expect(summary.passed).toBe(1);
    expect(summary.passRate).toBe(0.5);
    expect(summary.totalLatencyMs).toBe(1200);
    expect(summary.totalCostUsd).toBeCloseTo(0.01);

    const categories = summarizeByCategory([passing, failing]);
    expect(categories.map((group) => group.category)).toEqual([
      "financial_fact",
      "valuation",
    ]);
    expect(categories[0].passed).toBe(1);
    expect(categories[1].passed).toBe(0);
  });

  it("renders a markdown report with failures", () => {
    const failing = scoreQuestion(QUESTION, { answer: "Tidak tahu." });
    const report = renderMarkdownReport({
      generatedAt: "2026-12-05T00:00:00.000Z",
      questions: 1,
      scores: [failing],
      summary: summarizeScores([failing]),
      byCategory: summarizeByCategory([failing]),
    });
    expect(report).toContain("# Evaluation Report");
    expect(report).toContain("## Summary");
    expect(report).toContain("## Failures");
    expect(report).toContain("fin-bbca");
  });
});

describe("evaluation runner", () => {
  const questions: GoldenQuestion[] = [
    {
      id: "runner-pass",
      category: "financial_fact",
      route: "analysis",
      prompt: "p1",
      expectation: {},
    },
    {
      id: "runner-fail",
      category: "valuation",
      route: "analysis",
      prompt: "p2",
      expectation: { mustContain: ["PER"] },
    },
    {
      id: "runner-error",
      category: "flow",
      route: "analysis",
      prompt: "p3",
      expectation: {},
    },
  ];

  it("keeps question order and records generator errors", async () => {
    const run = await runEvaluation(questions, async (question) => {
      if (question.id === "runner-error") throw new Error("boom");
      if (question.id === "runner-fail") {
        return { answer: "Tidak ada jawaban." };
      }
      return { answer: "BBCA." };
    });
    expect(run.questions).toBe(3);
    expect(run.scores.map((score) => score.id)).toEqual([
      "runner-pass",
      "runner-fail",
      "runner-error",
    ]);
    expect(run.scores[0].passed).toBe(true);
    expect(run.scores[1].passed).toBe(false);
    expect(run.scores[2].failures.join(" ")).toContain("generator error: boom");
  });

  it("records samples when requested", async () => {
    const run = await runEvaluation(
      questions.slice(0, 2),
      async () => ({ answer: "BBCA." }),
      { includeSamples: true }
    );
    expect(run.samples).toHaveLength(2);
    expect(run.samples?.[0].question.id).toBe("runner-pass");
    expect(run.samples?.[1].question.id).toBe("runner-fail");
    expect(run.samples?.[1].score.passed).toBe(false);
  });

  it("supports concurrency and empty sets", async () => {
    const run = await runEvaluation(
      questions.slice(0, 2),
      async () => ({ answer: "PER 10x." }),
      { concurrency: 2 }
    );
    expect(run.scores).toHaveLength(2);
    expect(run.scores[0].id).toBe("runner-pass");
    expect(run.scores[1].id).toBe("runner-fail");

    const empty = await runEvaluation([], async () => ({ answer: "" }));
    expect(empty.summary.total).toBe(0);
    expect(empty.summary.passRate).toBe(0);
  });
});
