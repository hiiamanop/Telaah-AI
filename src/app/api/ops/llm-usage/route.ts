import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { getLlmUsageSummary } from "@/lib/observability/llm-usage";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "ops", RATE_LIMIT_RULES.ops);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const rawDays = Number(new URL(req.url).searchParams.get("days") || 7);
  const days = Number.isFinite(rawDays) ? rawDays : 7;

  return NextResponse.json(
    { success: true, usage: await getLlmUsageSummary(days) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
