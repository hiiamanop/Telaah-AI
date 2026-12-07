import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { MAX_CHAT_IMAGE_BYTES, putChatImage } from "@/lib/chat/store";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = await guardRateLimit(
    req,
    "chatImages",
    RATE_LIMIT_RULES.chatImages
  );
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const maxBody = Math.ceil(MAX_CHAT_IMAGE_BYTES * 1.4);
  if (Number(req.headers.get("content-length") ?? 0) > maxBody + 1024) {
    return NextResponse.json({ error: "Image is too large." }, { status: 413 });
  }

  let body: { dataUrl?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body.dataUrl !== "string" || body.dataUrl.length > maxBody) {
    return NextResponse.json({ error: "Invalid image data." }, { status: 400 });
  }

  try {
    const url = await putChatImage(ownerId, body.dataUrl);
    return NextResponse.json({ success: true, url });
  } catch (error: any) {
    const status = error?.message === "Image is too large." ? 413 : 400;
    return NextResponse.json(
      { error: error?.message || "Failed to store image." },
      { status }
    );
  }
}
