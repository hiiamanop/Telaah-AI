import { NextRequest, NextResponse } from "next/server";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { getOwnerId } from "@/lib/session/cookie";
import { listSessionSummaries } from "@/lib/session/store";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    request,
    "sessions",
    RATE_LIMIT_RULES.sessions
  );
  if (limited) return limited;

  const ownerId = getOwnerId(request);
  if (!ownerId) {
    return NextResponse.json({ success: true, sessions: [] });
  }

  return NextResponse.json({
    success: true,
    sessions: await listSessionSummaries(ownerId),
  });
}
