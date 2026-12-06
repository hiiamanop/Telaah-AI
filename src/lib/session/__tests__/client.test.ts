import { describe, expect, it, vi } from "vitest";
import {
  createServerSessionId,
  deleteAllServerSessions,
  deleteServerSession,
  fetchServerSessions,
} from "../client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("createServerSessionId", () => {
  it("returns the server-issued chat id", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ success: true, session: { id: "chat_abc-123" } })
    );

    await expect(createServerSessionId(fetcher)).resolves.toBe(
      "chat_abc-123"
    );
    expect(fetcher).toHaveBeenCalledWith(
      "/api/sessions/current",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
    );
  });

  it("returns null when the route rejects the request", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ error: "nope" }, 500)
    );
    await expect(createServerSessionId(fetcher)).resolves.toBeNull();
  });

  it("returns null for a malformed session id", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ session: { id: "../escape" } })
    );
    await expect(createServerSessionId(fetcher)).resolves.toBeNull();
  });

  it("returns null when the response is not JSON", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response("not-json", {
          status: 200,
          headers: { "content-type": "text/plain" },
        })
    );
    await expect(createServerSessionId(fetcher)).resolves.toBeNull();
  });

  it("returns null when the network fails", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(createServerSessionId(fetcher)).resolves.toBeNull();
  });
});

describe("fetchServerSessions", () => {
  it("returns valid summaries and drops malformed entries", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({
        sessions: [
          {
            id: "chat_a",
            activeSymbol: "BBCA",
            createdAt: "2026-12-06T00:00:00.000Z",
            updatedAt: "2026-12-06T00:01:00.000Z",
            title: "Analisis BBCA",
            messages: [
              {
                role: "user",
                text: "Halo",
                at: "2026-12-06T00:00:00.000Z",
              },
            ],
          },
          { id: "../bad", messages: [] },
        ],
      })
    );

    const sessions = await fetchServerSessions(fetcher);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe("chat_a");
  });

  it("returns an empty list on HTTP or network failure", async () => {
    await expect(
      fetchServerSessions(async () => jsonResponse({}, 500))
    ).resolves.toEqual([]);
    await expect(
      fetchServerSessions(async () => {
        throw new Error("offline");
      })
    ).resolves.toEqual([]);
  });
});

describe("deleteServerSession", () => {
  it("encodes the session id and reports success", async () => {
    const fetcher = vi.fn(async () => jsonResponse({ success: true }));
    await expect(
      deleteServerSession("chat_a/b", fetcher)
    ).resolves.toBe(true);
    expect(fetcher).toHaveBeenCalledWith(
      "/api/sessions/current?sessionId=chat_a%2Fb",
      { method: "DELETE" }
    );
  });

  it("returns false on HTTP or network failure", async () => {
    await expect(
      deleteServerSession("chat_a", async () => jsonResponse({}, 500))
    ).resolves.toBe(false);
    await expect(
      deleteServerSession("chat_a", async () => {
        throw new Error("offline");
      })
    ).resolves.toBe(false);
  });
});

describe("deleteAllServerSessions", () => {
  it("calls the bulk delete route", async () => {
    const fetcher = vi.fn(async () => jsonResponse({ deleted: 3 }));
    await expect(deleteAllServerSessions(fetcher)).resolves.toBe(true);
    expect(fetcher).toHaveBeenCalledWith("/api/sessions", {
      method: "DELETE",
    });
  });
});
