import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import {
  MAX_CHAT_SESSION_BYTES,
  deleteChatSession,
  getChatSession,
  patchChatSession,
  putChatSession,
} from "@/lib/chat/store";
import { publishChatEvent } from "@/lib/chat/events";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "chat", RATE_LIMIT_RULES.chat);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const session = await getChatSession(ownerId, id);
  if (!session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  return NextResponse.json(
    { success: true, session },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function PUT(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "chat", RATE_LIMIT_RULES.chat);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (Number(req.headers.get("content-length") ?? 0) > MAX_CHAT_SESSION_BYTES) {
    return NextResponse.json({ error: "Session is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    const summary = await putChatSession(ownerId, id, body);
    void publishChatEvent(ownerId, {
      type: "session_saved",
      sessionId: id,
      summary,
    });
    return NextResponse.json({ success: true, session: summary });
  } catch (error: any) {
    const status = error?.message === "Chat session is too large." ? 413 : 400;
    return NextResponse.json(
      { error: error?.message || "Failed to save session." },
      { status }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "chat", RATE_LIMIT_RULES.chat);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: { isPinned?: boolean; title?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { id } = await context.params;
  const summary = await patchChatSession(ownerId, id, {
    isPinned: typeof body.isPinned === "boolean" ? body.isPinned : undefined,
    title: typeof body.title === "string" ? body.title : undefined,
  });
  if (!summary) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }
  void publishChatEvent(ownerId, {
    type: "session_pinned",
    sessionId: id,
    isPinned: summary.isPinned,
  });
  return NextResponse.json({ success: true, session: summary });
}

export async function DELETE(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "chat", RATE_LIMIT_RULES.chat);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await deleteChatSession(ownerId, id);
  if (deleted) {
    void publishChatEvent(ownerId, { type: "session_deleted", sessionId: id });
  }
  return NextResponse.json({ success: true, deleted });
}
