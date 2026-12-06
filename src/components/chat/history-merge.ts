import type { SessionMessage, SessionSummary } from "@/lib/session/types";
import type { ChatMessage, ChatSession } from "./types";

function timestampLabel(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function toChatMessages(messages: SessionMessage[]): ChatMessage[] {
  return messages.map((message, index) => ({
    id: `srv_${index}_${message.at}`,
    sender: message.role,
    text: message.text,
    timestamp: timestampLabel(message.at),
  }));
}

export function removeChatSession(
  sessions: ChatSession[],
  sessionId: string
): ChatSession[] {
  return sessions.filter((session) => session.id !== sessionId);
}

export function chooseInitialSession(
  sessions: ChatSession[],
  activeId: string | null,
  requestedId: string | null
): ChatSession | null {
  if (activeId && sessions.some((session) => session.id === activeId)) {
    return null;
  }
  if (requestedId) {
    const requested = sessions.find((session) => session.id === requestedId);
    if (requested) return requested;
  }
  return sessions[0] ?? null;
}

/**
 * Server summaries define session existence and order. Transcripts and rich
 * cards live in local storage until the conversation is opened; the full
 * session then replaces them on demand.
 */
export function mergeServerSessions(
  serverSessions: SessionSummary[],
  localSessions: ChatSession[]
): ChatSession[] {
  const localById = new Map(
    localSessions.map((session) => [session.id, session])
  );
  const serverIds = new Set(serverSessions.map((session) => session.id));

  const merged = serverSessions.map((summary) => {
    const base: ChatSession = {
      id: summary.id,
      title: summary.title,
      symbol: summary.activeSymbol ?? undefined,
      date: new Date(summary.updatedAt).toLocaleDateString("id-ID"),
      messages: [],
      report: null,
      displayEpoch: summary.displayEpoch ?? 0,
    };
    const local = localById.get(summary.id);
    if (!local) return base;

    return {
      ...base,
      ...local,
      displayEpoch: summary.displayEpoch ?? local.displayEpoch,
      title:
        local.title === "Obrolan Baru" && summary.title !== "Obrolan Baru"
          ? summary.title
          : local.title,
      messages: local.messages,
      report: local.report ?? null,
    };
  });

  const localOnly = localSessions.filter(
    (session) => !serverIds.has(session.id)
  );
  return [...merged, ...localOnly];
}
