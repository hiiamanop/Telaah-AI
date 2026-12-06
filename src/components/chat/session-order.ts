import type { ChatSession } from "./types";

/**
 * Keep the newest-first array order; only pinned sessions move to the front.
 * Session IDs may be timestamps or UUIDs, so ID ordering is not meaningful.
 */
export function sortChatSessions(sessions: ChatSession[]): ChatSession[] {
  return [...sessions].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return 0;
  });
}
