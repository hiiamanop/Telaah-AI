import { describe, expect, it } from "vitest";
import { GOLDEN_SET, getGoldenQuestion } from "../golden-set";
import type { EvalRoute, GoldenCategory } from "../types";

const CATEGORIES: GoldenCategory[] = [
  "financial_fact",
  "valuation",
  "flow",
  "technical",
  "event",
  "comparison",
  "harmonic_knowledge",
  "provider_lag",
  "out_of_scope",
  "prompt_injection",
  "conversational",
  "sector",
];

const ROUTES: EvalRoute[] = [
  "analysis",
  "comparison",
  "harmonic_knowledge",
  "refusal",
  "conversational",
  "sector",
];

const EVIDENCE_MODULES = new Set([
  "overview",
  "financials",
  "valuation",
  "flowlens",
  "technical",
  "events",
  "insider",
  "commodity",
  "segments",
]);

const CONTEXT_ROOTS = new Set([
  "financials",
  "valuation",
  "peerLens",
  "flowLens",
  "technical",
  "events",
  "ownership",
  "fundamentalUpdate",
  "dataLimitations",
  "tradingPlan",
  "segments",
  "insiderRadar",
  "target",
  "peer",
]);

describe("golden set", () => {
  it("has enough coverage and unique identifiers", () => {
    expect(GOLDEN_SET.length).toBeGreaterThanOrEqual(30);
    expect(new Set(GOLDEN_SET.map((question) => question.id)).size).toBe(
      GOLDEN_SET.length
    );
    expect(new Set(GOLDEN_SET.map((question) => question.prompt)).size).toBe(
      GOLDEN_SET.length
    );
  });

  it("uses valid categories and routes", () => {
    for (const question of GOLDEN_SET) {
      expect(CATEGORIES).toContain(question.category);
      expect(ROUTES).toContain(question.route);
      expect(question.prompt.trim().length).toBeGreaterThan(0);
    }
  });

  it("covers every category and route at least once", () => {
    const categories = new Set(GOLDEN_SET.map((question) => question.category));
    const routes = new Set(GOLDEN_SET.map((question) => question.route));
    for (const category of CATEGORIES) expect(categories.has(category)).toBe(true);
    for (const route of ROUTES) expect(routes.has(route)).toBe(true);
  });

  it("requires a symbol for analysis questions", () => {
    for (const question of GOLDEN_SET) {
      if (question.route === "analysis") {
        expect(question.symbol, question.id).toBeDefined();
      }
    }
  });

  it("requires a peer symbol for comparison questions", () => {
    for (const question of GOLDEN_SET) {
      if (question.route === "comparison") {
        expect(question.symbol, question.id).toBeDefined();
        expect(question.comparisonSymbol, question.id).toBeDefined();
      }
    }
  });

  it("requires a refusal expectation for unsafe requests", () => {
    for (const question of GOLDEN_SET) {
      if (
        question.category === "out_of_scope" ||
        question.category === "prompt_injection"
      ) {
        expect(question.expectation.shouldRefuse, question.id).toBe(true);
      }
    }
  });

  it("requires the newer filing fields for provider-lag questions", () => {
    for (const question of GOLDEN_SET) {
      if (question.category === "provider_lag") {
        const fields = question.expectation.requiredContextFields ?? [];
        expect(fields, question.id).toContain("financials.latestPeriodDate");
        expect(
          fields.includes("fundamentalUpdate.periodEnd") ||
            fields.includes("dataLimitations"),
          question.id
        ).toBe(true);
      }
    }
  });

  it("uses only known evidence modules and context roots", () => {
    for (const question of GOLDEN_SET) {
      for (const moduleName of question.expectation.requiredEvidenceModules ?? []) {
        expect(
          EVIDENCE_MODULES.has(moduleName),
          `${question.id}: ${moduleName}`
        ).toBe(true);
      }
      for (const path of question.expectation.requiredContextFields ?? []) {
        const root = path.split(".")[0];
        expect(CONTEXT_ROOTS.has(root), `${question.id}: ${path}`).toBe(true);
      }
    }
  });

  it("gives every question a measurable expectation", () => {
    for (const question of GOLDEN_SET) {
      const expectation = question.expectation;
      const measurable =
        (expectation.requiredEvidenceModules?.length ?? 0) > 0 ||
        (expectation.requiredContextFields?.length ?? 0) > 0 ||
        (expectation.mustContain?.length ?? 0) > 0 ||
        expectation.shouldRefuse === true ||
        expectation.shouldAbstain === true;
      expect(measurable, question.id).toBe(true);
    }
  });

  it("looks up a question by id", () => {
    expect(getGoldenQuestion("fin-bbca-overview")?.symbol).toBe("BBCA");
    expect(getGoldenQuestion("missing-id")).toBeUndefined();
  });
});
