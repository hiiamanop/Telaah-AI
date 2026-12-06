import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  answerTheoryQuestion: vi.fn(async (question: string) =>
    question.includes("RSI") || question.includes("rasio perbankan")
      ? {
          answer: question.includes("RSI")
            ? "RSI mengukur momentum. [theory_test]"
            : "Penjelasan teori. [theory_test]",
          citations: ["theory_test"],
          hits: [],
          usedFallback: false,
        }
      : null
  ),
}));

vi.mock("@/lib/theory/answer", () => ({
  answerTheoryQuestion: mocks.answerTheoryQuestion,
}));

vi.mock("@/lib/agent/classifier", () => ({
  classifyInputAndExtractClaims: async () => ({
    symbol: "",
    intent: "company_overview",
    isAmbiguous: true,
    claims: [],
    explanation: "test",
  }),
}));

import { POST } from "../analyze/route";

function request(prompt: string): Request {
  return new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  });
}

describe("/api/analyze theory route", () => {
  it("answers a no-symbol conceptual question from theory", async () => {
    const response = await POST(request("Apa itu RSI?") as any);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.assistantMessage).toContain("RSI");
    expect(body.assistantMessage).toContain("theory_test");
    expect(body.needsConfirmation).toBeUndefined();
  });

  it("keeps the normal no-symbol response for a non-theory prompt", async () => {
    const response = await POST(request("rekomendasi saham teknologi") as any);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.assistantMessage).toContain("kode 4 huruf");
    expect(mocks.answerTheoryQuestion).toHaveBeenCalledWith(
      "rekomendasi saham teknologi"
    );
  });

  it("answers a bank concept before the bank shortlist shortcut", async () => {
    const response = await POST(request("Apa itu rasio perbankan?") as any);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.assistantMessage).toContain("Penjelasan teori");
    expect(body.assistantMessage).not.toContain("shortlist");
  });
});
