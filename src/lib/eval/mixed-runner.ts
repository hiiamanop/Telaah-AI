import {
  buildMixedEvalRun,
  scoreMixedQuestion,
} from "./mixed-metrics";
import type {
  MixedEvalQuestion,
  MixedEvalRun,
  MixedEvalSample,
} from "./mixed-types";

export type MixedEvalGenerator = (
  question: MixedEvalQuestion
) => Promise<MixedEvalSample>;

export async function runMixedEvaluation(
  questions: MixedEvalQuestion[],
  generate: MixedEvalGenerator
): Promise<MixedEvalRun> {
  const scores = [];
  for (const question of questions) {
    try {
      const sample = await generate(question);
      scores.push(scoreMixedQuestion(question, sample));
    } catch (error) {
      const sample: MixedEvalSample = {
        answer: "",
        citations: [],
        theoryCitations: [],
        factCitations: [],
        hits: [],
        factText: "",
        factIds: [],
        factSources: [],
        useTheory: false,
        domains: [],
      };
      const score = scoreMixedQuestion(question, sample);
      score.passed = false;
      score.failures.unshift(
        `generator error: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      scores.push(score);
    }
  }
  return buildMixedEvalRun(scores);
}
