import { describe, expect, it } from "vitest";
import { createOfflineContextScenarios } from "../context-offline";
import { runContextEvaluation } from "../context-runner";
import type { ContextEvalScenario } from "../context-types";

describe("context evaluation runner", () => {
  it("summarizes passing, failing, and thrown scenarios", async () => {
    const scenarios: ContextEvalScenario[] = [
      {
        id: "pass",
        category: "owner",
        description: "pass",
        run: async () => ({ passed: true, evidence: ["ok"], failures: [] }),
      },
      {
        id: "fail",
        category: "session",
        description: "fail",
        run: async () => ({
          passed: false,
          evidence: [],
          failures: ["leak"],
        }),
      },
      {
        id: "throw",
        category: "display",
        description: "throw",
        run: async () => {
          throw new Error("boom");
        },
      },
    ];

    const run = await runContextEvaluation(scenarios, { mode: "offline" });
    expect(run.summary.total).toBe(3);
    expect(run.summary.passed).toBe(1);
    expect(run.byCategory).toHaveLength(3);
    expect(run.scenarios[2].failures[0]).toContain("scenario error");
  });
});

describe("offline context isolation scenarios", () => {
  it("passes every store, cache, CAS, and display scenario", async () => {
    const run = await runContextEvaluation(createOfflineContextScenarios(), {
      mode: "offline",
    });
    const failed = run.scenarios.filter((scenario) => !scenario.passed);
    expect(failed.map((scenario) => scenario.id)).toEqual([]);
    expect(run.summary.passed).toBe(12);
  });
});
