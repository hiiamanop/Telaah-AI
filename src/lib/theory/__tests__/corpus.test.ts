import { describe, expect, it } from "vitest";
import { THEORY_DOCUMENTS } from "../corpus";
import type { TheoryDomain } from "../types";

const DOMAINS: TheoryDomain[] = [
  "fundamental",
  "technical",
  "risk",
  "market",
];

describe("theory corpus", () => {
  it("contains a minimum seed corpus with unique IDs", () => {
    expect(THEORY_DOCUMENTS.length).toBeGreaterThanOrEqual(8);
    const ids = THEORY_DOCUMENTS.map((document) => document.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates domain and document metadata", () => {
    for (const document of THEORY_DOCUMENTS) {
      expect(DOMAINS).toContain(document.domain);
      expect(document.title.trim().length).toBeGreaterThan(0);
      expect(document.text.trim().length).toBeGreaterThan(100);
      expect(document.source.trim().length).toBeGreaterThan(0);
      expect(document.version.trim().length).toBeGreaterThan(0);
      expect(["id", "en"]).toContain(document.language);
    }
  });

  it("covers fundamental and technical domains", () => {
    expect(
      THEORY_DOCUMENTS.filter((document) => document.domain === "fundamental")
        .length
    ).toBeGreaterThanOrEqual(2);
    expect(
      THEORY_DOCUMENTS.filter((document) => document.domain === "technical")
        .length
    ).toBeGreaterThanOrEqual(2);
  });

  it("does not embed current market data or issuer facts", () => {
    const forbidden = /\bRp\b|\bBBCA\b|\bIHSG\b|\b(19|20)\d{2}\b/;
    for (const document of THEORY_DOCUMENTS) {
      expect(document.text).not.toMatch(forbidden);
    }
  });
});
