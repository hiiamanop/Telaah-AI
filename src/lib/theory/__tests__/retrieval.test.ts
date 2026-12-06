import { describe, expect, it, vi } from "vitest";
import { chunkTheoryCorpus } from "../chunk";
import { THEORY_DOCUMENTS } from "../corpus";
import {
  extractIssuerMentions,
  extractIssuerTickers,
  inferTheoryDomains,
  retrieveTheoryKnowledge,
  routeMixedTheoryQuery,
  routeTheoryQuery,
  searchTheoryLexically,
} from "../retrieval";
import type { TheoryChunk, TheorySearchHit } from "../types";

const chunks = chunkTheoryCorpus(THEORY_DOCUMENTS);

describe("theory routing", () => {
  it("routes technical concepts", () => {
    const route = routeTheoryQuery("Apa itu RSI?");
    expect(route.useTheory).toBe(true);
    expect(route.domains).toContain("technical");
    expect(route.reason).toBe("theory_conceptual");
  });

  it("routes fundamental concepts", () => {
    expect(routeTheoryQuery("Apa itu PER?").domains).toContain("fundamental");
  });

  it("routes risk concepts", () => {
    expect(routeTheoryQuery("Bagaimana menentukan stop loss?").domains).toContain(
      "risk"
    );
  });

  it("routes market microstructure concepts", () => {
    expect(routeTheoryQuery("Apa itu ARA/ARB?").domains).toContain("market");
  });

  it("does not route issuer fact questions", () => {
    expect(routeTheoryQuery("RSI BBCA berapa?").useTheory).toBe(false);
    expect(routeTheoryQuery("Harga BBCA sekarang?").useTheory).toBe(false);
  });

  it("does not treat technical acronyms as issuer tickers", () => {
    expect(routeTheoryQuery("Apa itu MACD?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu CASA?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu VWAP?").useTheory).toBe(true);
  });

  it("extracts explicit issuer tickers without theory acronyms", () => {
    expect(extractIssuerTickers("Apakah PER TLKM 14,2x murah?")).toEqual([
      "TLKM",
    ]);
    expect(extractIssuerTickers("Apa itu RSI dan MACD?")).toEqual([]);
    expect(extractIssuerTickers("Bandingkan BBCA dan TLKM")).toEqual([
      "BBCA",
      "TLKM",
    ]);
  });

  it("extracts issuer company names as symbols", () => {
    expect(extractIssuerMentions("Apakah PER Bank Mandiri murah?")).toEqual([
      "BMRI",
    ]);
    expect(extractIssuerMentions("Bandingkan BBCA dan TLKM")).toEqual([
      "BBCA",
      "TLKM",
    ]);
  });

  it("does not treat common Indonesian words as tickers", () => {
    expect(routeTheoryQuery("Apa itu laba bersih?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu data pasar?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu margin laba?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu harga wajar?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu NIM pada bank?").useTheory).toBe(true);
    expect(routeTheoryQuery("Kapan PBV lebih relevan?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu cash flow?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu RSI saat saham naik?").useTheory).toBe(
      true
    );
  });

  it("infers technical domains for moving average and slippage", () => {
    expect(
      inferTheoryDomains("Bagaimana memakai moving average dengan benar?")
    ).toContain("technical");
    expect(inferTheoryDomains("Bagaimana likuiditas mempengaruhi slippage?")).toContain(
      "technical"
    );
  });

  it("rejects report-relative questions", () => {
    expect(
      routeTheoryQuery("Apakah valuasi P/E lebih murah dari peer?").useTheory
    ).toBe(false);
    expect(routeTheoryQuery("Kenapa margin turun?").useTheory).toBe(false);
    expect(
      routeTheoryQuery("Bagaimana margin kuartal terakhir?").useTheory
    ).toBe(false);
  });

  it("treats issuer references as issuer facts, even with interpretation words", () => {
    expect(routeTheoryQuery("RSI BBCA 72, apa artinya?").useTheory).toBe(false);
    expect(routeTheoryQuery("Apa itu valuasi bbca?").useTheory).toBe(false);
    expect(routeTheoryQuery("Jelaskan bisnis Bank Mandiri").useTheory).toBe(
      false
    );
  });

  it("routes index and market acronyms as theory", () => {
    expect(routeTheoryQuery("Apa itu IHSG?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu RUPS?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu KSEI?").useTheory).toBe(true);
    expect(routeTheoryQuery("Apa itu nilai buku?").useTheory).toBe(true);
  });

  it("does not treat generic stock questions as theory", () => {
    expect(routeTheoryQuery("Apa itu saham?").useTheory).toBe(false);
    expect(
      routeTheoryQuery("Bagaimana prospek saham teknologi?").useTheory
    ).toBe(false);
  });

  it("infers mixed domains for a mixed conceptual question", () => {
    expect(inferTheoryDomains("Jelaskan valuasi dan RSI")).toEqual([
      "fundamental",
      "technical",
    ]);
  });
});

