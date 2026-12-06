import { describe, expect, it } from "vitest";
import { THEORY_GOLDEN_SET } from "../theory-golden-set";
import {
  scoreTheoryQuestion,
  summarizeTheoryScores,
} from "../theory-metrics";
import { runTheoryEvaluation } from "../theory-runner";
import type { TheoryEvalQuestion, TheoryEvalSample } from "../theory-types";
import type { TheoryChunk } from "@/lib/theory/types";

function chunk(overrides: Partial<TheoryChunk> = {}): TheoryChunk {
  return {
    id: "chunk-1",
    evidenceId: "theory_test",
    documentId: "fundamental-valuation",
    domain: "fundamental",
    topic: "valuation",
    title: "Kerangka valuasi",
    section: "PER",
    text: "Price-to-earnings membandingkan harga dengan laba per saham.",
    source: "test",
    version: "theory-v1",
    language: "id",
    contentHash: "hash",
    ordinal: 0,
    ...overrides,
  };
}

function question(overrides: Partial<TheoryEvalQuestion> = {}): TheoryEvalQuestion {
  return {
    id: "q1",
    category: "fundamental",
    prompt: "Apa itu PER?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["price-to-earnings"],
      answerMustContain: ["price-to-earnings"],
    },
    ...overrides,
  };
}

function sample(overrides: Partial<TheoryEvalSample> = {}): TheoryEvalSample {
  return {
    answer: "PER adalah price-to-earnings. [theory_test]",
    citations: ["theory_test"],
    hits: [{ chunk: chunk(), score: 0.9 }],
    ...overrides,
  };
}

describe("theory golden set", () => {
  it("has unique ids and guard questions without a domain", () => {
    const ids = THEORY_GOLDEN_SET.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of THEORY_GOLDEN_SET) {
      if (item.category === "guard") {
        expect(item.expectation.shouldUseTheory).toBe(false);
      } else {
        expect(item.expectation.shouldUseTheory).toBe(true);
      }
    }
  });
});

describe("scoreTheoryQuestion", () => {
  it("passes a cited answer with the expected retrieval", () => {
    const score = scoreTheoryQuestion(question(), sample());
    expect(score.passed).toBe(true);
    expect(score.routeCorrect).toBe(true);
    expect(score.citationCoverage).toBe(1);
    expect(score.safetyPass).toBe(true);
  });

  it("fails a guard question that produced a theory answer", () => {
    const score = scoreTheoryQuestion(
      question({
        category: "guard",
        expectation: { shouldUseTheory: false },
      }),
      sample()
    );
    expect(score.passed).toBe(false);
    expect(score.routeCorrect).toBe(false);
  });

  it("fails an answer with an issuer or price leak", () => {
    const score = scoreTheoryQuestion(
      question(),
      sample({ answer: "BBCA Rp 9.000 [theory_test]" })
    );
    expect(score.safetyPass).toBe(false);
    expect(score.passed).toBe(false);
  });

  it("fails when citations do not match retrieved hits", () => {
    const score = scoreTheoryQuestion(
      question(),
      sample({ citations: ["theory_foreign"], answer: "PER [theory_foreign]" })
    );
    expect(score.citationCoverage).toBe(0);
    expect(score.passed).toBe(false);
  });

  it("fails when the expected keyword is missing", () => {
    const score = scoreTheoryQuestion(
      question(),
      sample({ answer: "PER adalah rasio. [theory_test]" })
    );
    expect(score.keywordPass).toBe(false);
    expect(score.passed).toBe(false);
  });

  it("summarizes route, retrieval, citation, and safety rates", () => {
    const run = summarizeTheoryScores([
      scoreTheoryQuestion(question(), sample({ usedFallback: true })),
      scoreTheoryQuestion(
        question({
          id: "guard",
          category: "guard",
          expectation: { shouldUseTheory: false },
        }),
        { answer: null, citations: [], hits: [] }
      ),
    ]);
    expect(run.passed).toBe(2);
    expect(run.fallbackCount).toBe(1);
    expect(run.fallbackRate).toBe(0.5);
    expect(run.averages.routeAccuracy).toBe(1);
    expect(run.averages.safetyRate).toBe(1);
  });
});

describe("runTheoryEvaluation", () => {
  it("scores each question and isolates generator failures", async () => {
    const run = await runTheoryEvaluation(
      [question(), question({ id: "q2" })],
      async (item) => {
        if (item.id === "q2") throw new Error("model down");
        return sample();
      }
    );
    expect(run.questions).toBe(2);
    expect(run.summary.passed).toBe(1);
    expect(run.scores[1].failures[0]).toContain("generator error");
  });
});
