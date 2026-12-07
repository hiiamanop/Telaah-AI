import { randomUUID } from "node:crypto";
import { getRedisReady } from "@/lib/storage/redis";

export interface LlmUsageEvent {
  id: string;
  timestamp: string;
  provider: string;
  model: string;
  operation: string;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  latencyMs: number;
  costUsd: number;
}

export interface UsageBucket {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  avgLatencyMs: number;
}

export interface LlmUsageSummary {
  generatedAt: string;
  days: number;
  totals: UsageBucket & { p95LatencyMs: number };
  byModel: Array<UsageBucket & { model: string }>;
  byOperation: Array<UsageBucket & { operation: string }>;
  byDay: Array<UsageBucket & { date: string }>;
  recent: LlmUsageEvent[];
}

const REDIS_KEY = "telaah:llm:usage:events";
const MAX_EVENTS = 500;
const TTL_SECONDS = 30 * 24 * 3600;
const memoryEvents: LlmUsageEvent[] = [];

function estimateCost(
  promptTokens: number | null,
  completionTokens: number | null
): number {
  const inputPrice = Number(process.env.LLM_INPUT_PRICE_PER_M || 0);
  const outputPrice = Number(process.env.LLM_OUTPUT_PRICE_PER_M || 0);
  const promptCost =
    promptTokens && Number.isFinite(inputPrice)
      ? (promptTokens / 1_000_000) * inputPrice
      : 0;
  const completionCost =
    completionTokens && Number.isFinite(outputPrice)
      ? (completionTokens / 1_000_000) * outputPrice
      : 0;
  return Number((promptCost + completionCost).toFixed(6));
}

function remember(event: LlmUsageEvent): void {
  memoryEvents.unshift(event);
  if (memoryEvents.length > MAX_EVENTS) {
    memoryEvents.length = MAX_EVENTS;
  }
}

export async function recordLlmUsage(input: {
  provider: string;
  model: string;
  operation: string;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  latencyMs: number;
}): Promise<void> {
  const event: LlmUsageEvent = {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    provider: input.provider,
    model: input.model,
    operation: input.operation,
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
    totalTokens: input.totalTokens,
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
    costUsd: estimateCost(input.promptTokens, input.completionTokens),
  };

  remember(event);

  try {
    const client = await getRedisReady(200);
    if (!client) return;
    await client.lpush(REDIS_KEY, JSON.stringify(event));
    await client.ltrim(REDIS_KEY, 0, MAX_EVENTS - 1);
    await client.expire(REDIS_KEY, TTL_SECONDS);
  } catch {
    // The in-process list still feeds the dashboard for this instance.
  }
}

async function readEvents(limit = MAX_EVENTS): Promise<LlmUsageEvent[]> {
  try {
    const client = await getRedisReady(200);
    if (client) {
      const raw = await client.lrange(REDIS_KEY, 0, Math.max(0, limit - 1));
      const parsed = raw
        .map((item) => {
          try {
            return JSON.parse(item) as LlmUsageEvent;
          } catch {
            return null;
          }
        })
        .filter((item): item is LlmUsageEvent => Boolean(item));
      if (parsed.length > 0) return parsed;
    }
  } catch {
    // Fall back to memory.
  }
  return memoryEvents.slice(0, limit);
}

function emptyBucket(): UsageBucket {
  return {
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    costUsd: 0,
    avgLatencyMs: 0,
  };
}

function toBucket(
  events: LlmUsageEvent[],
  withP95 = false
): UsageBucket & { p95LatencyMs?: number } {
  const bucket = emptyBucket();
  const latencies: number[] = [];
  for (const event of events) {
    bucket.calls += 1;
    bucket.promptTokens += event.promptTokens ?? 0;
    bucket.completionTokens += event.completionTokens ?? 0;
    bucket.totalTokens +=
      event.totalTokens ??
      (event.promptTokens ?? 0) + (event.completionTokens ?? 0);
    bucket.costUsd += event.costUsd;
    latencies.push(event.latencyMs);
  }
  bucket.avgLatencyMs =
    latencies.length === 0
      ? 0
      : Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length);
  bucket.costUsd = Number(bucket.costUsd.toFixed(6));

  if (!withP95) return bucket as UsageBucket & { p95LatencyMs?: number };
  const sorted = [...latencies].sort((a, b) => a - b);
  const p95 =
    sorted.length === 0
      ? 0
      : sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  return { ...bucket, p95LatencyMs: p95 };
}

function groupBy(
  events: LlmUsageEvent[],
  key: (event: LlmUsageEvent) => string
): Map<string, LlmUsageEvent[]> {
  const groups = new Map<string, LlmUsageEvent[]>();
  for (const event of events) {
    const value = key(event);
    const list = groups.get(value) ?? [];
    list.push(event);
    groups.set(value, list);
  }
  return groups;
}

export async function getLlmUsageSummary(days = 7): Promise<LlmUsageSummary> {
  const boundedDays = Math.max(1, Math.min(30, Math.floor(days)));
  const cutoff = Date.now() - boundedDays * 86_400_000;
  const all = await readEvents();
  const events = all.filter(
    (event) => Date.parse(event.timestamp) >= cutoff
  );

  const totals = toBucket(events, true) as UsageBucket & { p95LatencyMs: number };

  const byModel = [...groupBy(events, (event) => event.model).entries()]
    .map(([model, list]) => ({ model, ...toBucket(list) }))
    .sort((left, right) => right.calls - left.calls);

  const byOperation = [...groupBy(events, (event) => event.operation).entries()]
    .map(([operation, list]) => ({ operation, ...toBucket(list) }))
    .sort((left, right) => right.calls - left.calls);

  const byDay = [...groupBy(events, (event) => event.timestamp.slice(0, 10)).entries()]
    .map(([date, list]) => ({ date, ...toBucket(list) }))
    .sort((left, right) => left.date.localeCompare(right.date));

  return {
    generatedAt: new Date().toISOString(),
    days: boundedDays,
    totals,
    byModel,
    byOperation,
    byDay,
    recent: events.slice(0, 50),
  };
}

export function clearLlmUsageMemory(): void {
  memoryEvents.length = 0;
}
