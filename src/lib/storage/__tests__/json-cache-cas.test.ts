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
  cacheCompareAndSetAndDelete,
  cacheCompareAndSetMany,
  cacheGet,
  cacheSetManyIfAbsent,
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
    const evalMock = vi.fn(async (..._args: unknown[]) => 1);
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
    const script = String(evalMock.mock.calls[0][0]);
    expect(script).toContain("for i = 1, #KEYS");
    expect(script).toContain('SET", KEYS[i], ARGV[i + 1]');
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

describe("cache migration compare-and-delete", () => {
  it("writes targets and deletes the legacy source", async () => {
    const legacy = key("migrate-legacy");
    const meta = key("migrate-meta");
    const messages = key("migrate-messages");
    await cacheSet(legacy, { version: 1 }, 60);

    await expect(
      cacheCompareAndSetAndDelete(
        legacy,
        { version: 1 },
        [
          { key: meta, value: { version: 1 } },
          { key: messages, value: ["hello"] },
        ],
        60
      )
    ).resolves.toBe("ok");
    await expect(cacheGet(legacy)).resolves.toBeNull();
    await expect(cacheGet(meta)).resolves.toEqual({ version: 1 });
    await expect(cacheGet(messages)).resolves.toEqual(["hello"]);
  });

  it("keeps the legacy source on conflict", async () => {
    const legacy = key("migrate-conflict");
    const meta = key("migrate-conflict-meta");
    await cacheSet(legacy, { version: 2 }, 60);

    await expect(
      cacheCompareAndSetAndDelete(
        legacy,
        { version: 1 },
        [{ key: meta, value: { version: 1 } }],
        60
      )
    ).resolves.toBe("conflict");
    await expect(cacheGet(legacy)).resolves.toEqual({ version: 2 });
    await expect(cacheGet(meta)).resolves.toBeNull();
  });
});

describe("cache set-many-if-absent", () => {
  it("inserts all keys once and keeps the first writer", async () => {
    const first = key("many-insert");
    const second = key("many-insert-child");
    await expect(
      cacheSetManyIfAbsent(
        [
          { key: first, value: { version: 1 } },
          { key: second, value: [] },
        ],
        60
      )
    ).resolves.toBe(true);
    await expect(
      cacheSetManyIfAbsent(
        [
          { key: first, value: { version: 2 } },
          { key: second, value: ["stale"] },
        ],
        60
      )
    ).resolves.toBe(false);
    await expect(cacheGet(first)).resolves.toEqual({ version: 1 });
    await expect(cacheGet(second)).resolves.toEqual([]);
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
