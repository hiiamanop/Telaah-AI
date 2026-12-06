export const GLOBAL_REPORT_CACHE_SCOPE = "global";

/**
 * One scope token is used by both the exact cache and Qdrant so a conversation
 * can never read another conversation's semantic entry, and global callers
 * cannot read session-scoped entries.
 */
export function reportCacheScope(sessionId?: string): string {
  return sessionId ? `session:${sessionId}` : GLOBAL_REPORT_CACHE_SCOPE;
}
