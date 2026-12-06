import { randomUUID } from "node:crypto";
import {
  cacheCompareAndSet,
  cacheCompareAndSetAndDelete,
  cacheCompareAndSetMany,
  cacheDel,
  cacheGet,
  cacheSetIfAbsent,
  cacheSetManyIfAbsent,
} from "@/lib/storage/json-cache";
import type {
  DisplayMessage,
  SessionContext,
  SessionIndex,
  SessionIndexEntry,
  SessionMessage,
  SessionMeta,
  SessionSummary,
} from "./types";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const MAX_SESSION_MESSAGES = 20;
export const MAX_SESSION_WRITE_ATTEMPTS = 3;
export const MAX_SESSION_INDEX_ENTRIES = 50;

interface SessionParts {
  meta: SessionMeta;
  messages: SessionMessage[];
  display: DisplayMessage[];
}

export class SessionConflictError extends Error {
  constructor(sessionId: string) {
    super(`Session ${sessionId} changed during write.`);
    this.name = "SessionConflictError";
  }
}

function metaKey(ownerId: string, sessionId: string): string {
  return `session:meta:${ownerId}:${sessionId}`;
}

function messagesKey(ownerId: string, sessionId: string): string {
  return `session:messages:${ownerId}:${sessionId}`;
}

function displayKey(ownerId: string, sessionId: string): string {
  return `session:display:${ownerId}:${sessionId}`;
}

function legacySessionKey(ownerId: string, sessionId: string): string {
  return `session:${ownerId}:${sessionId}`;
}

function expiryIso(now = Date.now()): string {
  return new Date(now + SESSION_TTL_SECONDS * 1000).toISOString();
}

function sessionIndexKey(ownerId: string): string {
  return `session-index:${ownerId}`;
}

function titleFor(messages: SessionMessage[]): string {
  const firstUserMessage = messages.find(
    (message) => message.role === "user"
  )?.text;
  return firstUserMessage?.trim().slice(0, 60) || "Obrolan Baru";
}

function entryFor(meta: SessionMeta): SessionIndexEntry {
  return {
    id: meta.id,
    activeSymbol: meta.activeSymbol,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    title: meta.title || "Obrolan Baru",
    displayEpoch: meta.displayEpoch ?? 0,
    expiresAt: meta.expiresAt,
  };
}

function summaryFor(entry: SessionIndexEntry): SessionSummary {
  const { expiresAt: _expiresAt, ...summary } = entry;
  return summary;
}

function splitSession(session: SessionContext): SessionParts {
  const { messages, displayMessages, ...meta } = session;
  const derivedTitle = titleFor(messages);
  return {
    meta: {
      ...meta,
      title:
        meta.title && meta.title !== "Obrolan Baru"
          ? meta.title
          : derivedTitle,
      displayEpoch: meta.displayEpoch ?? 0,
      claims: meta.claims ?? [],
      preferences: meta.preferences ?? {},
    },
    messages: messages.slice(-MAX_SESSION_MESSAGES),
    display: displayMessages ?? [],
  };
}

function assembleSession(parts: SessionParts): SessionContext {
  return {
    ...parts.meta,
    messages: parts.messages,
    displayMessages: parts.display,
  };
}

function normalizeLegacySession(session: SessionContext): SessionContext {
  return {
    ...session,
    title: session.title || titleFor(session.messages ?? []),
    displayEpoch: session.displayEpoch ?? 0,
    claims: session.claims ?? [],
    preferences: session.preferences ?? {},
    messages: session.messages ?? [],
    displayMessages: session.displayMessages ?? [],
  };
}

/**
 * Best-effort ordered index. Session content remains protected by its own CAS;
 * losing an index update only affects discovery, not the session.
 */
