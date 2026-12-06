import { describe, expect, it } from "vitest";
import { THEORY_GOLDEN_SET } from "../theory-golden-set";
import { scoreTheoryQuestion } from "../theory-metrics";
import { answerTheoryQuestion } from "@/lib/theory/answer";

describe("theory golden set fixture parity", () => {
  it("passes every question with lexical retrieval and the deterministic fallback", async () => {
    const scores = [];
    for (const question of THEORY_GOLDEN_SET) {
      const result = await answerTheoryQuestion(question.prompt, {
        limit: 3,
        embed: async () => [],
        generate: async () => {
          throw new Error("fixture");
        },
      });
      const score = scoreTheoryQuestion(question, {
        answer: result?.answer ?? null,
        citations: result?.citations ?? [],
        hits: result?.hits ?? [],
        usedFallback: result?.usedFallback,
        fallbackReason: result?.fallbackReason,
      });
      scores.push(score);
    }
    const failed = scores.filter((score) => !score.passed);
    expect(failed.map((score) => score.id)).toEqual([]);
  });
});
