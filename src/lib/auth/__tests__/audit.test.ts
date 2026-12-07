import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { clearAuthEvents, listAuthEvents, recordAuthEvent } from "../audit";

let tempDir = "";

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "telaah-auth-audit-"));
  vi.stubEnv("AUTH_EVENTS_FILE", path.join(tempDir, "events.jsonl"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(tempDir, { recursive: true, force: true });
});

describe("auth audit", () => {
  it("records success and failure events with request context", async () => {
    await recordAuthEvent({
      email: "Owner@Example.com",
      result: "success",
      ip: "203.0.113.9",
      userAgent: "Mozilla/5.0",
    });
    await recordAuthEvent({
      email: "other@example.com",
      result: "failure",
      reason: "not_allowed",
      ip: "203.0.113.10",
    });

    const events = await listAuthEvents(10);
    expect(events).toHaveLength(2);
    expect(events[0].result).toBe("failure");
    expect(events[0].reason).toBe("not_allowed");
    expect(events[1].email).toBe("owner@example.com");
    expect(events[1].ip).toBe("203.0.113.9");
  });

  it("bounds the number of returned events", async () => {
    for (let index = 0; index < 5; index += 1) {
      await recordAuthEvent({ email: `u${index}@example.com`, result: "success" });
    }
    expect(await listAuthEvents(3)).toHaveLength(3);
  });

  it("clears both current and rotated files", async () => {
    await recordAuthEvent({ email: "owner@example.com", result: "success" });
    await clearAuthEvents();
    expect(await listAuthEvents()).toEqual([]);
  });
});
