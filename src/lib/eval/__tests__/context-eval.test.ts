import { describe, expect, it, vi } from "vitest";
import { createOfflineContextScenarios } from "../context-offline";
import { createLiveContextScenarios } from "../context-live";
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
    expect(run.summary.passed).toBe(13);
  });
});

describe("live context isolation fail-closed behavior", () => {
  it("fails when the second owner cannot be established", async () => {
    let creates = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (
          url.pathname === "/api/sessions/current" &&
          init?.method === "POST"
        ) {
          creates += 1;
          if (creates === 1) {
            return new Response(
              JSON.stringify({ session: { id: "session-a" } }),
              {
                status: 200,
                headers: {
                  "content-type": "application/json",
                  "set-cookie": "owner=a; Path=/",
                },
              }
            );
          }
          return new Response("{}", { status: 500 });
        }
        return new Response(JSON.stringify({ success: true, deleted: 0 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const scenario = createLiveContextScenarios("http://eval.test").find(
        (item) => item.id === "live-owner-session"
      );
      expect(scenario).toBeDefined();
      const outcome = await scenario!.run();
      expect(outcome.passed).toBe(false);
      expect(outcome.failures.join(" ")).toContain(
        "owner B session was not created"
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
