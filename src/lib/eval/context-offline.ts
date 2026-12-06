import {
  SessionConflictError,
  appendSessionMessages,
  applyActiveSymbol,
  createSession,
  deleteAllSessions,
  deleteSession,
  getSession,
  listSessionSummaries,
  mutateSession,
  newOwnerId,
  newSessionId,
  resetSession,
  saveSession,
} from "@/lib/session/store";
import {
  deleteSessionReport,
  getSessionReport,
  storeSessionReport,
} from "@/lib/session/report";
import { reportCacheScope } from "@/lib/vector/cache-scope";
import type {
  ContextEvalScenario,
  ContextScenarioResult,
} from "./context-types";

function result(
  evidence: string[],
  failures: string[]
): ContextScenarioResult {
  return { passed: failures.length === 0, evidence, failures };
}

async function cleanup(
  ownerId: string,
  sessionIds: string[]
): Promise<void> {
  await Promise.all(
    sessionIds.map(async (sessionId) => {
      await deleteSession(ownerId, sessionId);
      await deleteSessionReport(ownerId, sessionId);
    })
  );
  await deleteAllSessions(ownerId);
}

function displayMessage(text: string) {
  return {
    id: `display_${text}`,
    sender: "assistant" as const,
    text,
    timestamp: "13:55",
    stockCard: { symbol: "BBCA", highlights: [] },
  };
}

