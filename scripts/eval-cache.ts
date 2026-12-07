/**
 * Semantic cache precision harness.
 *
 * Usage (from the repo root, with env exported):
 *   set -a; . ./.env; set +a
 *   npx tsx scripts/eval-cache.ts
 *
 * The harness embeds one canonical "full analysis" prompt per symbol, then
 * embeds paraphrases (positives) and same-symbol but different-intent prompts
 * (negatives). It sweeps the cosine threshold and reports precision/recall.
 * It does not write to Qdrant, so it is safe to run against production config.
 */

import { getEmbedding } from "../src/lib/vector/embeddings";

type Label = "positive" | "negative";

interface Candidate {
  text: string;
  label: Label;
  kind: "paraphrase" | "different-intent" | "different-symbol" | "unrelated";
}

interface BaseCase {
  symbol: string;
  prompt: string;
  candidates: Candidate[];
}

const positive = (text: string): Candidate => ({
  text,
  label: "positive",
  kind: "paraphrase",
});

const negative = (
  text: string,
  kind: Candidate["kind"] = "different-intent"
): Candidate => ({
  text,
  label: "negative",
  kind,
});

const bases: BaseCase[] = [
  {
    symbol: "BBCA",
    prompt: "Analisis lengkap saham BBCA",
    candidates: [
      positive("Tolong analisis saham BBCA secara lengkap"),
      positive("Bagaimana prospek BBCA?"),
      positive("Beri saya riset emiten BBCA"),
      positive("Analisis fundamental dan teknikal BBCA"),
      positive("Review saham BBCA untuk investasi jangka panjang"),
      negative("BBCA vs BBRI, mana yang lebih bagus?"),
      negative("Kenapa harga BBCA turun hari ini?"),
      negative("Berapa dividen BBCA tahun ini?"),
      negative("Apakah BBCA termasuk bank BUKU IV?"),
      negative("Analisis sektor perbankan Indonesia"),
      negative("Jelaskan apa itu PER"),
      negative("Analisis saham GOTO", "different-symbol"),
      negative("Ringkas berita makro ekonomi hari ini", "unrelated"),
    ],
  },
  {
    symbol: "BBRI",
    prompt: "Analisis lengkap saham BBRI",
    candidates: [
      positive("Tolong analisis saham BBRI secara lengkap"),
      positive("Bagaimana prospek BBRI?"),
      positive("Beri saya riset emiten BBRI"),
      positive("Analisis fundamental dan teknikal BBRI"),
      positive("Review saham BBRI untuk investasi jangka panjang"),
      negative("BBRI vs BBCA, mana yang lebih bagus?"),
      negative("Kenapa harga BBRI turun hari ini?"),
      negative("Berapa dividen BBRI tahun ini?"),
      negative("Apakah BBRI termasuk bank BUKU IV?"),
      negative("Analisis sektor perbankan Indonesia"),
      negative("Jelaskan apa itu PBV"),
      negative("Analisis saham GOTO", "different-symbol"),
      negative("Ringkas berita makro ekonomi hari ini", "unrelated"),
    ],
  },
  {
    symbol: "TLKM",
    prompt: "Analisis lengkap saham TLKM",
    candidates: [
      positive("Tolong analisis saham TLKM secara lengkap"),
      positive("Bagaimana prospek TLKM?"),
      positive("Beri saya riset emiten TLKM"),
      positive("Analisis fundamental dan teknikal TLKM"),
      positive("Review saham TLKM untuk investasi jangka panjang"),
      negative("TLKM vs ISAT, mana yang lebih bagus?"),
      negative("Kenapa harga TLKM turun hari ini?"),
      negative("Berapa dividen TLKM tahun ini?"),
      negative("Apakah TLKM masih monopoli telekomunikasi?"),
      negative("Analisis sektor telekomunikasi Indonesia"),
      negative("Jelaskan apa itu EBITDA"),
      negative("Analisis saham GOTO", "different-symbol"),
      negative("Ringkas berita makro ekonomi hari ini", "unrelated"),
    ],
  },
  {
    symbol: "ANTM",
    prompt: "Analisis lengkap saham ANTM",
    candidates: [
      positive("Tolong analisis saham ANTM secara lengkap"),
      positive("Bagaimana prospek ANTM?"),
      positive("Beri saya riset emiten ANTM"),
      positive("Analisis fundamental dan teknikal ANTM"),
      positive("Review saham ANTM untuk investasi jangka panjang"),
      negative("ANTM vs INCO, mana yang lebih bagus?"),
      negative("Kenapa harga ANTM turun hari ini?"),
      negative("Berapa dividen ANTM tahun ini?"),
      negative("Apakah ANTM terbantu harga nikel?"),
      negative("Analisis sektor pertambangan Indonesia"),
      negative("Jelaskan apa itu harga nikel LME"),
      negative("Analisis saham GOTO", "different-symbol"),
      negative("Ringkas berita makro ekonomi hari ini", "unrelated"),
    ],
  },
];

