import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { getChatImage, ownerStorageKey } from "@/lib/chat/store";

interface RouteContext {
  params: Promise<{ owner: string; file: string }>;
}

export async function GET(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { owner, file } = await context.params;
  if (owner !== ownerStorageKey(ownerId)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const image = await getChatImage(owner, file);
  if (!image) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(image.buffer), {
    headers: {
      "Content-Type": image.contentType,
      "Content-Length": String(image.buffer.byteLength),
      "Cache-Control": "private, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
