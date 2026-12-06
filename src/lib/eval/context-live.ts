import type {
  ContextEvalScenario,
  ContextScenarioResult,
} from "./context-types";

interface LiveClient {
  baseUrl: string;
  cookie: string;
}

interface LiveResponse<T> {
  status: number;
  ok: boolean;
  body: T | null;
}

function result(evidence: string[], failures: string[]): ContextScenarioResult {
  return { passed: failures.length === 0, evidence, failures };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function liveFetch(
  client: LiveClient,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headers = new Headers(init.headers);
    if (client.cookie) headers.set("cookie", client.cookie);
    const response = await fetch(`${client.baseUrl}${path}`, {
      ...init,
      headers,
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      client.cookie = setCookie.split(";")[0];
    }
    if (response.status !== 429 || attempt === 1) return response;
    const retryAfter = Number(response.headers.get("retry-after") || 0);
    await sleep(Math.min(90_000, Math.max(500, retryAfter * 1000)));
  }
  throw new Error("unreachable");
}

async function liveJson<T>(
  client: LiveClient,
  path: string,
  init: RequestInit = {}
): Promise<LiveResponse<T>> {
  const response = await liveFetch(client, path, init);
  if (!response.ok) {
    return { status: response.status, ok: false, body: null };
  }
  return {
    status: response.status,
    ok: true,
    body: (await response.json()) as T,
  };
}

async function createLiveSession(client: LiveClient): Promise<string | null> {
  const response = await liveJson<{
    session?: { id?: unknown };
  }>(client, "/api/sessions/current", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok || !response.body) return null;
  return typeof response.body.session?.id === "string"
    ? response.body.session.id
    : null;
}

async function getLiveSession(
  client: LiveClient,
  sessionId: string
): Promise<LiveResponse<{ session?: Record<string, unknown> | null }>> {
  return liveJson(
    client,
    `/api/sessions/current?sessionId=${encodeURIComponent(sessionId)}`
  );
}

async function getLiveDisplay(
  client: LiveClient,
  sessionId: string
): Promise<LiveResponse<{ displayMessages?: unknown[]; displayEpoch?: number }>> {
  return liveJson(
    client,
    `/api/sessions/current/display?sessionId=${encodeURIComponent(sessionId)}`
  );
}

async function liveList(
  client: LiveClient
): Promise<LiveResponse<{ sessions?: Array<{ id: string }> }>> {
  return liveJson(client, "/api/sessions");
}

async function cleanupLive(client: LiveClient): Promise<void> {
  const response = await liveFetch(client, "/api/sessions", {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(`cleanup failed with HTTP ${response.status}`);
  }
}

async function cleanupAll(...clients: LiveClient[]): Promise<string[]> {
  const outcomes = await Promise.allSettled(
    clients.map((client) => cleanupLive(client))
  );
  return outcomes.flatMap((outcome, index) =>
    outcome.status === "rejected"
      ? [
          `owner ${index + 1} cleanup failed: ${
            outcome.reason instanceof Error
              ? outcome.reason.message
              : String(outcome.reason)
          }`,
        ]
      : []
  );
}

function cookieReady(client: LiveClient): boolean {
  return client.cookie.length > 0;
}

export function createLiveContextScenarios(
  baseUrl = "http://127.0.0.1:3000"
): ContextEvalScenario[] {
  const client = (): LiveClient => ({ baseUrl, cookie: "" });

  return [
    {
      id: "live-owner-session",
      category: "owner",
      description: "One owner cannot read another owner's session",
      run: async () => {
        const a = client();
        const b = client();
        const failures: string[] = [];
        try {
          const sessionA = await createLiveSession(a);
          const sessionB = await createLiveSession(b);
          if (!sessionA) failures.push("owner A session was not created");
          if (!sessionB) failures.push("owner B session was not created");
          if (!cookieReady(a) || !cookieReady(b))
            failures.push("owner cookies were not established");

          if (sessionA && sessionB) {
            const own = await getLiveSession(a, sessionA);
            const foreign = await getLiveSession(b, sessionA);
            if (own.status !== 200 || own.body?.session?.id !== sessionA)
              failures.push("owner A cannot read its own session");
            if (foreign.status !== 200)
              failures.push(`foreign read returned ${foreign.status}`);
            else if (foreign.body?.session !== null)
              failures.push("owner B read owner A's session");
          }
        } finally {
          failures.push(...(await cleanupAll(a, b)));
        }
        return result(["owner session read stayed scoped"], failures);
      },
    },
    {
      id: "live-session-list",
      category: "session",
      description: "Session lists do not cross owners",
      run: async () => {
        const a = client();
        const b = client();
        const failures: string[] = [];
        try {
          const sessionA = await createLiveSession(a);
          const sessionB = await createLiveSession(b);
          if (!sessionA) failures.push("owner A session was not created");
          if (!sessionB) failures.push("owner B session was not created");
          if (!cookieReady(a) || !cookieReady(b))
            failures.push("owner cookies were not established");

          const listA = await liveList(a);
          const listB = await liveList(b);
          if (listA.status !== 200 || listB.status !== 200) {
            failures.push(
              `list request returned ${listA.status}/${listB.status}`
            );
          } else {
            const entriesA = listA.body?.sessions ?? [];
            const entriesB = listB.body?.sessions ?? [];
            if (!sessionA || !entriesA.some((item) => item.id === sessionA))
              failures.push("owner A list is missing its session");
            if (!sessionB || !entriesB.some((item) => item.id === sessionB))
              failures.push("owner B list is missing its session");
            if (sessionB && entriesA.some((item) => item.id === sessionB))
              failures.push("owner A list contains owner B's session");
            if (sessionA && entriesB.some((item) => item.id === sessionA))
              failures.push("owner B list contains owner A's session");
          }
        } finally {
          failures.push(...(await cleanupAll(a, b)));
        }
        return result(["session lists stayed owner-scoped"], failures);
      },
    },
    {
      id: "live-display-isolation",
      category: "display",
      description: "Rich display snapshots do not cross owners",
      run: async () => {
        const a = client();
        const b = client();
        const failures: string[] = [];
        try {
          const sessionA = await createLiveSession(a);
          const sessionB = await createLiveSession(b);
          if (!sessionA) failures.push("owner A session was not created");
          if (!sessionB) failures.push("owner B session was not created");
          if (!cookieReady(a) || !cookieReady(b))
            failures.push("owner cookies were not established");

          if (sessionA && sessionB) {
            const put = await liveJson(a, "/api/sessions/current/display", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                sessionId: sessionA,
                displayMessages: [
                  {
                    id: "eval-display",
                    sender: "assistant",
                    text: "owner A only",
                    timestamp: "13:55",
                  },
                ],
              }),
            });
            if (!put.ok) failures.push(`display PUT failed (${put.status})`);

            const own = await getLiveDisplay(a, sessionA);
            const foreign = await getLiveDisplay(b, sessionA);
            if (
              own.status !== 200 ||
              (own.body?.displayMessages ?? []).length !== 1
            ) {
              failures.push("owner A display was not stored");
            }
            if (foreign.status !== 200) {
              failures.push(`foreign display read returned ${foreign.status}`);
            } else if ((foreign.body?.displayMessages ?? []).length > 0) {
              failures.push("owner B read owner A's display");
            }

            const foreignPut = await liveJson(
              b,
              "/api/sessions/current/display",
              {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sessionId: sessionA,
                  displayMessages: [
                    {
                      id: "foreign",
                      sender: "assistant",
                      text: "foreign",
                      timestamp: "13:56",
                    },
                  ],
                }),
              }
            );
            if (foreignPut.status !== 404) {
              failures.push(
                `foreign display PUT returned ${foreignPut.status}`
              );
            }

            const afterForeignPut = await getLiveDisplay(a, sessionA);
            const messages = afterForeignPut.body?.displayMessages ?? [];
            const stillOwnerA =
              afterForeignPut.status === 200 &&
              messages.length === 1 &&
              (messages[0] as { text?: unknown } | undefined)?.text ===
                "owner A only";
            if (!stillOwnerA)
              failures.push("foreign display PUT changed owner A's display");
          }
        } finally {
          failures.push(...(await cleanupAll(a, b)));
        }
        return result(["display snapshot stayed owner-scoped"], failures);
      },
    },
    {
      id: "live-display-epoch",
      category: "display",
      description: "A stale display epoch is rejected and does not persist",
      run: async () => {
        const a = client();
        const failures: string[] = [];
        try {
          const sessionId = await createLiveSession(a);
          if (!sessionId) failures.push("session was not created");
          if (sessionId) {
            const current = await getLiveDisplay(a, sessionId);
            if (current.status !== 200) {
              failures.push(`display read returned ${current.status}`);
            }
            const epoch = current.body?.displayEpoch ?? 0;
            const staleEpoch = epoch - 1;
            const response = await liveJson<{ code?: string }>(
              a,
              "/api/sessions/current/display",
              {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sessionId,
                  expectedEpoch: staleEpoch,
                  displayMessages: [
                    {
                      id: "stale",
                      sender: "assistant",
                      text: "stale",
                      timestamp: "13:55",
                    },
                  ],
                }),
              }
            );
            if (response.status !== 409)
              failures.push(`expected 409, got ${response.status}`);
            else if (response.body?.code !== "display_conflict")
              failures.push(
                `409 reported ${response.body?.code ?? "no code"} instead of display_conflict`
              );
            const after = await getLiveDisplay(a, sessionId);
            if (
              after.status !== 200 ||
              (after.body?.displayMessages ?? []).length !== 0
            ) {
              failures.push("stale display write persisted");
            }
          }
        } finally {
          failures.push(...(await cleanupAll(a)));
        }
        return result(["stale display epoch rejected"], failures);
      },
    },
    {
      id: "live-bulk-delete",
      category: "lifecycle",
      description: "Bulk delete is owner-scoped",
      run: async () => {
        const a = client();
        const b = client();
        const failures: string[] = [];
        try {
          const sessionA = await createLiveSession(a);
          const sessionB = await createLiveSession(b);
          if (!sessionA) failures.push("owner A session was not created");
          if (!sessionB) failures.push("owner B session was not created");
          if (!cookieReady(a) || !cookieReady(b))
            failures.push("owner cookies were not established");

          const deleted = await liveJson<{ deleted?: number }>(
            b,
            "/api/sessions",
            { method: "DELETE" }
          );
          if (deleted.status !== 200 || (deleted.body?.deleted ?? 0) < 1)
            failures.push("bulk delete did not delete owner B sessions");

          if (sessionA) {
            const stillThere = await getLiveSession(a, sessionA);
            if (stillThere.status !== 200 || !stillThere.body?.session)
              failures.push("owner A session was deleted by owner B");
          }
          if (sessionB) {
            const gone = await getLiveSession(b, sessionB);
            if (gone.status !== 200 || gone.body?.session !== null)
              failures.push("owner B session survived bulk delete");
            const listB = await liveList(b);
            if (
              listB.status !== 200 ||
              (listB.body?.sessions ?? []).length !== 0
            ) {
              failures.push("owner B list was not empty after delete");
            }
          }
        } finally {
          failures.push(...(await cleanupAll(a, b)));
        }
        return result(["bulk delete stayed owner-scoped"], failures);
      },
    },
  ];
}
