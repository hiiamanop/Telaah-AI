import { randomUUID } from "node:crypto";
import type Redis from "ioredis";
import { getRedisReady } from "@/lib/storage/redis";
import type { ChatSessionSummary } from "./store";

export type ChatEvent =
  | { type: "session_deleted"; sessionId: string }
  | { type: "session_pinned"; sessionId: string; isPinned: boolean }
  | { type: "sessions_cleared" }
  | { type: "session_saved"; sessionId: string; summary?: ChatSessionSummary };

interface Envelope {
  id: string;
  origin: string;
  at: string;
  event: ChatEvent;
}

type Listener = (event: ChatEvent) => void;

interface ChatEventHub {
  origin: string;
  listeners: Map<string, Set<Listener>>;
  subscribers: Map<string, Redis>;
  pending: Set<string>;
}

const globalForChatEvents = globalThis as typeof globalThis & {
  __telaahChatEvents?: ChatEventHub;
};

const hub: ChatEventHub =
  globalForChatEvents.__telaahChatEvents ??
  (globalForChatEvents.__telaahChatEvents = {
    origin: randomUUID(),
    listeners: new Map(),
    subscribers: new Map(),
    pending: new Set(),
  });

function channelFor(ownerId: string): string {
  return `telaah:chat:events:${ownerId}`;
}

function dispatch(ownerId: string, event: ChatEvent): void {
  const listeners = hub.listeners.get(ownerId);
  if (!listeners) return;
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // One broken SSE client must not stop the others.
    }
  }
}

export async function publishChatEvent(
  ownerId: string,
  event: ChatEvent
): Promise<void> {
  dispatch(ownerId, event);
  try {
    const client = await getRedisReady(300);
    if (!client) return;
    const envelope: Envelope = {
      id: randomUUID(),
      origin: hub.origin,
      at: new Date().toISOString(),
      event,
    };
    await client.publish(channelFor(ownerId), JSON.stringify(envelope));
  } catch {
    // Local listeners already received the event.
  }
}

async function ensureSubscriber(ownerId: string): Promise<void> {
  if (hub.subscribers.has(ownerId) || hub.pending.has(ownerId)) return;
  hub.pending.add(ownerId);
  try {
    const base = await getRedisReady(1_500);
    if (!base) return;
    const subscriber = base.duplicate({ lazyConnect: true });
    subscriber.on("error", () => {
      // Local listeners still work while Redis recovers.
    });
    await subscriber.connect();
    await subscriber.subscribe(channelFor(ownerId));
    subscriber.on("message", (_channel, message) => {
      try {
        const parsed = JSON.parse(message) as Envelope;
        if (!parsed.event || parsed.origin === hub.origin) return;
        dispatch(ownerId, parsed.event);
      } catch {
        // Ignore malformed events.
      }
    });
    hub.subscribers.set(ownerId, subscriber);
  } catch {
    // Without Redis, in-process SSE still works.
  } finally {
    hub.pending.delete(ownerId);
  }
}

export function subscribeChatEvents(
  ownerId: string,
  listener: Listener
): () => void {
  const listeners = hub.listeners.get(ownerId) ?? new Set<Listener>();
  listeners.add(listener);
  hub.listeners.set(ownerId, listeners);
  void ensureSubscriber(ownerId);

  return () => {
    const current = hub.listeners.get(ownerId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      hub.listeners.delete(ownerId);
    }
  };
}

export function activeChatEventListeners(ownerId?: string): number {
  if (ownerId) return hub.listeners.get(ownerId)?.size ?? 0;
  let total = 0;
  for (const listeners of hub.listeners.values()) total += listeners.size;
  return total;
}