export function createOfflineContextScenarios(): ContextEvalScenario[] {
  return [
    {
      id: "owner-session",
      category: "owner",
      description: "Same session id under two owners is isolated",
      run: async () => {
        const ownerA = newOwnerId();
        const ownerB = newOwnerId();
        const sessionId = newSessionId();
        try {
          await createSession(ownerA, sessionId);
          await createSession(ownerB, sessionId);
          const a = await getSession(ownerA, sessionId);
          const b = await getSession(ownerB, sessionId);
          const failures: string[] = [];
          if (!a) failures.push("owner A lost its session");
          if (!b) failures.push("owner B lost its session");
          if (a && a.ownerId !== ownerA)
            failures.push("owner A session has the wrong owner");
          if (b && b.ownerId !== ownerB)
            failures.push("owner B session has the wrong owner");
          return result(
            ["both owners have their own session record"],
            failures
          );
        } finally {
          await cleanup(ownerA, [sessionId]);
          await cleanup(ownerB, [sessionId]);
        }
      },
    },
    {
      id: "owner-report",
      category: "owner",
      description: "Report blobs are owner-scoped",
      run: async () => {
        const ownerA = newOwnerId();
        const ownerB = newOwnerId();
        const sessionId = newSessionId();
        const report = { symbol: "BBCA", directAnswer: "secret" };
        try {
          await createSession(ownerA, sessionId);
          await createSession(ownerB, sessionId);
          await storeSessionReport(ownerA, sessionId, report as any);
          const own = await getSessionReport(ownerA, sessionId);
          const other = await getSessionReport(ownerB, sessionId);
          const failures: string[] = [];
          if (!own) failures.push("owner A cannot read its own report");
          if (other) failures.push("owner B read owner A's report");
          return result(["only owner A sees the report blob"], failures);
        } finally {
          await cleanup(ownerA, [sessionId]);
          await cleanup(ownerB, [sessionId]);
        }
      },
    },
    {
      id: "owner-overwrite",
      category: "owner",
      description: "Creating the same id for another owner does not mutate the first",
      run: async () => {
        const ownerA = newOwnerId();
        const ownerB = newOwnerId();
        const sessionId = newSessionId();
        try {
          const created = await createSession(ownerA, sessionId);
          await saveSession({
            ...created,
            activeSymbol: "BBCA",
            activeReportId: "report-a",
          });
          await createSession(ownerB, sessionId);
          const a = await getSession(ownerA, sessionId);
          const b = await getSession(ownerB, sessionId);
          const failures: string[] = [];
          if (a?.activeSymbol !== "BBCA")
            failures.push("owner A active symbol was overwritten");
          if (b?.activeSymbol !== null)
            failures.push("owner B inherited owner A state");
          return result(["owner A state survived owner B create"], failures);
        } finally {
          await cleanup(ownerA, [sessionId]);
          await cleanup(ownerB, [sessionId]);
        }
      },
    },
    {
      id: "conversation-isolation",
      category: "session",
      description: "Two conversations under one owner stay isolated",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionA = newSessionId();
        const sessionB = newSessionId();
        try {
          await createSession(ownerId, sessionA);
          await createSession(ownerId, sessionB);
          await appendSessionMessages(ownerId, sessionA, [
            { role: "user", text: "chat A", at: "2026-12-06T00:00:00.000Z" },
          ]);
          const a = await getSession(ownerId, sessionA);
          await saveSession({
            ...a!,
            activeSymbol: "BBCA",
            displayMessages: [displayMessage("A card")],
          });
          await storeSessionReport(ownerId, sessionA, {
            symbol: "BBCA",
            directAnswer: "A only",
          } as any);
          const b = await getSession(ownerId, sessionB);
          const failures: string[] = [];
          if ((b?.messages ?? []).length !== 0)
            failures.push("chat B inherited chat A messages");
          if ((b?.displayMessages ?? []).length !== 0)
            failures.push("chat B inherited chat A display");
          if (await getSessionReport(ownerId, sessionB))
            failures.push("chat B read chat A report");
          if (!(await getSessionReport(ownerId, sessionA)))
            failures.push("chat A lost its own report");
          return result(["same-owner conversations stayed isolated"], failures);
        } finally {
          await cleanup(ownerId, [sessionA, sessionB]);
        }
      },
    },
    {
      id: "session-reset",
      category: "session",
      description: "A real symbol change clears messages and display",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionId = newSessionId();
        try {
          const created = await createSession(ownerId, sessionId);
          await appendSessionMessages(ownerId, sessionId, [
            { role: "user", text: "BBCA", at: "2026-12-06T00:00:00.000Z" },
          ]);
          const withDisplay = await getSession(ownerId, sessionId);
          await saveSession({
            ...withDisplay!,
            activeSymbol: "BBCA",
            displayMessages: [displayMessage("BBCA card")],
          });
          const reset = await resetSession(ownerId, sessionId, "BBRI");
          const failures: string[] = [];
          if (reset.messages.length !== 0) failures.push("messages were not cleared");
          if ((reset.displayMessages ?? []).length !== 0)
            failures.push("display was not cleared");
          if ((reset.displayEpoch ?? 0) < 1)
            failures.push("display epoch did not advance");
          return result(["messages/display cleared; epoch advanced"], failures);
        } finally {
          await cleanup(ownerId, [sessionId]);
        }
      },
    },
    {
      id: "same-symbol",
      category: "session",
      description: "Applying the same symbol preserves working memory",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionId = newSessionId();
        try {
          const created = await createSession(ownerId, sessionId);
          const populated = {
            ...created,
            activeSymbol: "BBCA",
            messages: [
              {
                role: "user" as const,
                text: "BBCA",
                at: "2026-12-06T00:00:00.000Z",
              },
            ],
            displayMessages: [displayMessage("BBCA card")],
          };
          await saveSession(populated);
          const updated = await mutateSession(ownerId, sessionId, (session) =>
            applyActiveSymbol(session, "bbca")
          );
          const failures: string[] = [];
          if (!updated || updated.messages.length !== 1)
            failures.push("same-symbol update cleared messages");
          if (!updated || (updated.displayMessages ?? []).length !== 1)
            failures.push("same-symbol update cleared display");
          return result(["same-symbol update preserved memory"], failures);
        } finally {
          await cleanup(ownerId, [sessionId]);
        }
      },
    },
    {
      id: "concurrent-append",
      category: "concurrency",
      description: "Concurrent appends preserve both messages",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionId = newSessionId();
        try {
          await createSession(ownerId, sessionId);
          await Promise.all([
            appendSessionMessages(ownerId, sessionId, [
              { role: "user", text: "first", at: "2026-12-06T00:00:00.000Z" },
            ]),
            appendSessionMessages(ownerId, sessionId, [
              {
                role: "assistant",
                text: "second",
                at: "2026-12-06T00:00:01.000Z",
              },
            ]),
          ]);
          const latest = await getSession(ownerId, sessionId);
          const texts = (latest?.messages ?? []).map((message) => message.text);
          const failures: string[] = [];
          if (texts.length !== 2) failures.push("one concurrent append was lost");
          if (!texts.includes("first") || !texts.includes("second"))
            failures.push("concurrent messages are incomplete");
          return result(["both concurrent appends survived"], failures);
        } finally {
          await cleanup(ownerId, [sessionId]);
        }
      },
    },
    {
      id: "stale-write",
      category: "concurrency",
      description: "A stale snapshot is rejected",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionId = newSessionId();
        try {
          const created = await createSession(ownerId, sessionId);
          await saveSession({ ...created, summary: "fresh" });
          let rejected = false;
          try {
            await saveSession({ ...created, summary: "stale" });
          } catch (error) {
            rejected = error instanceof SessionConflictError;
          }
          const latest = await getSession(ownerId, sessionId);
          const failures: string[] = [];
          if (!rejected) failures.push("stale write was not rejected");
          if (latest?.summary !== "fresh")
            failures.push("stale write overwrote fresh state");
          return result(["stale snapshot rejected; fresh state kept"], failures);
        } finally {
          await cleanup(ownerId, [sessionId]);
        }
      },
    },
    {
      id: "idempotent-create",
      category: "lifecycle",
      description: "Repeated create cannot regress version or active state",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionId = newSessionId();
        try {
          const created = await createSession(ownerId, sessionId);
          const updated = await saveSession({
            ...created,
            activeSymbol: "BBCA",
            activeReportId: "report-a",
          });
          const again = await createSession(ownerId, sessionId);
          const failures: string[] = [];
          if (again.version !== updated.version)
            failures.push("version regressed or advanced on create");
          if (again.activeSymbol !== "BBCA")
            failures.push("active symbol was lost on create");
          if (again.activeReportId !== "report-a")
            failures.push("active report was lost on create");
          return result(["create is idempotent"], failures);
        } finally {
          await cleanup(ownerId, [sessionId]);
        }
      },
    },
    {
      id: "undiscoverable",
      category: "lifecycle",
      description: "Tool sessions stay out of the history index",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionId = newSessionId();
        try {
          await createSession(ownerId, sessionId, { discoverable: false });
          await appendSessionMessages(ownerId, sessionId, [
            { role: "user", text: "tool run", at: "2026-12-06T00:00:00.000Z" },
          ]);
          const summaries = await listSessionSummaries(ownerId);
          const stored = await getSession(ownerId, sessionId);
          const failures: string[] = [];
          if (!stored) failures.push("tool session was not stored");
          if (summaries.some((summary) => summary.id === sessionId))
            failures.push("tool session entered the history list");
          return result(["tool session ignored by the index"], failures);
        } finally {
          await cleanup(ownerId, [sessionId]);
        }
      },
    },
    {
      id: "bulk-delete",
      category: "lifecycle",
      description: "Deleting one owner's sessions does not delete another's",
      run: async () => {
        const ownerA = newOwnerId();
        const ownerB = newOwnerId();
        const sessionA = newSessionId();
        const sessionB = newSessionId();
        const sessionB2 = newSessionId();
        try {
          await createSession(ownerA, sessionA);
          await createSession(ownerB, sessionB);
          await createSession(ownerB, sessionB2);
          await deleteAllSessions(ownerA);
          const failures: string[] = [];
          if (await getSession(ownerA, sessionA))
            failures.push("owner A session survived bulk delete");
          if (!(await getSession(ownerB, sessionB)))
            failures.push("owner B session was deleted");
          if (!(await getSession(ownerB, sessionB2)))
            failures.push("owner B second session was deleted");
          return result(["bulk delete stayed owner-scoped"], failures);
        } finally {
          await cleanup(ownerA, [sessionA]);
          await cleanup(ownerB, [sessionB, sessionB2]);
        }
      },
    },
    {
      id: "cache-scope",
      category: "cache",
      description: "Session cache tokens are distinct from each other and global",
      run: async () => {
        const a = reportCacheScope("chat_a");
        const b = reportCacheScope("chat_b");
        const global = reportCacheScope();
        const failures: string[] = [];
        if (a === b) failures.push("two sessions share one cache scope");
        if (a === global || b === global)
          failures.push("a session shares the global cache scope");
        if (!a.startsWith("session:")) failures.push("session scope is not namespaced");
        if (global !== "global") failures.push("global scope is not canonical");
        return result(["session and global cache scopes are distinct"], failures);
      },
    },
    {
      id: "display-epoch",
      category: "display",
      description: "Symbol reset advances the display epoch",
      run: async () => {
        const ownerId = newOwnerId();
        const sessionId = newSessionId();
        try {
          const created = await createSession(ownerId, sessionId);
          await saveSession({
            ...created,
            activeSymbol: "BBCA",
            displayMessages: [displayMessage("BBCA card")],
            displayEpoch: 0,
          });
          const reset = await resetSession(ownerId, sessionId, "BBRI");
          const failures: string[] = [];
          if ((reset.displayEpoch ?? 0) !== 1)
            failures.push("display epoch did not advance exactly once");
          if ((reset.displayMessages ?? []).length !== 0)
            failures.push("old display survived reset");
          return result(["display epoch advanced; old display cleared"], failures);
        } finally {
          await cleanup(ownerId, [sessionId]);
        }
      },
    },
  ];
}