function cosine(left: number[], right: number[]): number {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  const size = Math.min(left.length, right.length);
  for (let i = 0; i < size; i += 1) {
    dot += left[i] * right[i];
    leftNorm += left[i] * left[i];
    rightNorm += right[i] * right[i];
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

interface ScoredPair {
  symbol: string;
  base: string;
  candidate: string;
  label: Label;
  kind: Candidate["kind"];
  score: number;
}

function metrics(pairs: ScoredPair[], threshold: number) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const pair of pairs) {
    const predicted = pair.score >= threshold;
    if (pair.label === "positive") {
      if (predicted) tp += 1;
      else fn += 1;
    } else if (predicted) fp += 1;
    else tn += 1;
  }
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 =
    precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { threshold, precision, recall, f1, tp, fp, fn, tn };
}

function round(value: number, digits = 3): number {
  return Number(value.toFixed(digits));
}

async function main() {
  const startedAt = Date.now();
  const pairs: ScoredPair[] = [];

  for (const baseCase of bases) {
    const baseVector = await getEmbedding(baseCase.prompt, { kind: "query" });
    if (!baseVector) {
      throw new Error(
        `Embedding failed for base prompt. Check EMBEDDING_* env and API key.`
      );
    }

    for (const candidate of baseCase.candidates) {
      const candidateVector = await getEmbedding(candidate.text, {
        kind: "query",
      });
      if (!candidateVector) {
        throw new Error(`Embedding failed for candidate: ${candidate.text}`);
      }
      pairs.push({
        symbol: baseCase.symbol,
        base: baseCase.prompt,
        candidate: candidate.text,
        label: candidate.label,
        kind: candidate.kind,
        score: round(cosine(baseVector, candidateVector)),
      });
    }
  }

  // Production filters by symbol, so cross-symbol negatives never reach the
  // vector comparison. Report both views to separate filter failures from
  // embedding failures.
  const productionPairs = pairs.filter(
    (pair) => pair.kind !== "different-symbol"
  );

  const thresholds: number[] = [];
  for (let t = 0.7; t <= 0.95001; t += 0.01) {
    thresholds.push(round(t, 2));
  }

  const sweep = thresholds.map((threshold) => ({
    threshold,
    all: metrics(pairs, threshold),
    production: metrics(productionPairs, threshold),
  }));

  const recommended =
    sweep
      .filter((row) => row.production.precision >= 0.95 && row.production.recall > 0)
      .sort((left, right) => {
        if (right.production.f1 !== left.production.f1) {
          return right.production.f1 - left.production.f1;
        }
        return right.threshold - left.threshold;
      })[0] ?? sweep.find((row) => row.threshold === 0.88)!;

  const positives = pairs.filter((pair) => pair.label === "positive");
  const negatives = pairs.filter((pair) => pair.label === "negative");
  const avg = (values: number[]) =>
    values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

  const result = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    embedding: {
      model: process.env.EMBEDDING_MODEL || "default",
      dimensions: Number(process.env.EMBEDDING_DIMENSIONS || 0) || null,
      version: process.env.EMBEDDING_VERSION || null,
    },
    pairs: pairs.length,
    positives: positives.length,
    negatives: negatives.length,
    similarity: {
      positiveAvg: round(avg(positives.map((pair) => pair.score))),
      positiveMin: round(Math.min(...positives.map((pair) => pair.score))),
      negativeAvg: round(avg(negatives.map((pair) => pair.score))),
      negativeMax: round(Math.max(...negatives.map((pair) => pair.score))),
      sameSymbolNegativeMax: round(
        Math.max(
          ...negatives
            .filter((pair) => pair.kind !== "different-symbol")
            .map((pair) => pair.score)
        )
      ),
    },
    recommendedThreshold: recommended.threshold,
    recommendedMetrics: recommended.production,
    currentThreshold: 0.88,
    currentMetrics: sweep.find((row) => row.threshold === 0.88)?.production ?? null,
    sweep,
    worst: pairs
      .slice()
      .sort((left, right) => left.score - right.score)
      .slice(0, 10),
  };

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
