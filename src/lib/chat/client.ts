import type { ChatSession } from "@/components/chat/types";

export interface ChatSessionSummary {
  id: string;
  title: string;
  symbol?: string;
  date: string;
  updatedAt: number;
  isPinned: boolean;
  messageCount: number;
}

const uploadedImages = new Map<string, string>();
const MAX_UPLOAD_CACHE = 40;

function rememberUpload(dataUrl: string, url: string): void {
  if (uploadedImages.size >= MAX_UPLOAD_CACHE) {
    const oldest = uploadedImages.keys().next().value;
    if (oldest) uploadedImages.delete(oldest);
  }
  uploadedImages.set(dataUrl, url);
}

export async function uploadChatImage(dataUrl: string): Promise<string> {
  const cached = uploadedImages.get(dataUrl);
  if (cached) return cached;

  const res = await fetch("/api/chat/images", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.url !== "string") {
    throw new Error(data.error || "Gagal mengunggah gambar.");
  }
  rememberUpload(dataUrl, data.url);
  return data.url;
}

async function prepareSession(session: ChatSession): Promise<ChatSession> {
  const messages = await Promise.all(
    (session.messages || []).map(async (message) => {
      if (!message.images || message.images.length === 0) return message;
      const images: string[] = [];
      for (const image of message.images) {
        if (!image.startsWith("data:")) {
          images.push(image);
          continue;
        }
        try {
          images.push(await uploadChatImage(image));
        } catch (error) {
          console.warn("Chat image upload failed; dropping image from server copy.", error);
        }
      }
      return { ...message, images: images.length > 0 ? images : undefined };
    })
  );

  return { ...session, messages };
}

async function putSession(session: ChatSession): Promise<void> {
  const payload = await prepareSession(session);
  let body = JSON.stringify(payload);
  if (body.length > 2 * 1024 * 1024) {
    // Images are the usual cause. Keep the conversation text and report.
    body = JSON.stringify({
      ...payload,
      messages: payload.messages.map((message) => ({ ...message, images: undefined })),
    });
  }
  if (body.length > 2 * 1024 * 1024) {
    throw new Error("Sesi terlalu besar untuk disimpan di server.");
  }

  const res = await fetch(`/api/chat/sessions/${encodeURIComponent(session.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Gagal menyimpan sesi.");
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSession: ChatSession | null = null;
let saveChain: Promise<void> = Promise.resolve();

/**
 * Debounced, serialized save. Rapid message updates collapse into the latest
 * session snapshot, and a failed save is retried by the next update.
 */
export function queueChatSessionSave(session: ChatSession, delayMs = 600): void {
  pendingSession = session;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const snapshot = pendingSession;
    pendingSession = null;
    saveTimer = null;
    if (!snapshot) return;
    saveChain = saveChain
      .then(() => putSession(snapshot))
      .catch((error) => {
        console.warn("Server chat save failed:", error);
      });
  }, delayMs);
}

export async function saveChatSessionNow(session: ChatSession): Promise<void> {
  await putSession(session);
}

export async function fetchChatSessions(): Promise<ChatSessionSummary[]> {
  const res = await fetch("/api/chat/sessions", { cache: "no-store" });
  if (!res.ok) throw new Error("Gagal memuat riwayat obrolan.");
  const data = await res.json();
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function fetchChatSession(
  sessionId: string
): Promise<ChatSession | null> {
  const res = await fetch(
    `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
    { cache: "no-store" }
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Gagal memuat sesi obrolan.");
  const data = await res.json();
  return data.session ?? null;
}

export async function deleteChatSession(sessionId: string): Promise<void> {
  const res = await fetch(
    `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" }
  );
  if (!res.ok) throw new Error("Gagal menghapus sesi.");
}

export async function clearChatSessions(): Promise<void> {
  const res = await fetch("/api/chat/sessions", { method: "DELETE" });
  if (!res.ok) throw new Error("Gagal menghapus riwayat obrolan.");
}

export async function patchChatSession(
  sessionId: string,
  patch: { isPinned?: boolean; title?: string }
): Promise<void> {
  const res = await fetch(
    `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) throw new Error("Gagal memperbarui sesi.");
}

export function summaryToSession(summary: ChatSessionSummary): ChatSession {
  return {
    id: summary.id,
    title: summary.title,
    symbol: summary.symbol,
    date: summary.date,
    messages: [],
    report: null,
    isPinned: summary.isPinned,
  };
}