describe("mixed theory routing", () => {
  it("routes interpretation questions with issuer facts", () => {
    expect(routeMixedTheoryQuery("RSI BBCA 72, apa artinya?")).toMatchObject({
      useTheory: true,
      domains: ["technical"],
      reason: "mixed",
    });
    expect(
      routeMixedTheoryQuery("Apakah PER BBCA 10x murah?")
    ).toMatchObject({
      useTheory: true,
      domains: ["fundamental"],
    });
    expect(
      routeMixedTheoryQuery("Apakah breakout TLKM valid?")
    ).toMatchObject({
      useTheory: true,
      domains: ["technical"],
    });
  });

  it("keeps pure facts, pure theory, and issuer narrative separate", () => {
    expect(routeMixedTheoryQuery("Berapa RSI BBCA?").useTheory).toBe(false);
    expect(routeMixedTheoryQuery("Harga BBCA sekarang?").useTheory).toBe(false);
    expect(routeMixedTheoryQuery("Apa itu RSI?").useTheory).toBe(false);
    expect(
      routeMixedTheoryQuery("Apa itu RSI?", { reportActive: true }).useTheory
    ).toBe(false);
    for (const question of [
      "Apa itu valuasi?",
      "Apa itu harga wajar?",
      "Apa itu margin laba?",
      "Apa itu RSI saat saham naik?",
    ]) {
      expect(
        routeMixedTheoryQuery(question, { reportActive: true }).useTheory,
        question
      ).toBe(false);
    }
    expect(
      routeMixedTheoryQuery("Apakah margin BBCA turun?", {
        reportActive: true,
      }).useTheory
    ).toBe(false);
    expect(routeMixedTheoryQuery("Kenapa margin BBCA turun?").useTheory).toBe(
      false
    );
  });

  it("requires an explicit interpretation cue", () => {
    expect(
      routeMixedTheoryQuery("Jelaskan bisnis Bank Mandiri").useTheory
    ).toBe(false);
    expect(
      routeMixedTheoryQuery("Apa arti NPL BBCA 2%?").useTheory
    ).toBe(true);
  });
});

describe("theory lexical retrieval", () => {
  it("retrieves technical indicators", () => {
    const hits = searchTheoryLexically("Apa itu RSI?", chunks);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].chunk.domain).toBe("technical");
    expect(hits[0].chunk.text).toMatch(/RSI/);
  });

  it("retrieves fundamental valuation", () => {
    const hits = searchTheoryLexically("Apa itu PER?", chunks);
    expect(hits[0].chunk.domain).toBe("fundamental");
    expect(hits[0].chunk.title).toMatch(/valuasi/i);
  });

  it("returns an empty list for an empty corpus", () => {
    expect(searchTheoryLexically("Apa itu RSI?", [], 5)).toEqual([]);
  });

  it("keeps a canonical stop-loss question in the risk domain", () => {
    const hits = searchTheoryLexically("Bagaimana menentukan stop loss?", chunks);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].chunk.domain).toBe("risk");
  });

  it("does not let a substring such as cara select the ARA/ARB market chunk", () => {
    const hits = searchTheoryLexically("Bagaimana cara backtest?", chunks);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].chunk.domain).not.toBe("market");
  });
});

describe("theory retrieval orchestration", () => {
  function hit(chunk: TheoryChunk, score = 1): TheorySearchHit {
    return { chunk, score };
  }

  it("uses domain-filtered dense search", async () => {
    const search = vi.fn(
      async (_vector: number[], options: { domain?: string } | undefined) =>
        chunks
          .filter(
            (chunk) => !options?.domain || chunk.domain === options.domain
          )
          .slice(0, 1)
          .map((chunk) => hit(chunk, 0.9))
    );
    const store = { upsert: vi.fn(async () => 0), search };
    const embed = vi.fn(async () => [0.1, 0.2]);

    const hits = await retrieveTheoryKnowledge("Apa itu RSI?", {
      store,
      embed,
      limit: 3,
    });

    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].chunk.domain).toBe("technical");
    expect(search).toHaveBeenCalled();
    expect(search.mock.calls[0][1]?.domain).toBe("technical");
  });

  it("falls back to lexical results when dense search fails", async () => {
    const store = {
      upsert: vi.fn(async () => 0),
      search: vi.fn(async () => {
        throw new Error("Qdrant offline");
      }),
    };
    const embed = vi.fn(async () => [0.1]);
    const hits = await retrieveTheoryKnowledge("Apa itu PER?", {
      store,
      embed,
      limit: 3,
    });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].chunk.domain).toBe("fundamental");
  });

  it("deduplicates and limits results", async () => {
    const duplicate = chunks[0];
    const store = {
      upsert: vi.fn(async () => 0),
      search: vi.fn(async () => [hit(duplicate, 0.9), hit(duplicate, 0.8)]),
    };
    const embed = vi.fn(async () => [0.1]);
    const hits = await retrieveTheoryKnowledge("Apa itu laporan keuangan?", {
      store,
      embed,
      limit: 1,
    });
    expect(hits).toHaveLength(1);
  });

  it("returns lexical results for a non-theory empty dense result", async () => {
    const store = {
      upsert: vi.fn(async () => 0),
      search: vi.fn(async () => []),
    };
    const embed = vi.fn(async () => [0.1]);
    const hits = await retrieveTheoryKnowledge("Apa itu RSI?", {
      store,
      embed,
      limit: 5,
    });
    expect(hits[0].chunk.domain).toBe("technical");
  });

  it("enforces an explicit domain when dense search fails", async () => {
    const store = {
      upsert: vi.fn(async () => 0),
      search: vi.fn(async () => {
        throw new Error("Qdrant offline");
      }),
    };
    const embed = vi.fn(async () => [0.1]);
    const hits = await retrieveTheoryKnowledge("Apa itu RSI?", {
      store,
      embed,
      domain: "technical",
      limit: 5,
    });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((hit) => hit.chunk.domain === "technical")).toBe(true);

    const wrongDomainQuery = await retrieveTheoryKnowledge("Apa itu PER?", {
      store,
      embed,
      domain: "technical",
      limit: 5,
    });
    expect(
      wrongDomainQuery.every((hit) => hit.chunk.domain === "technical")
    ).toBe(true);
  });
});
