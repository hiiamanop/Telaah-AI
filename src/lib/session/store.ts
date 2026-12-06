import { randomUUID } from "node:crypto";
import { cacheDel, cacheGet, cacheSet } from "@/lib/storage/json-cache";
import type { SessionContext, SessionMessage } from "./types";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const MAX_SESSION_MESSAGES = 20;

function sessionKey(ownerId: string, sessionId: string): string {
  return `session:${ownerId}:${sessionId}`;
}

function expiryIso(now = Date.now()): string {
  return new Date(now + SESSION_TTL_SECONDS * 1000).toISOString();
}

export function newOwnerId(): string {
  return randomUUID();
}

export function newSessionId(): string {
  return `chat_${randomUUID()}`;
}

export async function createSession(
  ownerId: string,
  sessionId: string = newSessionId()
): Promise<SessionContext> {
  const now = new Date().toISOString();
  const session: SessionContext = {
    id: sessionId,
    ownerId,
    activeSymbol: null,
    activeReportId: null,
    summary: "",
    messages: [],
    claims: [],
    preferences: {},
    version: 1,
    createdAt: now,
    updatedAt: now,
    expiresAt: expiryIso(),
  };
  await cacheSet(sessionKey(ownerId, sessionId), session, SESSION_TTL_SECONDS);
  return session;
}

export async function getSession(
  ownerId: string,
  sessionId: string
): Promise<SessionContext | null> {
  const session = await cacheGet<SessionContext>(
    sessionKey(ownerId, sessionId)
  );
  if (!session) return null;
  if (session.ownerId !== ownerId || session.id !== sessionId) return null;
  if (Date.parse(session.expiresAt) <= Date.now()) {
    await cacheDel(sessionKey(ownerId, sessionId));
    return null;
  }
  return session;
}

export async function saveSession(
  session: SessionContext
): Promise<SessionContext> {
  const next: SessionContext = {
    ...session,
    version: session.version + 1,
    updatedAt: new Date().toISOString(),
    expiresAt: expiryIso(),
  };
  await cacheSet(
    sessionKey(next.ownerId, next.id),
    next,
    SESSION_TTL_SECONDS
  );
  return next;
}

export async function appendSessionMessages(
  ownerId: string,
  sessionId: string,
  messages: SessionMessage[]
): Promise<SessionContext | null> {
  const session = await getSession(ownerId, sessionId);
  if (!session) return null;
  return saveSession({
    ...session,
    messages: [...session.messages, ...messages].slice(-MAX_SESSION_MESSAGES),
  });
}

export async function resetSession(
  ownerId: string,
  sessionId: string,
  activeSymbol: string
): Promise<SessionContext> {
  const session = await getSession(ownerId, sessionId);
  if (!session) {
    const created = await createSession(ownerId, sessionId);
    return saveSession({
      ...created,
      activeSymbol: activeSymbol.toUpperCase(),
      activeReportId: null,
    });
  }
  return saveSession({
    ...session,
    activeSymbol: activeSymbol.toUpperCase(),
    activeReportId: null,
    summary: "",
    messages: [],
    claims: [],
  });
}

export async function deleteSession(
  ownerId: string,
  sessionId: string
): Promise<void> {
  await cacheDel(sessionKey(ownerId, sessionId));
}
