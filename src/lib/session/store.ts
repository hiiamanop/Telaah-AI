import { randomUUID } from "node:crypto";
import {
  cacheCompareAndSet,
  cacheDel,
  cacheGet,
  cacheSetIfAbsent,
} from "@/lib/storage/json-cache";
import type {
  SessionContext,
  SessionIndex,
  SessionMessage,
  SessionSummary,
} from "./types";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const MAX_SESSION_MESSAGES = 20;
export const MAX_SESSION_WRITE_ATTEMPTS = 3;
export const MAX_SESSION_INDEX_ENTRIES = 50;

export class SessionConflictError extends Error {
  constructor(sessionId: string) {
    super(`Session ${sessionId} changed during write.`);
    this.name = "SessionConflictError";
  }
}

function sessionKey(ownerId: string, sessionId: string): string {
  return `session:${ownerId}:${sessionId}`;
}

function expiryIso(now = Date.now()): string {
  return new Date(now + SESSION_TTL_SECONDS * 1000).toISOString();
}

function sessionIndexKey(ownerId: string): string {
  return `session-index:${ownerId}`;
}

function summaryFor(session: SessionContext): SessionSummary {
  const firstUserMessage = session.messages.find(
    (message) => message.role === "user"
  )?.text;
  const title = firstUserMessage?.trim().slice(0, 60) || "Obrolan Baru";
  return {
    id: session.id,
    activeSymbol: session.activeSymbol,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    title,
    messages: session.messages,
    displayEpoch: session.displayEpoch ?? 0,
  };
}

/**
 * Best-effort ordered index. Session content remains protected by its own CAS;
 * losing an index update only affects discovery, not the session.
 */
async function touchSessionIndex(
  ownerId: string,
  sessionId: string
): Promise<void> {
  try {
    const key = sessionIndexKey(ownerId);
    for (
      let attempt = 0;
      attempt < MAX_SESSION_WRITE_ATTEMPTS;
      attempt += 1
    ) {
      const current = await cacheGet<SessionIndex>(key);
      const ids = [
        sessionId,
        ...(current?.ids ?? []).filter((id) => id !== sessionId),
      ].slice(0, MAX_SESSION_INDEX_ENTRIES);
      const next: SessionIndex = { ids };

      if (!current) {
        if (await cacheSetIfAbsent(key, next, SESSION_TTL_SECONDS)) return;
        continue;
      }
      if (
        (await cacheCompareAndSet(
          key,
          current,
          next,
          SESSION_TTL_SECONDS
        )) === "ok"
      ) {
        return;
      }
    }
  } catch {
    // Discovery is best-effort; the session write already succeeded.
  }
}

async function removeSessionIndexEntry(
  ownerId: string,
  sessionId: string
): Promise<void> {
  try {
    const key = sessionIndexKey(ownerId);
    for (
      let attempt = 0;
      attempt < MAX_SESSION_WRITE_ATTEMPTS;
      attempt += 1
    ) {
      const current = await cacheGet<SessionIndex>(key);
      if (!current) return;
      if (!current.ids.includes(sessionId)) return;
      const next: SessionIndex = {
        ids: current.ids.filter((id) => id !== sessionId),
      };
      if (
        (await cacheCompareAndSet(
          key,
          current,
          next,
          SESSION_TTL_SECONDS
        )) === "ok"
      ) {
        return;
      }
    }
  } catch {
    // Deletion already removed the session content.
  }
}

export async function listSessionSummaries(
  ownerId: string
): Promise<SessionSummary[]> {
  const index = await cacheGet<SessionIndex>(sessionIndexKey(ownerId));
  if (!index) return [];

  const sessions = await Promise.all(
    index.ids
      .slice(0, MAX_SESSION_INDEX_ENTRIES)
      .map((id) => getSession(ownerId, id))
  );
  return sessions
    .filter((session): session is SessionContext => Boolean(session))
    .map(summaryFor);
}

export function newOwnerId(): string {
  return randomUUID();
}

export function newSessionId(): string {
  return `chat_${randomUUID()}`;
}

