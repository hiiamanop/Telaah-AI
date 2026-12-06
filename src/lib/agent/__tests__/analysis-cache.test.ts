import { describe, expect, it } from "vitest";
import { exactTerminalKey } from "../analysis-service";

describe("analysis exact cache scoping", () => {
  it("separates the same prompt across sessions", () => {
    const first = exactTerminalKey("Analisis BBCA", "quick", "BBCA", "rag-v1", "chat_1");
    const second = exactTerminalKey("Analisis BBCA", "quick", "BBCA", "rag-v1", "chat_2");
    expect(first).not.toBe(second);
  });

  it("keeps the same key for the same session", () => {
    const first = exactTerminalKey("Analisis BBCA", "quick", "BBCA", "rag-v1", "chat_1");
    const second = exactTerminalKey("Analisis BBCA", "quick", "BBCA", "rag-v1", "chat_1");
    expect(first).toBe(second);
  });

  it("supports session-agnostic evaluation callers", () => {
    const first = exactTerminalKey("Analisis BBCA", "quick", "BBCA", "rag-v1");
    const second = exactTerminalKey("Analisis BBCA", "quick", "BBCA", "rag-v1");
    expect(first).toBe(second);
  });

  it("does not let a literal session id named global collide with global scope", () => {
    const global = exactTerminalKey("Analisis BBCA", "quick", "BBCA", "rag-v1");
    const named = exactTerminalKey(
      "Analisis BBCA",
      "quick",
      "BBCA",
      "rag-v1",
      "global"
    );
    expect(named).not.toBe(global);
  });
});
