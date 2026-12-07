import { describe, expect, it } from "vitest";
import { detectNewTargetSymbol, extractValidTickers } from "../chat-router";

describe("extractValidTickers", () => {
  it("does not turn a lowercase sector word into the BANK ticker", () => {
    expect(extractValidTickers("berikan rekomendasi emiten bank")).toEqual([]);
    expect(extractValidTickers("emiten bank yang lain")).toEqual([]);
  });

  it("still accepts an explicit uppercase ticker", () => {
    expect(extractValidTickers("Analisis BANK")).toEqual(["BANK"]);
    expect(extractValidTickers("saham BBRI")).toEqual(["BBRI"]);
    expect(extractValidTickers("saham bbri")).toEqual(["BBRI"]);
  });

  it("keeps genuine lowercase tickers after a tag", () => {
    expect(extractValidTickers("emiten bbca")).toEqual(["BBCA"]);
  });

  it("does not treat a sector word as a new target", () => {
    expect(detectNewTargetSymbol("emiten bank yang lain", "BANK")).toBeNull();
  });

  it("recognizes lowercase known tickers", () => {
    expect(extractValidTickers("saya lihat ptba naik 298%")).toEqual(["PTBA"]);
    expect(extractValidTickers("analisis bbca")).toEqual(["BBCA"]);
  });

  it("rejects unknown four-letter words", () => {
    expect(extractValidTickers("Analisis ZZZZ")).toEqual([]);
  });

  it("does not treat greetings as tickers", () => {
    expect(extractValidTickers("halo analisis BBCA")).toEqual(["BBCA"]);
    expect(extractValidTickers("halo")).toEqual([]);
    expect(extractValidTickers("selamat pagi")).toEqual([]);
  });
});
