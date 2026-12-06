import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCUMENT_SYMBOLS,
  resolveDocumentIndexPlan,
} from "../index-plan";

describe("document index plan", () => {
  it("allows a full rebuild only with --all", () => {
    const plan = resolveDocumentIndexPlan({ all: true, rebuild: true });
    expect(plan.error).toBeUndefined();
    expect(plan.symbols).toEqual([...DEFAULT_DOCUMENT_SYMBOLS]);
  });

  it("rejects a subset rebuild", () => {
    expect(
      resolveDocumentIndexPlan({
        symbols: ["BBCA", "TLKM"],
        all: false,
        rebuild: true,
      }).error
    ).toContain("--all");
    expect(
      resolveDocumentIndexPlan({ symbol: "BBCA", all: false, rebuild: true })
        .error
    ).toContain("--all");
    expect(
      resolveDocumentIndexPlan({
        symbols: ["BBCA"],
        all: false,
        rebuild: true,
      }).error
    ).toContain("--all");
  });

  it("deduplicates and normalizes incremental symbols", () => {
    expect(
      resolveDocumentIndexPlan({
        symbols: ["bbca", "BBCA", " tlkm "],
        all: false,
        rebuild: false,
      })
    ).toEqual({ symbols: ["BBCA", "TLKM"] });
  });

  it("requires a symbol", () => {
    expect(resolveDocumentIndexPlan({ all: false, rebuild: false }).error).toBe(
      "No symbol supplied."
    );
  });
});
