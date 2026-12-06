import { NextRequest, NextResponse } from "next/server";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { getOwnerId } from "@/lib/session/cookie";
import { deleteSessionReport } from "@/lib/session/report";
import {
  deleteAllSessions,
  listSessionSummaries,
} from "@/lib/session/store";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    request,
    "sessions",
    RATE_LIMIT_RULES.sessions
  );
  if (limited) return limited;

  const ownerId = getOwnerId(request);
  if (!ownerId) {
    return NextResponse.json(
      { success: true, sessions: [] },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  return NextResponse.json(
    {
      success: true,
      sessions: await listSessionSummaries(ownerId),
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    request,
    "sessions",
    RATE_LIMIT_RULES.sessions
  );
  if (limited) return limited;

  const ownerId = getOwnerId(request);
  if (!ownerId) {
    return NextResponse.json({ success: true, deleted: 0 });
  }

  const ids = await deleteAllSessions(ownerId);
  await Promise.all(
    ids.map((sessionId) => deleteSessionReport(ownerId, sessionId))
  );
  return NextResponse.json({ success: true, deleted: ids.length });
}
