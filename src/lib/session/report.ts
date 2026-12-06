import { createHash } from "node:crypto";
import type { CompanyIntelligenceReport } from "@/lib/agent/types";
import { cacheDel, cacheGet, cacheSet } from "@/lib/storage/json-cache";
import { SESSION_TTL_SECONDS } from "./store";

function reportKey(ownerId: string, sessionId: string): string {
  return `session-report:${ownerId}:${sessionId}`;
}

export function reportIdFor(report: CompanyIntelligenceReport): string {
  return createHash("sha256")
    .update(JSON.stringify(report))
    .digest("hex")
    .slice(0, 24);
}

export async function storeSessionReport(
  ownerId: string,
  sessionId: string,
  report: CompanyIntelligenceReport
): Promise<string> {
  await cacheSet(reportKey(ownerId, sessionId), report, SESSION_TTL_SECONDS);
  return reportIdFor(report);
}

export async function getSessionReport(
  ownerId: string,
  sessionId: string
): Promise<CompanyIntelligenceReport | null> {
  return cacheGet<CompanyIntelligenceReport>(reportKey(ownerId, sessionId));
}

export async function deleteSessionReport(
  ownerId: string,
  sessionId: string
): Promise<void> {
  await cacheDel(reportKey(ownerId, sessionId));
}
