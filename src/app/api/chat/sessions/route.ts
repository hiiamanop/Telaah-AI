import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import {
  clearChatSessions,
  listChatSessions,
} from "@/lib/chat/store";
import { publishChatEvent } from "@/lib/chat/events";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "chat", RATE_LIMIT_RULES.chat);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  return NextResponse.json(
    { success: true, sessions: await listChatSessions(ownerId) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "chat", RATE_LIMIT_RULES.chat);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const deleted = await clearChatSessions(ownerId);
  if (deleted > 0) {
    void publishChatEvent(ownerId, { type: "sessions_cleared" });
  }
  return NextResponse.json({ success: true, deleted });
}
