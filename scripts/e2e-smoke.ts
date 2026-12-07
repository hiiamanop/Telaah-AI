/**
 * API-level E2E smoke test. It does not require Google or an LLM.
 *
 *   E2E_BASE_URL=http://127.0.0.1:3000 \
 *   AUTH_SESSION_SECRET=... npx tsx scripts/e2e-smoke.ts
 *
 * Or pass E2E_AUTH_TOKEN directly.
 */

import { createSessionToken } from "../src/lib/auth/session";

const base = (process.env.E2E_BASE_URL || "http://127.0.0.1:3000").replace(
  /\/+$/,
  ""
);

function authToken(): string {
  if (process.env.E2E_AUTH_TOKEN) return process.env.E2E_AUTH_TOKEN;
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret) {
    throw new Error("E2E_AUTH_TOKEN atau AUTH_SESSION_SECRET wajib diisi.");
  }
  return createSessionToken({
    sub: "e2e-google-sub",
    email: process.env.AUTH_ALLOWED_EMAILS?.split(",")[0]?.trim() || "e2e@example.com",
    emailVerified: true,
    name: "E2E Owner",
  });
}

const cookie = `telaah_auth=${authToken()}`;
const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

function record(name: string, ok: boolean, detail = ""): void {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function request(
  path: string,
  init: RequestInit = {},
  authenticated = true
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (authenticated) headers.set("cookie", cookie);
  return fetch(`${base}${path}`, { ...init, headers, redirect: "manual" });
}

async function main() {
  const sessionId = `e2e_${Date.now()}`;

  try {
    const live = await request("/api/health/live", {}, false);
    record("health/live", live.status === 200, `HTTP ${live.status}`);

    const ready = await request("/api/health/ready", {}, false);
    record(
      "health/ready responds",
      ready.status === 200 || ready.status === 503,
      `HTTP ${ready.status}`
    );

    const login = await request("/login", {}, false);
    record("login page", login.status === 200, `HTTP ${login.status}`);

    const root = await request("/", {}, false);
    record(
      "root redirects to login",
      root.status === 307 && (root.headers.get("location") || "").includes("/login"),
      `HTTP ${root.status}`
    );

    const noAuth = await request(
      "/api/analyze",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: "halo" }),
      },
      false
    );
    record("analyze without session", noAuth.status === 401, `HTTP ${noAuth.status}`);

    const me = await request("/api/auth/me");
    const meBody = await me.json().catch(() => ({}));
    record(
      "auth/me",
      me.status === 200 && meBody.authenticated === true,
      `HTTP ${me.status}`
    );

    const list = await request("/api/chat/sessions");
    record("chat list", list.status === 200, `HTTP ${list.status}`);

    const put = await request(`/api/chat/sessions/${sessionId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: sessionId,
        title: "E2E smoke",
        date: new Date().toISOString(),
        messages: [{ id: "m1", sender: "user", timestamp: "00:00", text: "Halo" }],
      }),
    });
    record("chat put", put.status === 200, `HTTP ${put.status}`);

    const get = await request(`/api/chat/sessions/${sessionId}`);
    const getBody = await get.json().catch(() => ({}));
    record(
      "chat get",
      get.status === 200 && getBody.session?.id === sessionId,
      `HTTP ${get.status}`
    );

    const deleteSession = await request(`/api/chat/sessions/${sessionId}`, {
      method: "DELETE",
    });
    record("chat delete", deleteSession.status === 200, `HTTP ${deleteSession.status}`);

    const qa = await request("/api/qa", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        question: "Apa risikonya?",
        reportId: "rep_00000000-0000-4000-8000-000000000000",
      }),
    });
    record("qa rejects unknown report", qa.status === 409, `HTTP ${qa.status}`);

    const report = await request("/api/reports/rep_missing");
    record("report lookup rejects unknown", report.status === 404, `HTTP ${report.status}`);

    const usage = await request("/api/ops/llm-usage");
    record("ops usage", usage.status === 200, `HTTP ${usage.status}`);

    const events = await request("/api/auth/events");
    record("auth events", events.status === 200, `HTTP ${events.status}`);
  } finally {
    await request(`/api/chat/sessions/${sessionId}`, { method: "DELETE" }).catch(
      () => undefined
    );
  }

  const failed = checks.filter((check) => !check.ok);
  console.log(
    JSON.stringify(
      { checks: checks.length, passed: checks.length - failed.length, failed },
      null,
      2
    )
  );
  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