export async function createSession(
  ownerId: string,
  sessionId: string = newSessionId(),
  options: { discoverable?: boolean } = {}
): Promise<SessionContext> {
  const now = new Date().toISOString();
  const session: SessionContext = {
    id: sessionId,
    ownerId,
    activeSymbol: null,
    activeReportId: null,
    summary: "",
    messages: [],
    displayMessages: [],
    displayEpoch: 0,
    claims: [],
    preferences: {},
    discoverable: options.discoverable ?? true,
    version: 1,
    createdAt: now,
    updatedAt: now,
    expiresAt: expiryIso(),
  };

  for (let attempt = 0; attempt < MAX_SESSION_WRITE_ATTEMPTS; attempt += 1) {
    if (
      await cacheSetIfAbsent(
        sessionKey(ownerId, sessionId),
        session,
        SESSION_TTL_SECONDS
      )
    ) {
      if (session.discoverable !== false) {
        await touchSessionIndex(ownerId, sessionId);
      }
      return session;
    }
    const existing = await getSession(ownerId, sessionId);
    if (existing) {
      if (existing.discoverable !== false) {
        await touchSessionIndex(ownerId, existing.id);
      }
      return existing;
    }
  }
  throw new SessionConflictError(sessionId);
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
  const current = await getSession(session.ownerId, session.id);
  if (!current || current.version !== session.version) {
    throw new SessionConflictError(session.id);
  }

  const next: SessionContext = {
    ...session,
    discoverable: session.discoverable ?? current.discoverable,
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
    expiresAt: expiryIso(),
  };
  const result = await cacheCompareAndSet(
    sessionKey(next.ownerId, next.id),
    current,
    next,
    SESSION_TTL_SECONDS
  );
  if (result !== "ok") {
    throw new SessionConflictError(session.id);
  }
  if (next.discoverable !== false) {
    await touchSessionIndex(next.ownerId, next.id);
  }
  return next;
}

/**
 * Read-modify-write a session with bounded retries. Concurrent writers either
 * merge on a later attempt or surface a conflict; they never silently clobber
 * each other.
 */
export async function mutateSession(
  ownerId: string,
  sessionId: string,
  mutate: (session: SessionContext) => SessionContext,
  maxAttempts: number = MAX_SESSION_WRITE_ATTEMPTS
): Promise<SessionContext | null> {
  let lastConflict: SessionConflictError | null = null;
  for (let attempt = 0; attempt < Math.max(1, maxAttempts); attempt += 1) {
    const current = await getSession(ownerId, sessionId);
    if (!current) return null;
    try {
      return await saveSession(mutate(current));
    } catch (error) {
      if (!(error instanceof SessionConflictError)) throw error;
      lastConflict = error;
    }
  }
  throw lastConflict ?? new SessionConflictError(sessionId);
}

export async function appendSessionMessages(
  ownerId: string,
  sessionId: string,
  messages: SessionMessage[]
): Promise<SessionContext | null> {
  return mutateSession(ownerId, sessionId, (session) => ({
    ...session,
    messages: [...session.messages, ...messages].slice(-MAX_SESSION_MESSAGES),
  }));
}

/**
 * Apply a symbol transition against the latest session snapshot. A repeated
 * request for the same symbol must not clear messages appended by a concurrent
 * request; only a real symbol change resets issuer-scoped state.
 */
export function applyActiveSymbol(
  session: SessionContext,
  activeSymbol: string
): SessionContext {
  const symbol = activeSymbol.toUpperCase();
  if (session.activeSymbol === symbol) return session;
  if (!session.activeSymbol) {
    return { ...session, activeSymbol: symbol };
  }
  return {
    ...session,
    activeSymbol: symbol,
    activeReportId: null,
    summary: "",
    messages: [],
    displayMessages: [],
    displayEpoch: (session.displayEpoch ?? 0) + 1,
    claims: [],
  };
}

export async function resetSession(
  ownerId: string,
  sessionId: string,
  activeSymbol: string
): Promise<SessionContext> {
  const resetMutation = (session: SessionContext): SessionContext => ({
    ...session,
    activeSymbol: activeSymbol.toUpperCase(),
    activeReportId: null,
    summary: "",
    messages: [],
    displayMessages: [],
    displayEpoch: (session.displayEpoch ?? 0) + 1,
    claims: [],
  });

  const reset = await mutateSession(ownerId, sessionId, resetMutation);
  if (reset) return reset;

  await createSession(ownerId, sessionId);
  const initialized = await mutateSession(ownerId, sessionId, resetMutation);
  if (initialized) return initialized;
  throw new SessionConflictError(sessionId);
}

export async function deleteSession(
  ownerId: string,
  sessionId: string
): Promise<void> {
  await cacheDel(sessionKey(ownerId, sessionId));
  await removeSessionIndexEntry(ownerId, sessionId);
}

export async function deleteAllSessions(ownerId: string): Promise<string[]> {
  const index = await cacheGet<SessionIndex>(sessionIndexKey(ownerId));
  const ids = index?.ids ?? [];
  await Promise.all(
    ids.map((sessionId) => cacheDel(sessionKey(ownerId, sessionId)))
  );
  await cacheDel(sessionIndexKey(ownerId));
  return ids;
}
