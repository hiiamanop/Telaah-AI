import {
  DEFAULT_THRESHOLDS,
  scoreQuestion,
  summarizeByCategory,
  summarizeScores,
} from "./metrics";
import type {
  EvalRun,
  EvalSample,
  EvalThresholds,
  GoldenQuestion,
  QuestionScore,
} from "./types";

export type EvalGenerator = (
  question: GoldenQuestion
) => Promise<EvalSample>;

export interface EvalRunOptions {
  thresholds?: Partial<EvalThresholds>;
  concurrency?: number;
}

export async function runEvaluation(
  questions: GoldenQuestion[],
  generate: EvalGenerator,
  options: EvalRunOptions = {}
): Promise<EvalRun> {
  const thresholds: EvalThresholds = {
    ...DEFAULT_THRESHOLDS,
    ...options.thresholds,
  };
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 1, 8));
  const scores: QuestionScore[] = new Array(questions.length);
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= questions.length) return;

      const question = questions[index];
      try {
        const sample = await generate(question);
        scores[index] = scoreQuestion(question, sample, thresholds);
      } catch (error) {
        const failed = scoreQuestion(
          question,
          {
            answer: "",
            evidenceModules: [],
            evidenceIds: [],
            refused: false,
            abstained: false,
          },
          thresholds
        );
        failed.failures.unshift(
          `generator error: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        failed.passed = false;
        scores[index] = failed;
      }
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(concurrency, questions.length) },
      () => worker()
    )
  );

  const filled = scores.filter(
    (score): score is QuestionScore => Boolean(score)
  );

  return {
    generatedAt: new Date().toISOString(),
    questions: questions.length,
    scores: filled,
    summary: summarizeScores(filled),
    byCategory: summarizeByCategory(filled),
  };
}
