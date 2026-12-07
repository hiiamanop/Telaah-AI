import { NextRequest } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { subscribeChatEvents, type ChatEvent } from "@/lib/chat/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEARTBEAT_MS = 20_000;

export async function GET(req: NextRequest): Promise<Response> {
  const limited = await guardRateLimit(
    req,
    "chatStream",
    RATE_LIMIT_RULES.chatStream
  );
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return new Response("Unauthorized.", { status: 401 });
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(
              `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
            )
          );
        } catch {
          cleanup();
        }
      };

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          cleanup();
        }
      }, HEARTBEAT_MS);

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };

      const unsubscribe = subscribeChatEvents(ownerId, (event: ChatEvent) => {
        send("chat", event);
      });

      cleanup = () => {
        unsubscribe();
        close();
      };

      send("ready", { connected: true });
      req.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
