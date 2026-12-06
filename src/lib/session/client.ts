const SESSION_ID_PATTERN = /^chat_[A-Za-z0-9_-]{1,64}$/;

export type SessionFetch = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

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
