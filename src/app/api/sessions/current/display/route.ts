import { NextRequest, NextResponse } from "next/server";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { getOwnerId } from "@/lib/session/cookie";
import { sanitizeDisplayMessages } from "@/lib/session/display";
import {
  SessionConflictError,
  getSession,
  mutateSession,
} from "@/lib/session/store";

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_REQUEST_BYTES = 2_500_000;

class DisplayEpochConflict extends Error {}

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
    return privateJson({
      success: true,
      displayMessages: [],
      displayEpoch: 0,
    });
  }

  const session = await getSession(ownerId, sessionId);
  return privateJson({
    success: true,
    displayMessages: session?.displayMessages ?? [],
    displayEpoch: session?.displayEpoch ?? 0,
  });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    request,
    "sessions",
    RATE_LIMIT_RULES.sessions
  );
  if (limited) return limited;

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return privateJson({ error: "Display terlalu besar." }, 413);
  }

  const body = await request.json().catch(() => null);
  const sessionId = (body as { sessionId?: unknown } | null)?.sessionId;
  if (!validSessionId(sessionId)) {
    return privateJson({ error: "sessionId tidak valid." }, 400);
  }

  const expectedEpoch = (body as { expectedEpoch?: unknown }).expectedEpoch;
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
  try {
    const updated = await mutateSession(ownerId, sessionId, (session) => {
      if (
        typeof expectedEpoch === "number" &&
        expectedEpoch !== (session.displayEpoch ?? 0)
      ) {
        throw new DisplayEpochConflict();
      }
      return {
        ...session,
        displayMessages: sanitized.messages,
      };
    });
    if (!updated) {
      return privateJson(
        { error: "Sesi sedang diperbarui.", code: "session_conflict" },
        409
      );
    }

    return privateJson({
      success: true,
      displayMessages: updated.displayMessages ?? [],
      displayEpoch: updated.displayEpoch ?? 0,
      version: updated.version,
    });
  } catch (error) {
    if (error instanceof DisplayEpochConflict) {
      return privateJson(
        { error: "Display sudah berubah.", code: "display_conflict" },
        409
      );
    }
    if (error instanceof SessionConflictError) {
      return privateJson(
        { error: "Sesi sedang diperbarui.", code: "session_conflict" },
        409
      );
    }
    throw error;
  }
}
