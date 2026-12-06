import { sanitizeDisplayMessages } from "./display";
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
      typeof summary.title === "string" &&
      Array.isArray(summary.messages) &&
      summary.messages.every(isSessionMessage)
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

export async function fetchSessionDisplay(
  sessionId: string,
  fetcher: SessionFetch = fetch
): Promise<DisplayMessage[]> {
  try {
    const response = await fetcher(
      `/api/sessions/current/display?sessionId=${encodeURIComponent(sessionId)}`,
      { method: "GET" }
    );
    if (!response.ok) return [];
    const data = (await response.json()) as { displayMessages?: unknown };
    const sanitized = sanitizeDisplayMessages(data.displayMessages);
    return sanitized.ok ? sanitized.messages : [];
  } catch {
    return [];
  }
}

export async function saveSessionDisplay(
  sessionId: string,
  displayMessages: DisplayMessage[],
  fetcher: SessionFetch = fetch
): Promise<boolean> {
  try {
    const response = await fetcher("/api/sessions/current/display", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, displayMessages }),
    });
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
