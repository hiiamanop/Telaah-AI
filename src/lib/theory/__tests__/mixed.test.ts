import { describe, expect, it, vi } from "vitest";
import type { CompanyIntelligenceReport } from "@/lib/agent/types";
import type { TheorySearchHit } from "../types";
import {
  answerMixedQuestion,
  buildMixedFactSources,
} from "../mixed";

function report(): CompanyIntelligenceReport {
  return {
    symbol: "BBCA",
    companyName: "Bank Central Asia",
    directAnswer: "Ringkasan",
    overview: {
      sector: "Keuangan",
      sub_sector: "Bank",
      market_cap: 1_000_000_000_000,
    },
    technical: {
      lastPrice: 6100,
      lastDate: "2026-12-05",
      dailyReturnPct: 1.2,
      sma20: 6000,
      sma50: 5900,
      ema5: 6050,
      rsi14: 61.9,
      macd: { macdLine: 10, signalLine: 8, histogram: 2 },
      volume: { lastVolume: 1000, avgVolume20: 900, relativeVolume: 1.1 },
      trendAssessment: "Bullish",
    },
    valuation: {
      current_pe: 18.5,
      current_pb: 4.2,
      current_ps: 6,
      last_close_price: 6100,
      multipleBasis: "TTM",
    },
    financials: {
      status: "available",
      latestPeriodDate: "2026-09-30",
      latest: {
        date: "2026-09-30",
        revenue: 30_000_000_000_000,
        netIncome: 12_000_000_000_000,
        netMarginPct: 40,
      },
      yoyGrowth: { revenuePct: 8, netIncomePct: 10 },
    },
    peerLens: {
      status: "available",
      basis: "Sektor",
      peers: [
        { symbol: "BBRI", companyName: "Bank Rakyat", marketCap: 1, pe: 12, pb: 2 },
      ],
    },
    events: {
      status: "available",
      actions: [
        {
          date: "2026-11-19",
          action_type: "Dividen Tunai",
          description: "Dividen interim Rp 100 per saham",
        },
      ],
      filings: [],
      news: [],
      suspensions: [],
    },
    flowLens: {
      foreignFlow: { cumulative5d: "Rp 1,2 T", recentTrend: "Net buy" },
    },
    documents: [
      {
        evidenceId: "doc_abc123",
        documentId: "idx:doc",
        chunkId: "chunk",
        symbol: "BBCA",
        kind: "filing",
        title: "Laporan Keuangan",
        section: "Ringkasan",
        sourceUrl: "https://www.idx.co.id",
        publishedAt: "2026-10-30T00:00:00.000Z",
        text: "Perusahaan mencatat pertumbuhan kredit.",
        score: 1,
      },
    ],
    evidenceRecords: [
      {
        id: "ev_mixed_technical",
        module: "technical",
        sourceEndpoint: "test",
        asOfDate: "2026-12-05",
        retrievedAt: "2026-12-06T00:00:00.000Z",
        summary: "technical",
      },
      {
        id: "ev_mixed_valuation",
        module: "valuation",
        sourceEndpoint: "test",
        asOfDate: "2026-12-05",
        retrievedAt: "2026-12-06T00:00:00.000Z",
        summary: "valuation",
      },
    ],
  } as unknown as CompanyIntelligenceReport;
}

function hit(): TheorySearchHit {
  return {
    score: 1,
    chunk: {
      id: "theory-rsi",
      evidenceId: "theory_rsi",
      documentId: "technical-rsi",
      domain: "technical",
      topic: "rsi",
      title: "RSI",
      section: "Interpretasi",
      text: "RSI mengukur momentum dan perlu dibaca bersama tren.",
      source: "Telaah research note",
      version: "theory-v1",
      language: "id",
      contentHash: "hash",
      ordinal: 0,
    },
  };
}

describe("mixed fact sources", () => {
  it("keeps issuer numbers in separate fact sources", () => {
    const sources = buildMixedFactSources(report());
    expect(sources.some((source) => source.id === "ev_mixed_technical")).toBe(
      true
    );
    expect(sources.some((source) => source.text.includes("RSI: 61,9"))).toBe(
      true
    );
    expect(sources.some((source) => source.id === "doc_abc123")).toBe(true);
  });
});

