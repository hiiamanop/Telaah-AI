import { afterEach, describe, expect, it, vi } from "vitest";

const redisState = vi.hoisted(() => ({
  client: null as null | {
    eval: (...args: any[]) => Promise<number>;
    set?: (...args: any[]) => Promise<"OK" | null>;
  },
}));

vi.mock("../redis", () => ({
  getRedisReady: async () => redisState.client,
  getRedisClient: () => null,
}));

import {
  cacheCompareAndSet,
  cacheCompareAndSetMany,
  cacheGet,
  cacheSet,
  cacheSetIfAbsent,
} from "../json-cache";

let sequence = 0;
function key(name: string): string {
  sequence += 1;
  return `cas-test-${name}-${sequence}`;
}

afterEach(() => {
  redisState.client = null;
});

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

  it("writes every target key when the base matches", async () => {
    const base = key("many-base");
    const messages = key("many-messages");
    const display = key("many-display");
    await cacheSet(base, { version: 1 }, 60);
    await cacheSet(messages, ["old"], 60);

    await expect(
      cacheCompareAndSetMany(
        base,
        { version: 1 },
        [
          { key: base, value: { version: 2 } },
          { key: messages, value: ["new"] },
          { key: display, value: [] },
        ],
        60
      )
    ).resolves.toBe("ok");
    await expect(cacheGet(base)).resolves.toEqual({ version: 2 });
    await expect(cacheGet(messages)).resolves.toEqual(["new"]);
    await expect(cacheGet(display)).resolves.toEqual([]);
  });

  it("leaves every target untouched on conflict", async () => {
    const base = key("many-conflict");
    const messages = key("many-conflict-messages");
    await cacheSet(base, { version: 2 }, 60);
    await cacheSet(messages, ["fresh"], 60);

    await expect(
      cacheCompareAndSetMany(
        base,
        { version: 1 },
        [
          { key: base, value: { version: 3 } },
          { key: messages, value: ["stale"] },
        ],
        60
      )
    ).resolves.toBe("conflict");
    await expect(cacheGet(base)).resolves.toEqual({ version: 2 });
    await expect(cacheGet(messages)).resolves.toEqual(["fresh"]);
  });

  it("sends one redis eval with the base first and all values", async () => {
    const evalMock = vi.fn(async () => 1);
    redisState.client = { eval: evalMock };

    const base = key("many-redis-base");
    const messages = key("many-redis-messages");
    const display = key("many-redis-display");
    const expected = { version: 1 };
    const next = { version: 2 };

    await expect(
      cacheCompareAndSetMany(
        base,
        expected,
        [
          { key: base, value: next },
          { key: messages, value: ["new"] },
          { key: display, value: [] },
        ],
        60
      )
    ).resolves.toBe("ok");
    expect(evalMock).toHaveBeenCalledWith(
      expect.any(String),
      3,
      `telaah:cache:${base}`,
      `telaah:cache:${messages}`,
      `telaah:cache:${display}`,
      JSON.stringify(expected),
      JSON.stringify(next),
      JSON.stringify(["new"]),
      JSON.stringify([]),
      "60"
    );
  });

  it("rejects a write list that does not start with the base key", async () => {
    await expect(
      cacheCompareAndSetMany(
        "base",
        {},
        [{ key: "other", value: {} }],
        60
      )
    ).rejects.toThrow("base key first");
  });

  it("uses the redis eval path and maps ok, conflict, and missing", async () => {
    const store = new Map<string, string>();
    const evalMock = vi.fn(
      async (
        _script: string,
        _numKeys: number,
        redisKey: string,
        expected: string,
        next: string
      ) => {
        const current = store.get(redisKey);
        if (current === undefined) return 0;
        if (current !== expected) return -1;
        store.set(redisKey, next);
        return 1;
      }
    );
    redisState.client = { eval: evalMock };

    const k = key("redis");
    const fullKey = `telaah:cache:${k}`;
    const expected = { version: 1 };
    const next = { version: 2 };
    store.set(fullKey, JSON.stringify(expected));

    await expect(
      cacheCompareAndSet(k, expected, next, 60)
    ).resolves.toBe("ok");
    expect(store.get(fullKey)).toBe(JSON.stringify(next));
    expect(evalMock).toHaveBeenCalledWith(
      expect.any(String),
      1,
      fullKey,
      JSON.stringify(expected),
      JSON.stringify(next),
      "60"
    );

    store.set(fullKey, JSON.stringify({ version: 3 }));
    await expect(
      cacheCompareAndSet(k, next, { version: 3 }, 60)
    ).resolves.toBe("conflict");

    store.delete(fullKey);
    await expect(
      cacheCompareAndSet(k, next, { version: 3 }, 60)
    ).resolves.toBe("missing");
  });
});

describe("cache set-if-absent", () => {
  it("inserts once and reports the existing key afterwards", async () => {
    const k = key("insert");
    await expect(cacheSetIfAbsent(k, { version: 1 }, 60)).resolves.toBe(true);
    await expect(cacheSetIfAbsent(k, { version: 2 }, 60)).resolves.toBe(false);
    await expect(cacheGet(k)).resolves.toEqual({ version: 1 });
  });

  it("uses SET NX EX on the redis path", async () => {
    const store = new Map<string, string>();
    const setMock = vi.fn(
      async (redisKey: string, value: string) => {
        if (store.has(redisKey)) return null;
        store.set(redisKey, value);
        return "OK" as const;
      }
    );
    redisState.client = { eval: vi.fn(), set: setMock };

    const k = key("insert-redis");
    const value = { version: 1 };
    await expect(cacheSetIfAbsent(k, value, 60)).resolves.toBe(true);
    await expect(cacheSetIfAbsent(k, { version: 2 }, 60)).resolves.toBe(false);
    expect(setMock).toHaveBeenCalledWith(
      `telaah:cache:${k}`,
      JSON.stringify(value),
      "EX",
      60,
      "NX"
    );
  });
});