async function touchSessionIndex(
  ownerId: string,
  session: SessionContext
): Promise<void> {
  try {
    const key = sessionIndexKey(ownerId);
    const entry = entryFor(splitSession(session).meta);
    for (
      let attempt = 0;
      attempt < MAX_SESSION_WRITE_ATTEMPTS;
      attempt += 1
    ) {
      const current = await cacheGet<SessionIndex>(key);
      const ids = [
        session.id,
        ...(current?.ids ?? []).filter((id) => id !== session.id),
      ].slice(0, MAX_SESSION_INDEX_ENTRIES);
      const entries: Record<string, SessionIndexEntry> = {};
      for (const id of ids) {
        if (id === session.id) {
          entries[id] = entry;
          continue;
        }
        const existing = current?.entries?.[id];
        if (existing) entries[id] = existing;
      }
      const next: SessionIndex = { ids, entries };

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
      const entries = { ...(current.entries ?? {}) };
      delete entries[sessionId];
      const next: SessionIndex = {
        ids: current.ids.filter((id) => id !== sessionId),
        entries,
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

async function readMeta(
  ownerId: string,
  sessionId: string
): Promise<SessionMeta | null> {
  const meta = await cacheGet<SessionMeta>(metaKey(ownerId, sessionId));
  if (!meta) return null;
  if (meta.ownerId !== ownerId || meta.id !== sessionId) return null;
  if (Date.parse(meta.expiresAt) <= Date.now()) {
    await deleteSession(ownerId, sessionId);
    return null;
  }
  return meta;
}

/**
 * Read a pre-split session and rewrite it into meta/messages/display keys.
 * Migration is idempotent, so concurrent readers may race harmlessly.
 */
async function migrateLegacySession(
  ownerId: string,
  sessionId: string
): Promise<SessionContext | null> {
  const legacy = await cacheGet<SessionContext>(
    legacySessionKey(ownerId, sessionId)
  );
  if (!legacy || legacy.ownerId !== ownerId || legacy.id !== sessionId) {
    return null;
  }
  if (Date.parse(legacy.expiresAt) <= Date.now()) {
    await cacheDel(legacySessionKey(ownerId, sessionId));
    return null;
  }

  const session = normalizeLegacySession(legacy);
  const parts = splitSession(session);
  const result = await cacheCompareAndSetAndDelete(
    legacySessionKey(ownerId, sessionId),
    legacy,
    [
      { key: metaKey(ownerId, sessionId), value: parts.meta },
      { key: messagesKey(ownerId, sessionId), value: parts.messages },
      { key: displayKey(ownerId, sessionId), value: parts.display },
    ],
    SESSION_TTL_SECONDS
  );
  if (result === "ok") {
    if (session.discoverable !== false) {
      await touchSessionIndex(ownerId, session);
    }
    return session;
  }

  // Another reader won the migration or the source disappeared. Read the
  // split keys if they exist; never fall back to the deleted legacy object.
  const migrated = await readMeta(ownerId, sessionId);
  if (!migrated) return null;
  const [messages, display] = await Promise.all([
    cacheGet<SessionMessage[]>(messagesKey(ownerId, sessionId)),
    cacheGet<DisplayMessage[]>(displayKey(ownerId, sessionId)),
  ]);
  return assembleSession({
    meta: migrated,
    messages: messages ?? [],
    display: display ?? [],
  });
}

export async function listSessionSummaries(
  ownerId: string
): Promise<SessionSummary[]> {
  const index = await cacheGet<SessionIndex>(sessionIndexKey(ownerId));
  if (!index) return [];

  const summaries = await Promise.all(
    index.ids
      .slice(0, MAX_SESSION_INDEX_ENTRIES)
      .map(async (id): Promise<SessionSummary | null> => {
        const cached = index.entries?.[id];
        if (cached?.expiresAt && Date.parse(cached.expiresAt) <= Date.now()) {
          return null;
        }
        if (cached) return summaryFor(cached);

        const meta = await cacheGet<SessionMeta>(metaKey(ownerId, id));
        if (meta && meta.ownerId === ownerId && meta.id === id) {
          if (Date.parse(meta.expiresAt) <= Date.now()) return null;
          return summaryFor(entryFor(meta));
        }

        // Legacy entries stay discoverable until the session is opened.
        const legacy = await cacheGet<SessionContext>(
          legacySessionKey(ownerId, id)
        );
        if (!legacy || legacy.ownerId !== ownerId || legacy.id !== id) {
          return null;
        }
        if (Date.parse(legacy.expiresAt) <= Date.now()) return null;
        return summaryFor(
          entryFor(splitSession(normalizeLegacySession(legacy)).meta)
        );
      })
  );
  return summaries.filter(
    (summary): summary is SessionSummary => summary !== null
  );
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
  const existing = await getSession(ownerId, sessionId);
  if (existing) {
    if (existing.discoverable !== false) {
      await touchSessionIndex(ownerId, existing);
    }
    return existing;
  }

  const now = new Date().toISOString();
  const session: SessionContext = {
    id: sessionId,
    ownerId,
    activeSymbol: null,
    activeReportId: null,
    summary: "",
    title: "Obrolan Baru",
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
  const parts = splitSession(session);

  for (let attempt = 0; attempt < MAX_SESSION_WRITE_ATTEMPTS; attempt += 1) {
    if (
      await cacheSetManyIfAbsent(
        [
          { key: metaKey(ownerId, sessionId), value: parts.meta },
          { key: messagesKey(ownerId, sessionId), value: parts.messages },
          { key: displayKey(ownerId, sessionId), value: parts.display },
        ],
        SESSION_TTL_SECONDS
      )
    ) {
      if (session.discoverable !== false) {
        await touchSessionIndex(ownerId, session);
      }
      return session;
    }
    const raced = await getSession(ownerId, sessionId);
    if (raced) {
      if (raced.discoverable !== false) {
        await touchSessionIndex(ownerId, raced);
      }
      return raced;
    }
  }
  throw new SessionConflictError(sessionId);
}

export async function getSession(
  ownerId: string,
  sessionId: string
): Promise<SessionContext | null> {
  const meta = await readMeta(ownerId, sessionId);
  if (!meta) return migrateLegacySession(ownerId, sessionId);

  const [messages, display] = await Promise.all([
    cacheGet<SessionMessage[]>(messagesKey(ownerId, sessionId)),
    cacheGet<DisplayMessage[]>(displayKey(ownerId, sessionId)),
  ]);
  return assembleSession({
    meta,
    messages: messages ?? [],
    display: display ?? [],
  });
}

export async function saveSession(
  session: SessionContext
): Promise<SessionContext> {
  const currentMeta = await readMeta(session.ownerId, session.id);
  if (!currentMeta || currentMeta.version !== session.version) {
    throw new SessionConflictError(session.id);
  }

  const parts = splitSession({
    ...session,
    discoverable: session.discoverable ?? currentMeta.discoverable,
  });
  const nextMeta: SessionMeta = {
    ...parts.meta,
    version: currentMeta.version + 1,
    updatedAt: new Date().toISOString(),
    expiresAt: expiryIso(),
  };
  const result = await cacheCompareAndSetMany(
    metaKey(session.ownerId, session.id),
    currentMeta,
    [
      { key: metaKey(session.ownerId, session.id), value: nextMeta },
      {
        key: messagesKey(session.ownerId, session.id),
        value: parts.messages,
      },
      { key: displayKey(session.ownerId, session.id), value: parts.display },
    ],
    SESSION_TTL_SECONDS
  );
  if (result !== "ok") {
    throw new SessionConflictError(session.id);
  }

  const next = assembleSession({ ...parts, meta: nextMeta });
  if (next.discoverable !== false) {
    await touchSessionIndex(next.ownerId, next);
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
 * request; only a real symbol change resets issuer-scoped state. The visible
 * transcript and rich display are user history, so they are preserved; the
 * active report, summary, and claims are cleared to avoid cross-issuer context.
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
    title: "Obrolan Baru",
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
  await Promise.all([
    cacheDel(metaKey(ownerId, sessionId)),
    cacheDel(messagesKey(ownerId, sessionId)),
    cacheDel(displayKey(ownerId, sessionId)),
    cacheDel(legacySessionKey(ownerId, sessionId)),
  ]);
  await removeSessionIndexEntry(ownerId, sessionId);
}

export async function deleteAllSessions(ownerId: string): Promise<string[]> {
  const index = await cacheGet<SessionIndex>(sessionIndexKey(ownerId));
  const ids = index?.ids ?? [];
  await Promise.all(
    ids.flatMap((sessionId) => [
      cacheDel(metaKey(ownerId, sessionId)),
      cacheDel(messagesKey(ownerId, sessionId)),
      cacheDel(displayKey(ownerId, sessionId)),
      cacheDel(legacySessionKey(ownerId, sessionId)),
    ])
  );
  await cacheDel(sessionIndexKey(ownerId));
  return ids;
}
