import {
  buildTheoryEvalRun,
  scoreTheoryQuestion,
} from "./theory-metrics";
import type {
  TheoryEvalMetadata,
  TheoryEvalQuestion,
  TheoryEvalRun,
  TheoryEvalSample,
  TheoryEvalThresholds,
  TheoryQuestionScore,
} from "./theory-types";
import { DEFAULT_THEORY_THRESHOLDS } from "./theory-types";

export type TheoryEvalGenerator = (
  question: TheoryEvalQuestion
) => Promise<TheoryEvalSample>;

export interface RunTheoryEvaluationOptions {
  thresholds?: Partial<TheoryEvalThresholds>;
  concurrency?: number;
  metadata?: TheoryEvalMetadata;
}

export async function runTheoryEvaluation(
  questions: TheoryEvalQuestion[],
  generate: TheoryEvalGenerator,
  options: RunTheoryEvaluationOptions = {}
): Promise<TheoryEvalRun> {
  const thresholds: TheoryEvalThresholds = {
    ...DEFAULT_THEORY_THRESHOLDS,
    ...options.thresholds,
  };
  const concurrency = Math.max(
    1,
    Math.min(options.concurrency ?? 1, 8)
  );
  const scores: TheoryQuestionScore[] = new Array(questions.length);
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= questions.length) return;
      const question = questions[index];
      try {
        const sample = await generate(question);
        scores[index] = scoreTheoryQuestion(question, sample, thresholds);
      } catch (error) {
        const failed = scoreTheoryQuestion(
          question,
          { answer: null, citations: [], hits: [] },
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

  return buildTheoryEvalRun(
    scores.filter(
      (score): score is TheoryQuestionScore => Boolean(score)
    ),
    options.metadata
  );
}
