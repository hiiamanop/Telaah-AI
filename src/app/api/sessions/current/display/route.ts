import { NextRequest, NextResponse } from "next/server";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { getOwnerId } from "@/lib/session/cookie";
import { sanitizeDisplayMessages } from "@/lib/session/display";
import { getSession, mutateSession } from "@/lib/session/store";

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function validSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value);
}

function privateJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    request,
    "sessions",
    RATE_LIMIT_RULES.sessions
  );
  if (limited) return limited;

  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSessionId(sessionId)) {
    return privateJson({ error: "sessionId tidak valid." }, 400);
  }

  const ownerId = getOwnerId(request);
  if (!ownerId) {
    return privateJson({ success: true, displayMessages: [] });
  }

  const session = await getSession(ownerId, sessionId);
  return privateJson({
    success: true,
    displayMessages: session?.displayMessages ?? [],
  });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    request,
    "sessions",
    RATE_LIMIT_RULES.sessions
  );
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  const sessionId = (body as { sessionId?: unknown } | null)?.sessionId;
  if (!validSessionId(sessionId)) {
    return privateJson({ error: "sessionId tidak valid." }, 400);
  }

  const sanitized = sanitizeDisplayMessages(
    (body as { displayMessages?: unknown }).displayMessages
  );
  if (!sanitized.ok) {
    return privateJson(
      { error: "Display tidak valid." },
      sanitized.reason === "too_large" ? 413 : 400
    );
  }

  const ownerId = getOwnerId(request);
  if (!ownerId) {
    return privateJson({ error: "Sesi tidak ditemukan." }, 404);
  }

  const existing = await getSession(ownerId, sessionId);
  if (!existing) {
    return privateJson({ error: "Sesi tidak ditemukan." }, 404);
  }

  const updated = await mutateSession(ownerId, sessionId, (session) => ({
    ...session,
    displayMessages: sanitized.messages,
  }));
  if (!updated) {
    return privateJson(
      { error: "Sesi sedang diperbarui.", code: "session_conflict" },
      409
    );
  }

  return privateJson({
    success: true,
    displayMessages: updated.displayMessages ?? [],
    version: updated.version,
  });
}
