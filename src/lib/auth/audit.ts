import { appendFile, mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

export interface AuthEvent {
  timestamp: string;
  email: string;
  result: "success" | "failure";
  reason?: string;
  ip?: string;
  userAgent?: string;
}

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_EVENTS = 500;

function eventsFile(): string {
  return (
    process.env.AUTH_EVENTS_FILE ||
    path.join(process.cwd(), "data", "auth", "events.jsonl")
  );
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max).trim() : "";
}

export function requestContext(headers: Headers): {
  ip: string;
  userAgent: string;
} {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ip: clean(headers.get("cf-connecting-ip") || forwarded, 80),
    userAgent: clean(headers.get("user-agent"), 200),
  };
}

export async function recordAuthEvent(input: {
  email: string;
  result: "success" | "failure";
  reason?: string;
  ip?: string;
  userAgent?: string;
}): Promise<void> {
  const event: AuthEvent = {
    timestamp: new Date().toISOString(),
    email: clean(input.email, 160).toLowerCase(),
    result: input.result,
    ...(input.reason ? { reason: clean(input.reason, 80) } : {}),
    ...(input.ip ? { ip: clean(input.ip, 80) } : {}),
    ...(input.userAgent ? { userAgent: clean(input.userAgent, 200) } : {}),
  };

  const file = eventsFile();
  try {
    await mkdir(path.dirname(file), { recursive: true });
    try {
      const info = await stat(file);
      if (info.size > MAX_FILE_BYTES) {
        await rename(file, `${file}.1`);
      }
    } catch {
      // No existing file.
    }
    await appendFile(file, `${JSON.stringify(event)}\n`, "utf8");
  } catch (error) {
    console.warn("Auth audit write failed:", error);
  }
}

export async function listAuthEvents(limit = 50): Promise<AuthEvent[]> {
  const bounded = Math.max(1, Math.min(MAX_EVENTS, Math.floor(limit)));
  try {
    const raw = await readFile(eventsFile(), "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .slice(-bounded)
      .reverse()
      .map((line) => {
        try {
          return JSON.parse(line) as AuthEvent;
        } catch {
          return null;
        }
      })
      .filter((event): event is AuthEvent => Boolean(event));
  } catch {
    return [];
  }
}

export async function clearAuthEvents(): Promise<void> {
  const file = eventsFile();
  await Promise.all([
    rm(file, { force: true }),
    rm(`${file}.1`, { force: true }),
  ]).catch(() => undefined);
}
