import type {
  ContextEvalScenario,
  ContextScenarioResult,
} from "./context-types";

interface LiveClient {
  baseUrl: string;
  cookie: string;
}

function result(evidence: string[], failures: string[]): ContextScenarioResult {
  return { passed: failures.length === 0, evidence, failures };
}

async function liveFetch(
  client: LiveClient,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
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
  return response;
}

async function createLiveSession(client: LiveClient): Promise<string | null> {
  const response = await liveFetch(client, "/api/sessions/current", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok) return null;
  const body = (await response.json()) as {
    session?: { id?: unknown };
  };
  return typeof body.session?.id === "string" ? body.session.id : null;
}

async function getLiveSession(
  client: LiveClient,
  sessionId: string
): Promise<Record<string, unknown> | null> {
  const response = await liveFetch(
    client,
    `/api/sessions/current?sessionId=${encodeURIComponent(sessionId)}`
  );
  if (!response.ok) return null;
  const body = (await response.json()) as {
    session?: Record<string, unknown> | null;
  };
  return body.session ?? null;
}

async function getLiveDisplay(
  client: LiveClient,
  sessionId: string
): Promise<{ messages: unknown[]; epoch: number } | null> {
  const response = await liveFetch(
    client,
    `/api/sessions/current/display?sessionId=${encodeURIComponent(sessionId)}`
  );
  if (!response.ok) return null;
  const body = (await response.json()) as {
    displayMessages?: unknown[];
    displayEpoch?: number;
  };
  return {
    messages: Array.isArray(body.displayMessages) ? body.displayMessages : [],
    epoch: typeof body.displayEpoch === "number" ? body.displayEpoch : 0,
  };
}

async function liveList(
  client: LiveClient
): Promise<Array<{ id: string }>> {
  const response = await liveFetch(client, "/api/sessions");
  if (!response.ok) return [];
  const body = (await response.json()) as {
    sessions?: Array<{ id: string }>;
  };
  return Array.isArray(body.sessions) ? body.sessions : [];
}

async function cleanupLive(client: LiveClient): Promise<void> {
  await liveFetch(client, "/api/sessions", { method: "DELETE" }).catch(
    () => undefined
  );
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
        try {
          const sessionA = await createLiveSession(a);
          await createLiveSession(b);
          const failures: string[] = [];
          if (!sessionA) failures.push("owner A session was not created");
          const own = sessionA ? await getLiveSession(a, sessionA) : null;
          const foreign = sessionA ? await getLiveSession(b, sessionA) : null;
          if (!own) failures.push("owner A cannot read its own session");
          if (foreign) failures.push("owner B read owner A's session");
          return result(["owner session read stayed scoped"], failures);
        } finally {
          await cleanupLive(a);
          await cleanupLive(b);
        }
      },
    },
    {
      id: "live-session-list",
      category: "session",
      description: "Session lists do not cross owners",
      run: async () => {
        const a = client();
        const b = client();
        try {
          const sessionA = await createLiveSession(a);
          const sessionB = await createLiveSession(b);
          const failures: string[] = [];
          const listA = await liveList(a);
          const listB = await liveList(b);
          if (!sessionA || !listA.some((item) => item.id === sessionA))
            failures.push("owner A list is missing its session");
          if (!sessionB || !listB.some((item) => item.id === sessionB))
            failures.push("owner B list is missing its session");
          if (sessionB && listA.some((item) => item.id === sessionB))
            failures.push("owner A list contains owner B's session");
          if (sessionA && listB.some((item) => item.id === sessionA))
            failures.push("owner B list contains owner A's session");
          return result(["session lists stayed owner-scoped"], failures);
        } finally {
          await cleanupLive(a);
          await cleanupLive(b);
        }
      },
    },
    {
      id: "live-display-isolation",
      category: "display",
      description: "Rich display snapshots do not cross owners",
      run: async () => {
        const a = client();
        const b = client();
        try {
          const sessionA = await createLiveSession(a);
          await createLiveSession(b);
          const failures: string[] = [];
          if (!sessionA) failures.push("owner A session was not created");
          if (sessionA) {
            const put = await liveFetch(
              a,
              "/api/sessions/current/display",
              {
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
              }
            );
            if (!put.ok) failures.push(`display PUT failed (${put.status})`);
            const own = await getLiveDisplay(a, sessionA);
            const foreign = await getLiveDisplay(b, sessionA);
            if (!own || own.messages.length !== 1)
              failures.push("owner A display was not stored");
            if (foreign && foreign.messages.length > 0)
              failures.push("owner B read owner A's display");
          }
          return result(["display snapshot stayed owner-scoped"], failures);
        } finally {
          await cleanupLive(a);
          await cleanupLive(b);
        }
      },
    },
    {
      id: "live-display-epoch",
      category: "display",
      description: "A stale display epoch is rejected",
      run: async () => {
        const a = client();
        try {
          const sessionId = await createLiveSession(a);
          const failures: string[] = [];
          if (!sessionId) failures.push("session was not created");
          if (sessionId) {
            const response = await liveFetch(
              a,
              "/api/sessions/current/display",
              {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sessionId,
                  expectedEpoch: 99,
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
            const body = (await response.json()) as { code?: string };
            if (response.status !== 409)
              failures.push(`expected 409, got ${response.status}`);
            if (body.code !== "display_conflict")
              failures.push("409 did not report display_conflict");
          }
          return result(["stale display epoch rejected"], failures);
        } finally {
          await cleanupLive(a);
        }
      },
    },
    {
      id: "live-bulk-delete",
      category: "lifecycle",
      description: "Bulk delete is owner-scoped",
      run: async () => {
        const a = client();
        const b = client();
        try {
          const sessionA = await createLiveSession(a);
          const sessionB = await createLiveSession(b);
          const failures: string[] = [];
          const deleted = await liveFetch(b, "/api/sessions", {
            method: "DELETE",
          });
          if (!deleted.ok) failures.push(`bulk delete failed (${deleted.status})`);
          if (sessionA && !(await getLiveSession(a, sessionA)))
            failures.push("owner A session was deleted by owner B");
          if (sessionB && (await getLiveSession(b, sessionB)))
            failures.push("owner B session survived bulk delete");
          return result(["bulk delete stayed owner-scoped"], failures);
        } finally {
          await cleanupLive(a);
          await cleanupLive(b);
        }
      },
    },
  ];
}
