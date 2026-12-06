import { describe, expect, it, vi } from "vitest";
import {
  createServerSessionId,
  deleteAllServerSessions,
  deleteServerSession,
  fetchServerSession,
  fetchServerSessions,
  fetchSessionDisplay,
  saveSessionDisplay,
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

describe("fetchServerSession", () => {
  it("returns the transcript and display snapshot", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({
        success: true,
        session: {
          id: "chat_a",
          messages: [
            {
              role: "user",
              text: "Halo",
              at: "2026-12-06T00:00:00.000Z",
            },
            { role: "system", text: "drop", at: "bad" },
          ],
          displayMessages: [
            {
              id: "m1",
              sender: "assistant",
              text: "Hai",
              timestamp: "13:55",
            },
          ],
          displayEpoch: 4,
        },
      })
    );

    const snapshot = await fetchServerSession("chat_a", fetcher);
    expect(snapshot?.messages.map((message) => message.text)).toEqual([
      "Halo",
    ]);
    expect(snapshot?.displayMessages).toHaveLength(1);
    expect(snapshot?.displayEpoch).toBe(4);
    expect(fetcher).toHaveBeenCalledWith(
      "/api/sessions/current?sessionId=chat_a",
      { method: "GET" }
    );
  });

  it("returns null for a missing session or invalid id", async () => {
    await expect(
      fetchServerSession("chat_a", async () =>
        jsonResponse({ session: null })
      )
    ).resolves.toBeNull();
    const fetcher = vi.fn(async () => jsonResponse({ session: null }));
    await expect(fetchServerSession("../bad", fetcher)).resolves.toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("session display client", () => {
  it("fetches and sanitizes the display", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({
        displayMessages: [
          {
            id: "m1",
            sender: "assistant",
            text: "Halo",
            timestamp: "13:55",
            stockCard: { symbol: "BBCA" },
            isLoading: true,
          },
        ],
        displayEpoch: 3,
      })
    );
    const snapshot = await fetchSessionDisplay("chat_a", fetcher);
    expect(snapshot.messages).toHaveLength(1);
    expect(snapshot.messages[0].stockCard?.symbol).toBe("BBCA");
    expect(snapshot.messages[0]).not.toHaveProperty("isLoading");
    expect(snapshot.epoch).toBe(3);
    expect(fetcher).toHaveBeenCalledWith(
      "/api/sessions/current/display?sessionId=chat_a",
      { method: "GET" }
    );
  });

  it("retries without images when the server rejects the payload size", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "too large" }, 413))
      .mockResolvedValueOnce(jsonResponse({ success: true }));
    const display = [
      {
        id: "m1",
        sender: "assistant" as const,
        text: "Halo",
        timestamp: "13:55",
        images: ["data:image/png;base64,AAAA"],
        stockCard: { symbol: "BBCA" },
      },
    ];
    await expect(
      saveSessionDisplay("chat_a", display, { fetcher })
    ).resolves.toBe(true);
    const secondBody = JSON.parse(
      String((fetcher.mock.calls[1][1] as RequestInit).body)
    );
    expect(secondBody.displayMessages[0].images).toBeUndefined();
    expect(secondBody.displayMessages[0].stockCard.symbol).toBe("BBCA");
  });

  it("saves the display snapshot", async () => {
    const fetcher = vi.fn(async () => jsonResponse({ success: true }));
    const display = [
      {
        id: "m1",
        sender: "assistant" as const,
        text: "Halo",
        timestamp: "13:55",
      },
    ];
    await expect(
      saveSessionDisplay("chat_a", display, {
        fetcher,
        expectedEpoch: 3,
      })
    ).resolves.toBe(true);
    expect(fetcher).toHaveBeenCalledWith(
      "/api/sessions/current/display",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          sessionId: "chat_a",
          displayMessages: display,
          expectedEpoch: 3,
        }),
      })
    );
  });
});
