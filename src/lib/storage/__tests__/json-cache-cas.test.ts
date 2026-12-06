import { describe, expect, it, vi } from "vitest";

vi.mock("../redis", () => ({
  getRedisReady: async () => null,
  getRedisClient: () => null,
}));

import {
  cacheCompareAndSet,
  cacheGet,
  cacheSet,
} from "../json-cache";

let sequence = 0;
function key(name: string): string {
  sequence += 1;
  return `cas-test-${name}-${sequence}`;
}

describe("cache compare-and-set", () => {
  it("replaces the value when the expected snapshot matches", async () => {
    const k = key("ok");
    await cacheSet(k, { version: 1, value: "old" }, 60);

    await expect(
      cacheCompareAndSet(k, { version: 1, value: "old" }, { version: 2, value: "new" }, 60)
    ).resolves.toBe("ok");
    await expect(cacheGet(k)).resolves.toEqual({ version: 2, value: "new" });
  });

  it("does not overwrite a newer value", async () => {
    const k = key("conflict");
    await cacheSet(k, { version: 2, value: "new" }, 60);

    await expect(
      cacheCompareAndSet(k, { version: 1, value: "old" }, { version: 2, value: "stale" }, 60)
    ).resolves.toBe("conflict");
    await expect(cacheGet(k)).resolves.toEqual({ version: 2, value: "new" });
  });

  it("reports a missing key", async () => {
    await expect(
      cacheCompareAndSet(key("missing"), { version: 1 }, { version: 2 }, 60)
    ).resolves.toBe("missing");
  });
});
