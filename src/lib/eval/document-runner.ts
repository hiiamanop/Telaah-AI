import {
  scoreDocumentQuestion,
  summarizeDocumentByCategory,
  summarizeDocumentScores,
} from "./document-metrics";
import type {
  DocumentEvalQuestion,
  DocumentEvalRun,
  DocumentEvalSample,
  DocumentEvalThresholds,
  DocumentQuestionScore,
} from "./document-types";

export type DocumentEvalGenerator = (
  question: DocumentEvalQuestion
) => Promise<DocumentEvalSample>;

export interface RunDocumentEvaluationOptions {
  k?: number;
  thresholds?: Partial<DocumentEvalThresholds>;
  concurrency?: number;
}

export async function runDocumentEvaluation(
  questions: DocumentEvalQuestion[],
  generate: DocumentEvalGenerator,
  options: RunDocumentEvaluationOptions = {}
): Promise<DocumentEvalRun> {
  const k = Math.max(1, options.k ?? 5);
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 1, 8));
  const scores: DocumentQuestionScore[] = new Array(questions.length);
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= questions.length) return;

      const question = questions[index];
      try {
        const sample = await generate(question);
        scores[index] = scoreDocumentQuestion(question, sample, {
          k,
          thresholds: options.thresholds,
        });
      } catch (error) {
        const failed = scoreDocumentQuestion(
          question,
          { documents: [] },
          { k, thresholds: options.thresholds }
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
    (score): score is DocumentQuestionScore => Boolean(score)
  );

  return {
    generatedAt: new Date().toISOString(),
    questions: questions.length,
    k,
    scores: filled,
    summary: summarizeDocumentScores(filled),
    byCategory: summarizeDocumentByCategory(filled),
  };
}