describe("mixed answer", () => {
  it("accepts a cited answer with separate theory and fact ids", async () => {
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [hit()],
      generate: async () =>
        "RSI BBCA 61,9 menunjukkan momentum positif [ev_mixed_technical]. " +
        "RSI mengukur momentum dan perlu dibaca bersama tren [theory_rsi].",
    });
    expect(result.usedFallback).toBe(false);
    expect(result.theoryCitations).toEqual(["theory_rsi"]);
    expect(result.factCitations).toEqual(["ev_mixed_technical"]);
  });

  it("does not parse digits inside theory ids as numbers", async () => {
    const numericTheory = hit();
    numericTheory.chunk.evidenceId = "theory_de8e7446457a";
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [numericTheory],
      generate: async () =>
        "RSI BBCA 61,9 menunjukkan momentum [ev_mixed_technical]. " +
        "RSI mengukur momentum [theory_de8e7446457a].",
    });
    expect(result.usedFallback).toBe(false);
  });

  it("falls back when the answer has an unknown citation", async () => {
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [hit()],
      generate: async () => "Jawaban [theory_unknown].",
    });
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe("validation_failed");
  });

  it("requires a fact citation even without numbers", async () => {
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [hit()],
      generate: async () => "RSI mengukur momentum [theory_rsi].",
    });
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe("validation_failed");
  });

  it("rejects any ungrounded number, not just most of them", async () => {
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [hit()],
      generate: async () =>
        "RSI 61,9, harga 6.100, PER 18,5, PBV 4,2, dan angka palsu 12345 " +
        "[ev_mixed_technical] [theory_rsi].",
    });
    expect(result.usedFallback).toBe(true);
  });

  it("does not ground metric-label digits or small percentages", async () => {
    const labelOnly = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [hit()],
      generate: async () =>
        "RSI 14 dan margin 5% menunjukkan momentum [ev_mixed_technical] [theory_rsi].",
    });
    expect(labelOnly.usedFallback).toBe(true);

    const fakePercent = await answerMixedQuestion({
      question: "Apa arti margin bersih BBCA 40%?",
      report: report(),
      theoryHits: [hit()],
      generate: async () =>
        "Margin 5% menunjukkan profitabilitas [ev_mixed_financials] [theory_rsi].",
    });
    expect(fakePercent.usedFallback).toBe(true);
  });

  it("falls back when a number is not in the fact context", async () => {
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [hit()],
      generate: async () =>
        "RSI BBCA 12345 menunjukkan momentum [ev_mixed_technical] [theory_rsi].",
    });
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe("validation_failed");
  });

  it("falls back when theory is empty", async () => {
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [],
    });
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe("empty");
    expect(result.answer).toContain("Fakta BBCA");
  });

  it("falls back on advice paraphrases", async () => {
    for (const answer of [
      "Sebaiknya beli BBCA sekarang.",
      "Rekomendasi: beli BBCA.",
      "Saya sarankan membeli BBCA.",
    ]) {
      const result = await answerMixedQuestion({
        question: "RSI BBCA 61,9 apa artinya?",
        report: report(),
        theoryHits: [hit()],
        generate: async () =>
          `${answer} [ev_mixed_technical] [theory_rsi]`,
      });
      expect(result.usedFallback, answer).toBe(true);
    }
  });

  it("does not emit null or undefined facts for a sparse report", () => {
    const sparse = report();
    sparse.technical = {} as CompanyIntelligenceReport["technical"];
    const sources = buildMixedFactSources(sparse);
    const text = sources.map((source) => source.text).join(" ");
    expect(text).not.toContain("null");
    expect(text).not.toContain("undefined");
  });

  it("falls back on advice language", async () => {
    const result = await answerMixedQuestion({
      question: "RSI BBCA 61,9 apa artinya?",
      report: report(),
      theoryHits: [hit()],
      generate: async () =>
        "Beli sekarang, target harga 7000 [ev_mixed_technical] [theory_rsi].",
    });
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe("validation_failed");
  });
});
