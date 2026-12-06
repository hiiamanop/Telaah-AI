import { describe, expect, it, vi } from "vitest";
import { chunkTheoryCorpus } from "../chunk";
import { THEORY_DOCUMENTS } from "../corpus";
import { answerTheoryQuestion } from "../answer";
import type { TheoryStore } from "../store";
import type { TheoryChunk } from "../types";

const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);
const technical = chunks.find(
  (chunk) => chunk.domain === "technical" && /RSI/.test(chunk.text)
) as TheoryChunk;
const fundamental = chunks.find(
  (chunk) => chunk.domain === "fundamental" && /valuasi/i.test(chunk.title)
) as TheoryChunk;

function storeFor(chunk: TheoryChunk): TheoryStore {
  return {
    upsert: async () => 0,
    search: async () => [{ chunk, score: 0.92 }],
  };
}

const embed = async () => [0.1, 0.2];

describe("theory answer service", () => {
  it("does not answer issuer fact questions", async () => {
    const generate = vi.fn(async () => "should not run");
    for (const question of [
      "Harga BBCA sekarang?",
      "Apa itu valuasi bbca?",
      "Jelaskan bisnis Bank Mandiri",
    ]) {
      const result = await answerTheoryQuestion(question, {
        store: storeFor(fundamental),
        embed,
        generate,
      });
      expect(result).toBeNull();
    }
    expect(generate).not.toHaveBeenCalled();
  });

  it("answers a technical concept with retrieved citations", async () => {
    const generate = vi.fn(async () => "RSI mengukur momentum harga.");
    const result = await answerTheoryQuestion("Apa itu RSI?", {
      store: storeFor(technical),
      embed,
      generate,
    });

    expect(result).not.toBeNull();
    expect(result?.answer).toContain("RSI");
    expect(result?.citations).toContain(technical.evidenceId);
    expect(result?.answer).toContain(technical.evidenceId);
    expect(result?.usedFallback).toBe(false);
  });

  it("does not send issuer prices or tickers to the model", async () => {
    let captured = "";
    const generate = vi.fn(async ({ userPrompt }: { userPrompt: string }) => {
      captured = userPrompt;
      return `Penjelasan [${technical.evidenceId}]`;
    });
    await answerTheoryQuestion("Apa itu RSI?", {
      store: storeFor(technical),
      embed,
      generate,
    });
    expect(captured).not.toMatch(/\bRp\b|\bBBCA\b|\bIHSG\b/);
  });

  it("falls back to a deterministic cited summary when the model fails", async () => {
    const generate = vi.fn(async () => {
      throw new Error("model down");
    });
    const result = await answerTheoryQuestion("Apa itu RSI?", {
      store: storeFor(technical),
      embed,
      generate,
    });
    expect(result?.usedFallback).toBe(true);
    expect(result?.answer).toContain(technical.title);
    expect(result?.answer).toContain(technical.evidenceId);
  });

  it("accepts ordinary lowercase words that collide with ticker symbols", async () => {
    for (const answer of [
      `RSI mengukur momentum dan bisa naik atau turun. [${technical.evidenceId}]`,
      `Saat saham naik, RSI mengukur momentum. [${technical.evidenceId}]`,
      `CASH FLOW adalah arus kas. [${technical.evidenceId}]`,
    ]) {
      const generate = vi.fn(async () => answer);
      const result = await answerTheoryQuestion("Apa itu RSI?", {
        store: storeFor(technical),
        embed,
        generate,
      });
      expect(result?.usedFallback).toBe(false);
    }
  });

  it("rejects company names and contextual lowercase tickers", async () => {
    for (const unsafe of [
      `Bank Central Asia memiliki RSI tinggi. [${technical.evidenceId}]`,
      `Saham bbca memiliki RSI tinggi. [${technical.evidenceId}]`,
    ]) {
      const generate = vi.fn(async () => unsafe);
      const result = await answerTheoryQuestion("Apa itu RSI?", {
        store: storeFor(technical),
        embed,
        generate,
      });
      expect(result?.usedFallback).toBe(true);
    }
  });

  it("rejects foreign citations, issuer names, and prices from the model", async () => {
    for (const unsafe of [
      "BBCA Rp 9.000 [theory_foreign]",
      "OK [theory_foreign-x]",
      "OK [doc_secret]",
    ]) {
      const generate = vi.fn(async () => unsafe);
      const result = await answerTheoryQuestion("Apa itu RSI?", {
        store: storeFor(technical),
        embed,
        generate,
      });
      expect(result?.usedFallback).toBe(true);
      expect(result?.answer).not.toContain("theory_foreign");
      expect(result?.answer).not.toContain("doc_secret");
      expect(result?.answer).not.toContain("BBCA");
      expect(result?.answer).not.toContain("Rp");
    }
  });

  it("returns a safe message for an empty theory result", async () => {
    const generate = vi.fn(async () => "should not run");
    const result = await answerTheoryQuestion("Apa itu VWAP?", {
      store: {
        upsert: async () => 0,
        search: async () => [],
      },
      embed,
      generate,
    });
    expect(result?.answer).toMatch(/belum tersedia/i);
    expect(result?.citations).toEqual([]);
    expect(generate).not.toHaveBeenCalled();
  });
});
