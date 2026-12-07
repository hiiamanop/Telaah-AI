import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export const MAX_CHAT_SESSIONS = 50;
export const MAX_CHAT_MESSAGES = 200;
export const MAX_CHAT_SESSION_BYTES = 2 * 1024 * 1024;
export const MAX_CHAT_IMAGE_BYTES = 2 * 1024 * 1024;

export interface StoredChatMessage {
  id: string;
  sender: "user" | "assistant";
  timestamp: string;
  text: string;
  images?: string[];
  stockCard?: unknown;
  compareCard?: unknown;
  factCheckCard?: unknown;
}

export interface StoredChatSession {
  id: string;
  title: string;
  symbol?: string;
  date: string;
  messages: StoredChatMessage[];
  report?: unknown;
  isPinned?: boolean;
  updatedAt: number;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  symbol?: string;
  date: string;
  updatedAt: number;
  isPinned: boolean;
  messageCount: number;
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const OWNER_KEY_PATTERN = /^[a-f0-9]{32}$/;
const IMAGE_FILE_PATTERN = /^[a-f0-9]{64}\.(png|jpg|jpeg|webp|gif)$/;

function storeRoot(): string {
  return process.env.CHAT_STORE_DIR || path.join(process.cwd(), "data", "chat");
}

function imageRoot(): string {
  return process.env.CHAT_IMAGE_DIR || path.join(process.cwd(), "data", "chat-images");
}

export function ownerStorageKey(ownerId: string): string {
  return createHash("sha256").update(ownerId).digest("hex").slice(0, 32);
}

function ownerDir(ownerId: string): string {
  return path.join(storeRoot(), ownerStorageKey(ownerId));
}

function sessionFile(ownerId: string, sessionId: string): string {
  return path.join(ownerDir(ownerId), `${sessionId}.json`);
}

function indexFile(ownerId: string): string {
  return path.join(ownerDir(ownerId), "index.json");
}

async function writeAtomic(file: string, value: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${randomUUID()}`;
  await fs.writeFile(temp, value, "utf8");
  await fs.rename(temp, file);
}

function summaryFor(session: StoredChatSession): ChatSessionSummary {
  return {
    id: session.id,
    title: session.title.slice(0, 120),
    symbol: session.symbol,
    date: session.date,
    updatedAt: session.updatedAt,
    isPinned: Boolean(session.isPinned),
    messageCount: session.messages.length,
  };
}

function sortSummaries(summaries: ChatSessionSummary[]): ChatSessionSummary[] {
  return summaries.sort((left, right) => {
    if (left.isPinned !== right.isPinned) return left.isPinned ? -1 : 1;
    return right.updatedAt - left.updatedAt;
  });
}

async function readIndex(ownerId: string): Promise<ChatSessionSummary[]> {
  try {
    const raw = await fs.readFile(indexFile(ownerId), "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortSummaries(
      parsed
        .filter(
          (item): item is ChatSessionSummary =>
            Boolean(item) &&
            typeof item.id === "string" &&
            typeof item.title === "string" &&
            typeof item.updatedAt === "number"
        )
        .slice(0, MAX_CHAT_SESSIONS)
    );
  } catch {
    return [];
  }
}

async function rebuildIndex(ownerId: string): Promise<ChatSessionSummary[]> {
  try {
    const dir = ownerDir(ownerId);
    const entries = await fs.readdir(dir);
    const sessions: ChatSessionSummary[] = [];
    for (const entry of entries) {
      if (!entry.endsWith(".json") || entry === "index.json") continue;
      try {
        const raw = await fs.readFile(path.join(dir, entry), "utf8");
        const session = JSON.parse(raw) as StoredChatSession;
        if (session?.id && SESSION_ID_PATTERN.test(session.id)) {
          sessions.push(summaryFor(session));
        }
      } catch {
        // Skip corrupted session files.
      }
    }
    const sorted = sortSummaries(sessions).slice(0, MAX_CHAT_SESSIONS);
    await writeAtomic(indexFile(ownerId), JSON.stringify(sorted));
    return sorted;
  } catch {
    return [];
  }
}

export async function listChatSessions(
  ownerId: string
): Promise<ChatSessionSummary[]> {
  const index = await readIndex(ownerId);
  if (index.length > 0) return index;
  return rebuildIndex(ownerId);
}

function sanitizeText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function sanitizeImages(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const images = value
    .filter((item): item is string => typeof item === "string" && item.length > 0)
    .slice(0, 4);
  return images.length > 0 ? images : undefined;
}

function sanitizeMessage(value: unknown): StoredChatMessage | null {
  if (!value || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  const sender = message.sender === "assistant" ? "assistant" : "user";
  const text = sanitizeText(message.text, 40_000);
  const images = sanitizeImages(message.images);
  if (
    !text &&
    !images &&
    !message.stockCard &&
    !message.compareCard &&
    !message.factCheckCard
  ) {
    return null;
  }

  return {
    id: sanitizeText(message.id, 80) || `msg_${randomUUID()}`,
    sender,
    timestamp: sanitizeText(message.timestamp, 40),
    text,
    ...(images ? { images } : {}),
    ...(message.stockCard ? { stockCard: message.stockCard } : {}),
    ...(message.compareCard ? { compareCard: message.compareCard } : {}),
    ...(message.factCheckCard ? { factCheckCard: message.factCheckCard } : {}),
  };
}

export function sanitizeChatSession(
  value: unknown,
  sessionId: string
): StoredChatSession | null {
  if (!SESSION_ID_PATTERN.test(sessionId)) return null;
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const messages = Array.isArray(input.messages)
    ? input.messages
        .map(sanitizeMessage)
        .filter((message): message is StoredChatMessage => Boolean(message))
        .slice(-MAX_CHAT_MESSAGES)
    : [];

  const title =
    sanitizeText(input.title, 120).trim() ||
    sanitizeText(messages.find((message) => message.sender === "user")?.text, 60) ||
    "Obrolan Baru";

  return {
    id: sessionId,
    title,
    symbol: sanitizeText(input.symbol, 12).toUpperCase() || undefined,
    date: sanitizeText(input.date, 60),
    messages,
    ...(input.report ? { report: input.report } : {}),
    isPinned: Boolean(input.isPinned),
    updatedAt: Date.now(),
  };
}

export async function getChatSession(
  ownerId: string,
  sessionId: string
): Promise<StoredChatSession | null> {
  if (!SESSION_ID_PATTERN.test(sessionId)) return null;
  try {
    const raw = await fs.readFile(sessionFile(ownerId, sessionId), "utf8");
    const session = JSON.parse(raw) as StoredChatSession;
    if (!session || session.id !== sessionId) return null;
    return session;
  } catch {
    return null;
  }
}

export async function putChatSession(
  ownerId: string,
  sessionId: string,
  value: unknown
): Promise<ChatSessionSummary> {
  const session = sanitizeChatSession(value, sessionId);
  if (!session) throw new Error("Invalid chat session.");

  const serialized = JSON.stringify(session);
  if (Buffer.byteLength(serialized, "utf8") > MAX_CHAT_SESSION_BYTES) {
    throw new Error("Chat session is too large.");
  }

  await writeAtomic(sessionFile(ownerId, sessionId), serialized);

  const summaries = (await listChatSessions(ownerId)).filter(
    (item) => item.id !== sessionId
  );
  summaries.push(summaryFor(session));
  const next = sortSummaries(summaries).slice(0, MAX_CHAT_SESSIONS);
  await writeAtomic(indexFile(ownerId), JSON.stringify(next));

  // Enforce the session cap on disk as well as in the index.
  const keep = new Set(next.map((item) => item.id));
  for (const summary of summaries) {
    if (!keep.has(summary.id)) {
      await fs.rm(sessionFile(ownerId, summary.id), { force: true });
    }
  }

  return summaryFor(session);
}

export async function patchChatSession(
  ownerId: string,
  sessionId: string,
  patch: { isPinned?: boolean; title?: string }
): Promise<ChatSessionSummary | null> {
  const session = await getChatSession(ownerId, sessionId);
  if (!session) return null;
  if (typeof patch.isPinned === "boolean") session.isPinned = patch.isPinned;
  if (typeof patch.title === "string" && patch.title.trim()) {
    session.title = patch.title.trim().slice(0, 120);
  }
  return putChatSession(ownerId, sessionId, session);
}

export async function deleteChatSession(
  ownerId: string,
  sessionId: string
): Promise<boolean> {
  if (!SESSION_ID_PATTERN.test(sessionId)) return false;
  const summaries = await listChatSessions(ownerId);
  const existed = summaries.some((item) => item.id === sessionId);
  await fs.rm(sessionFile(ownerId, sessionId), { force: true });
  const next = summaries.filter((item) => item.id !== sessionId);
  await writeAtomic(indexFile(ownerId), JSON.stringify(next));
  return existed;
}

export async function clearChatSessions(ownerId: string): Promise<number> {
  const summaries = await listChatSessions(ownerId);
  for (const summary of summaries) {
    await fs.rm(sessionFile(ownerId, summary.id), { force: true });
  }
  await writeAtomic(indexFile(ownerId), JSON.stringify([]));
  return summaries.length;
}

export async function putChatImage(
  ownerId: string,
  dataUrl: string
): Promise<string> {
  const match = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/i.exec(
    dataUrl
  );
  if (!match) throw new Error("Invalid image data.");
  const extension = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_CHAT_IMAGE_BYTES) {
    throw new Error("Image is too large.");
  }
  const hash = createHash("sha256").update(buffer).digest("hex");
  const ownerKey = ownerStorageKey(ownerId);
  const dir = path.join(imageRoot(), ownerKey);
  await fs.mkdir(dir, { recursive: true });
  const file = `${hash}.${extension}`;
  await fs.writeFile(path.join(dir, file), buffer);
  return `/api/chat/images/${ownerKey}/${file}`;
}

export async function getChatImage(
  ownerKey: string,
  file: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!OWNER_KEY_PATTERN.test(ownerKey) || !IMAGE_FILE_PATTERN.test(file)) {
    return null;
  }
  const extension = file.split(".").pop() ?? "";
  const contentType =
    extension === "png"
      ? "image/png"
      : extension === "webp"
        ? "image/webp"
        : extension === "gif"
          ? "image/gif"
          : "image/jpeg";
  try {
    const buffer = await fs.readFile(path.join(imageRoot(), ownerKey, file));
    return { buffer, contentType };
  } catch {
    return null;
  }
}
