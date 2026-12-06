import {
  MAX_DISPLAY_BYTES,
  sanitizeDisplayMessages,
} from "./display";
import type {
  DisplayMessage,
  SessionMessage,
  SessionSummary,
} from "./types";

const SESSION_ID_PATTERN = /^chat_[A-Za-z0-9_-]{1,64}$/;

export type SessionFetch = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

function isSessionMessage(value: unknown): value is SessionMessage {
  const message = value as SessionMessage | null;
  return Boolean(
    message &&
      (message.role === "user" || message.role === "assistant") &&
      typeof message.text === "string" &&
      typeof message.at === "string"
  );
}

function isSessionSummary(value: unknown): value is SessionSummary {
  const summary = value as SessionSummary | null;
  return Boolean(
    summary &&
      typeof summary.id === "string" &&
      SESSION_ID_PATTERN.test(summary.id) &&
      (summary.activeSymbol === null ||
        typeof summary.activeSymbol === "string") &&
      typeof summary.createdAt === "string" &&
      typeof summary.updatedAt === "string" &&
      typeof summary.title === "string"
  );
}

/**
 * Ask the server to mint a conversation ID. The client never generates new
 * IDs; existing local-storage IDs remain valid selectors handled by the API.
 */
export async function createServerSessionId(
  fetcher: SessionFetch = fetch
): Promise<string | null> {
  try {
    const response = await fetcher("/api/sessions/current", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) return null;

    const data = (await response.json()) as {
      session?: { id?: unknown };
    };
    const id = data.session?.id;
    return typeof id === "string" && SESSION_ID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function deleteServerSession(
  sessionId: string,
  fetcher: SessionFetch = fetch
): Promise<boolean> {
  try {
    const response = await fetcher(
      `/api/sessions/current?sessionId=${encodeURIComponent(sessionId)}`,
      { method: "DELETE" }
    );
    return response.ok;
  } catch {
    return false;
  }
}

export interface SessionDisplaySnapshot {
  messages: DisplayMessage[];
  epoch: number | null;
}

export interface ServerSessionSnapshot {
  messages: SessionMessage[];
  displayMessages: DisplayMessage[];
  displayEpoch: number;
}

/**
 * Fetch the full session on demand. The list endpoint only carries metadata;
 * opening a conversation replaces local state with this snapshot.
 */
export async function fetchServerSession(
  sessionId: string,
  fetcher: SessionFetch = fetch
): Promise<ServerSessionSnapshot | null> {
  if (!SESSION_ID_PATTERN.test(sessionId)) return null;
  try {
    const response = await fetcher(
      `/api/sessions/current?sessionId=${encodeURIComponent(sessionId)}`,
      { method: "GET" }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      session?: {
        messages?: unknown;
        displayMessages?: unknown;
        displayEpoch?: unknown;
      } | null;
    };
    const session = data.session;
    if (!session) return null;
    const sanitized = sanitizeDisplayMessages(session.displayMessages);
    return {
      messages: Array.isArray(session.messages)
        ? session.messages.filter(isSessionMessage)
        : [],
      displayMessages: sanitized.ok ? sanitized.messages : [],
      displayEpoch:
        typeof session.displayEpoch === "number" ? session.displayEpoch : 0,
    };
  } catch {
    return null;
  }
}

export async function fetchSessionDisplay(
  sessionId: string,
  fetcher: SessionFetch = fetch
): Promise<SessionDisplaySnapshot> {
  try {
    const response = await fetcher(
      `/api/sessions/current/display?sessionId=${encodeURIComponent(sessionId)}`,
      { method: "GET" }
    );
    if (!response.ok) return { messages: [], epoch: null };
    const data = (await response.json()) as {
      displayMessages?: unknown;
      displayEpoch?: unknown;
    };
    const sanitized = sanitizeDisplayMessages(data.displayMessages);
    return {
      messages: sanitized.ok ? sanitized.messages : [],
      epoch:
        typeof data.displayEpoch === "number" ? data.displayEpoch : 0,
    };
  } catch {
    return { messages: [], epoch: null };
  }
}

export interface SaveSessionDisplayOptions {
  expectedEpoch?: number;
  fetcher?: SessionFetch;
}

function stripDisplayImages(
  messages: DisplayMessage[]
): DisplayMessage[] {
  return messages.map((message) => {
    const copy = { ...message };
    delete copy.images;
    return copy;
  });
}

function stripDisplayRich(
  messages: DisplayMessage[]
): DisplayMessage[] {
  return messages.map((message) => {
    const copy = { ...message };
    delete copy.stockCard;
    delete copy.compareCard;
    delete copy.factCheckCard;
    return copy;
  });
}

export async function saveSessionDisplay(
  sessionId: string,
  displayMessages: DisplayMessage[],
  options: SaveSessionDisplayOptions = {}
): Promise<boolean> {
  const fetcher = options.fetcher ?? fetch;
  const send = async (messages: DisplayMessage[]): Promise<Response> =>
    fetcher("/api/sessions/current/display", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        displayMessages: messages,
        ...(typeof options.expectedEpoch === "number"
          ? { expectedEpoch: options.expectedEpoch }
          : {}),
      }),
    });

  try {
    let payload = displayMessages;
    if (JSON.stringify(payload).length > MAX_DISPLAY_BYTES) {
      payload = stripDisplayImages(payload);
    }
    if (JSON.stringify(payload).length > MAX_DISPLAY_BYTES) {
      payload = stripDisplayRich(payload);
    }

    let response = await send(payload);
    if (response.status !== 413) return response.ok;

    const withoutImages = stripDisplayImages(payload);
    response = await send(withoutImages);
    if (response.status !== 413) return response.ok;

    response = await send(stripDisplayRich(withoutImages));
    return response.ok;
  } catch {
    return false;
  }
}

export async function deleteAllServerSessions(
  fetcher: SessionFetch = fetch
): Promise<boolean> {
  try {
    const response = await fetcher("/api/sessions", { method: "DELETE" });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Read the owner-scoped session list. Invalid entries are dropped rather than
 * failing the whole list.
 */
export async function fetchServerSessions(
  fetcher: SessionFetch = fetch
): Promise<SessionSummary[]> {
  try {
    const response = await fetcher("/api/sessions", { method: "GET" });
    if (!response.ok) return [];
    const data = (await response.json()) as { sessions?: unknown };
    if (!Array.isArray(data.sessions)) return [];
    return data.sessions.filter(isSessionSummary);
  } catch {
    return [];
  }
}
