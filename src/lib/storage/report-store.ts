import { getRedisReady } from "./redis";
import type { CompanyIntelligenceReport } from "@/lib/agent/types";

const PREFIX = "telaah:report:";
const TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_MEMORY_REPORTS = 24;

const memory = new Map<string, { value: CompanyIntelligenceReport; expiresAt: number }>();

function memoryKey(ownerId: string, id: string): string {
  return `${ownerId}:${id}`;
}

function memoryGet(ownerId: string, id: string): CompanyIntelligenceReport | null {
  const entry = memory.get(memoryKey(ownerId, id));
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory.delete(memoryKey(ownerId, id));
    return null;
  }
  return entry.value;
}

function memorySet(ownerId: string, id: string, report: CompanyIntelligenceReport): void {
  if (memory.size >= MAX_MEMORY_REPORTS) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  memory.set(memoryKey(ownerId, id), { value: report, expiresAt: Date.now() + TTL_SECONDS * 1000 });
}

/**
 * Store a generated report server-side so /api/qa can verify it came from the
 * analysis pipeline instead of trusting a client-supplied object.
 */
export async function putReport(
  ownerId: string,
  report: CompanyIntelligenceReport
): Promise<void> {
  memorySet(ownerId, report.id, report);
  const client = await getRedisReady(250);
  if (!client) return;
  try {
    await client.set(
      `${PREFIX}${ownerId}:${report.id}`,
      JSON.stringify(report),
      "EX",
      TTL_SECONDS
    );
  } catch {
    // The in-process store still covers this instance.
  }
}

export async function getReport(
  ownerId: string,
  id: string
): Promise<CompanyIntelligenceReport | null> {
  const client = await getRedisReady(250);
  if (client) {
    try {
      const raw = await client.get(`${PREFIX}${ownerId}:${id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CompanyIntelligenceReport;
        memorySet(ownerId, id, parsed);
        return parsed;
      }
    } catch {
      // Fall through to memory.
    }
  }
  return memoryGet(ownerId, id);
}

export async function deleteReport(
  ownerId: string,
  id: string
): Promise<void> {
  memory.delete(memoryKey(ownerId, id));
  const client = await getRedisReady(250);
  if (!client) return;
  try {
    await client.del(`${PREFIX}${ownerId}:${id}`);
  } catch {
    // Ignore cleanup failures.
  }
}
