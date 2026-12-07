import { NextResponse } from "next/server";
import { getRedisReady } from "@/lib/storage/redis";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Status = "ok" | "degraded" | "down";

async function llmCheck(): Promise<{ status: Status; detail: string }> {
  const provider = (process.env.LLM_PROVIDER || "openrouter").toLowerCase();
  const style = (
    process.env.LLM_API_STYLE ||
    (provider === "local" || provider === "ollama" ? "ollama" : "openai")
  ).toLowerCase();
  const model = process.env.LLM_MODEL || process.env.OPENROUTER_MODEL || "";

  if (style === "ollama") {
    const base = (process.env.LLM_BASE_URL || "http://127.0.0.1:11434")
      .replace(/\/v1$/i, "")
      .replace(/\/+$/, "");
    try {
      const response = await fetch(`${base}/api/tags`, {
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) {
        return { status: "down", detail: `Ollama HTTP ${response.status}` };
      }
      const data = await response.json();
      const names = Array.isArray(data.models)
        ? data.models.map((item: any) => String(item.name || ""))
        : [];
      if (model && !names.includes(model)) {
        return { status: "down", detail: `model ${model} tidak ada` };
      }
      return { status: "ok", detail: model || "ollama" };
    } catch (error) {
      return {
        status: "down",
        detail: error instanceof Error ? error.message : "ollama unreachable",
      };
    }
  }

  return process.env.OPENROUTER_API_KEY
    ? { status: "ok", detail: "openrouter key configured" }
    : { status: "down", detail: "OPENROUTER_API_KEY belum diset" };
}

async function redisCheck(): Promise<Status> {
  try {
    const client = await getRedisReady(300);
    if (!client) return "degraded";
    await client.ping();
    return "ok";
  } catch {
    return "degraded";
  }
}

async function httpCheck(url: string): Promise<Status> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return response.ok ? "ok" : "degraded";
  } catch {
    return "degraded";
  }
}

export async function GET(): Promise<NextResponse> {
  const [llm, redis, qdrant, scraper] = await Promise.all([
    llmCheck(),
    redisCheck(),
    httpCheck(
      `${(process.env.QDRANT_URL || "http://127.0.0.1:6333").replace(/\/+$/, "")}/healthz`
    ),
    process.env.SCRAPER_URL
      ? httpCheck(`${process.env.SCRAPER_URL.replace(/\/+$/, "")}/health`)
      : Promise.resolve<Status>("degraded"),
  ]);

  const checks = {
    app: "ok" as Status,
    llm: llm.status,
    redis,
    qdrant,
    scraper,
  };
  const ready = llm.status === "ok";
  const degraded = Object.values(checks).some((status) => status !== "ok");

  return NextResponse.json(
    {
      ok: ready,
      status: ready ? (degraded ? "degraded" : "ready") : "not_ready",
      timestamp: new Date().toISOString(),
      checks,
      llmDetail: llm.detail,
    },
    {
      status: ready ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
