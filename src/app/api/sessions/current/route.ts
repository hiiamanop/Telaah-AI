import { NextRequest, NextResponse } from "next/server";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { getOwnerId, setOwnerCookie } from "@/lib/session/cookie";
import {
  createSession,
  deleteSession,
  getSession,
  newOwnerId,
  newSessionId,
} from "@/lib/session/store";
import { deleteSessionReport } from "@/lib/session/report";

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function validSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value);
}

function badSessionId(): NextResponse {
  return NextResponse.json(
    { error: "sessionId tidak valid." },
    { status: 400 }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    request,
    "sessions",
    RATE_LIMIT_RULES.sessions
  );
  if (limited) return limited;

  const body = await request.json().catch(() => ({}));
  const provided = (body as { sessionId?: unknown }).sessionId;
  if (provided !== undefined && !validSessionId(provided)) {
    return badSessionId();
  }

  const ownerId = getOwnerId(request) ?? newOwnerId();
  const sessionId = provided ?? newSessionId();
  const existing = await getSession(ownerId, sessionId);
  const session = existing ?? (await createSession(ownerId, sessionId));

  const response = NextResponse.json({ success: true, session });
  setOwnerCookie(response, ownerId);
  return response;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSessionId(sessionId)) return badSessionId();

  const ownerId = getOwnerId(request);
  if (!ownerId) {
    return NextResponse.json({ success: true, session: null });
  }

  return NextResponse.json({
    success: true,
    session: await getSession(ownerId, sessionId),
  });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSessionId(sessionId)) return badSessionId();

  const ownerId = getOwnerId(request);
  if (!ownerId) {
    return NextResponse.json({ success: true, deleted: false });
  }

  await deleteSession(ownerId, sessionId);
  await deleteSessionReport(ownerId, sessionId);
  return NextResponse.json({ success: true, deleted: true });
}
