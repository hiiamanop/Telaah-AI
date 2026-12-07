import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { clearAuthEvents, listAuthEvents } from "@/lib/auth/audit";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "ops", RATE_LIMIT_RULES.ops);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const rawLimit = Number(new URL(req.url).searchParams.get("limit") || 50);
  const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
  return NextResponse.json(
    { success: true, events: await listAuthEvents(limit) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "ops", RATE_LIMIT_RULES.ops);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  await clearAuthEvents();
  return NextResponse.json({ success: true });
}
