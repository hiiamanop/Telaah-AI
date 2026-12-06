import { createHash } from "node:crypto";
import { getRedisReady } from "./redis";

const PREFIX = "telaah:cache:";
const MAX_MEMORY_ENTRIES = 200;

interface MemoryEntry {
  value: unknown;
  expiresAt: number;
}

const memory = new Map<string, MemoryEntry>();
const inFlight = new Map<string, Promise<unknown>>();

export function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function memoryGet<T>(key: string): T | null {
  const entry = memory.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory.delete(key);
    return null;
  }
  return entry.value as T;
}

function memorySet<T>(key: string, value: T, ttlSeconds: number): void {
  if (memory.size >= MAX_MEMORY_ENTRIES) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  memory.set(key, {
    value,
    expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
  });
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const fullKey = `${PREFIX}${key}`;
  const client = await getRedisReady(250);
  if (client) {
    try {
      const raw = await client.get(fullKey);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      // Fall back to the in-process cache below.
    }
  }
  return memoryGet<T>(fullKey);
}

export async function cacheSet<T>(
  key: string,
  value: T,
  ttlSeconds: number
): Promise<void> {
  const fullKey = `${PREFIX}${key}`;
  memorySet(fullKey, value, ttlSeconds);
  const client = await getRedisReady(250);
  if (!client) return;
  try {
    await client.set(fullKey, JSON.stringify(value), "EX", Math.max(1, ttlSeconds));
  } catch {
    // The in-process cache still serves this instance.
  }
}

export async function cacheSetIfAbsent<T>(
  key: string,
  value: T,
  ttlSeconds: number
): Promise<boolean> {
  const fullKey = `${PREFIX}${key}`;
  const ttl = Math.max(1, ttlSeconds);

  const client = await getRedisReady(250);
  if (client) {
    try {
      const result = await client.set(
        fullKey,
        JSON.stringify(value),
        "EX",
        ttl,
        "NX"
      );
      if (result === "OK") {
        memorySet(fullKey, value, ttl);
        return true;
      }
      return false;
    } catch {
      // Fall back to the in-process insert below.
    }
  }

  if (memoryGet<T>(fullKey) !== null) return false;
  memorySet(fullKey, value, ttl);
  return true;
}

export type CacheCasResult = "ok" | "conflict" | "missing";

export interface CacheWrite {
  key: string;
  value: unknown;
}

const CAS_SCRIPT = `
local current = redis.call("GET", KEYS[1])
if not current then return 0 end
if current ~= ARGV[1] then return -1 end
redis.call("SET", KEYS[1], ARGV[2], "EX", tonumber(ARGV[#ARGV]))
return 1
`;

const CAS_MANY_SCRIPT = `
local current = redis.call("GET", KEYS[1])
if not current then return 0 end
if current ~= ARGV[1] then return -1 end
local ttl = ARGV[#ARGV]
for i = 2, #KEYS do
  redis.call("SET", KEYS[i], ARGV[i + 1], "EX", tonumber(ttl))
end
return 1
`;

/**
 * Replace a cached value only when the stored snapshot still matches
 * `expected`. Redis compares the serialized value atomically; the in-process
 * fallback compares and writes in one synchronous block.
 */
export async function cacheCompareAndSet<T>(
  key: string,
  expected: T,
  next: T,
  ttlSeconds: number
): Promise<CacheCasResult> {
  const fullKey = `${PREFIX}${key}`;
  const expectedJson = JSON.stringify(expected);
  const nextJson = JSON.stringify(next);
  const ttl = Math.max(1, ttlSeconds);

  const client = await getRedisReady(250);
  if (client) {
    try {
      const result = Number(
        await client.eval(
          CAS_SCRIPT,
          1,
          fullKey,
          expectedJson,
          nextJson,
          String(ttl)
        )
      );
      if (result === 1) {
        memorySet(fullKey, next, ttl);
        return "ok";
      }
      if (result === 0) {
        memory.delete(fullKey);
        return "missing";
      }
      return "conflict";
    } catch {
      // Fall back to the in-process compare-and-set below.
    }
  }

  const current = memoryGet<T>(fullKey);
  if (current === null) return "missing";
  if (JSON.stringify(current) !== expectedJson) return "conflict";
  memorySet(fullKey, next, ttl);
  return "ok";
}

/**
 * Compare the base key and write every listed key atomically. `writes` must
 * start with the base key. Redis applies all writes in one script; the memory
 * fallback applies them in one block.
 */
export async function cacheCompareAndSetMany(
  baseKey: string,
  expectedBase: unknown,
  writes: CacheWrite[],
  ttlSeconds: number
): Promise<CacheCasResult> {
  const fullBaseKey = `${PREFIX}${baseKey}`;
  const expectedJson = JSON.stringify(expectedBase);
  const ttl = Math.max(1, ttlSeconds);
  if (writes[0]?.key !== baseKey) {
    throw new Error("cacheCompareAndSetMany requires the base key first");
  }
  const targetKeys = writes
    .slice(1)
    .map((write) => `${PREFIX}${write.key}`);
  const targetJson = writes.map((write) => JSON.stringify(write.value));

  const client = await getRedisReady(250);
  if (client) {
    try {
      const result = Number(
        await client.eval(
          CAS_MANY_SCRIPT,
          1 + targetKeys.length,
          fullBaseKey,
          ...targetKeys,
          expectedJson,
          ...targetJson,
          String(ttl)
        )
      );
      if (result === 1) {
        for (const write of writes) {
          memorySet(`${PREFIX}${write.key}`, write.value, ttl);
        }
        return "ok";
      }
      if (result === 0) {
        memory.delete(fullBaseKey);
        return "missing";
      }
      return "conflict";
    } catch {
      // Fall back to the in-process compare-and-set below.
    }
  }

  const current = memoryGet<unknown>(fullBaseKey);
  if (current === null) return "missing";
  if (JSON.stringify(current) !== expectedJson) return "conflict";
  for (const write of writes) {
    memorySet(`${PREFIX}${write.key}`, write.value, ttl);
  }
  return "ok";
}

export async function cacheDel(key: string): Promise<void> {
  const fullKey = `${PREFIX}${key}`;
  memory.delete(fullKey);
  const client = await getRedisReady(250);
  if (!client) return;
  try {
    await client.del(fullKey);
  } catch {
    // Ignore cache invalidation failures.
  }
}

export async function cached<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>
): Promise<{ value: T; hit: boolean }> {
  const existing = await cacheGet<T>(key);
  if (existing !== null && existing !== undefined) {
    return { value: existing, hit: true };
  }

  const running = inFlight.get(key);
  if (running) {
    return { value: (await running) as T, hit: false };
  }

  const job = (async () => {
    const value = await loader();
    if (value !== null && value !== undefined) {
      await cacheSet(key, value, ttlSeconds);
    }
    return value;
  })();
  inFlight.set(key, job);
  try {
    return { value: await job, hit: false };
  } finally {
    inFlight.delete(key);
  }
}
