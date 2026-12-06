import { NextResponse } from "next/server";
import { getRedisReady } from "@/lib/storage/redis";
import { getDocumentIndexSummary } from "@/lib/rag/service";
import { assessStockbitHealth } from "@/lib/market/stockbit-health";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CheckStatus = "ok" | "degraded" | "down" | "not_configured";

interface HealthCheck {
  status: CheckStatus;
  detail?: string;
  latencyMs?: number;
}

async function timed(
  fn: () => Promise<HealthCheck>
): Promise<HealthCheck> {
  const started = Date.now();
  try {
    const result = await fn();
    return { ...result, latencyMs: Date.now() - started };
  } catch (error) {
    return {
      status: "down",
      detail: error instanceof Error ? error.message : "check failed",
      latencyMs: Date.now() - started,
    };
  }
}

async function checkStockbit(): Promise<HealthCheck> {
  const base = (process.env.SCRAPER_URL || "").replace(/\/+$/, "");
  if (!base) return { status: "not_configured", detail: "SCRAPER_URL belum diset" };

  const response = await fetch(`${base}/v1/stockbit/status`, {
    signal: AbortSignal.timeout(3000),
    cache: "no-store",
  });
  if (!response.ok) {
    return { status: "down", detail: `HTTP ${response.status}` };
  }
  const status = (await response.json()) as Parameters<
    typeof assessStockbitHealth
  >[0];
  return assessStockbitHealth(status);
}

export async function GET() {
  const checks: Record<string, HealthCheck> = {};

  checks.app = {
    status: "ok",
    detail: "next.js",
    latencyMs: 0,
  };

  checks.redis = await timed(async () => {
    const client = await getRedisReady(600);
    if (!client) return { status: "down", detail: "tidak bisa connect" };
    await client.ping();
    return { status: "ok" };
  });

  checks.qdrant = await timed(async () => {
    const base = (process.env.QDRANT_URL || "http://localhost:6333").replace(
      /\/+$/,
      ""
    );
    const response = await fetch(
      `${base}/collections/telaah_intelligence_cache`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (response.status === 404) {
      return { status: "degraded", detail: "collection belum dibuat" };
    }
    if (!response.ok) {
      return { status: "down", detail: `HTTP ${response.status}` };
    }
    return { status: "ok" };
  });

  checks.scraper = await timed(async () => {
    const base = (process.env.SCRAPER_URL || "").replace(/\/+$/, "");
    if (!base) return { status: "not_configured" };
    const response = await fetch(`${base}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return { status: "down", detail: `HTTP ${response.status}` };
    return { status: "ok" };
  });

  checks.stockbit = await timed(checkStockbit);

  checks.documents = await timed(async () => {
    const summary = getDocumentIndexSummary();
    if (summary.chunks === 0) {
      return {
        status: "degraded",
        detail: "index dokumen belum dibangun",
      };
    }
    return {
      status: "ok",
      detail: `${summary.chunks} chunks · ${summary.version}`,
    };
  });

  const coreDown = ["redis", "qdrant"].some(
    (key) => checks[key]?.status === "down"
  );
  const degraded = Object.values(checks).some(
    (check) => check.status === "degraded" || check.status === "down"
  );

  return NextResponse.json(
    {
      ok: !coreDown,
      status: coreDown ? "down" : degraded ? "degraded" : "ok",
      version: process.env.APP_VERSION || "0.1.0",
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      checks,
    },
    { status: coreDown ? 503 : 200 }
  );
}
