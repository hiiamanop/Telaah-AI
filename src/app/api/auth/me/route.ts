import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth/session";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = getAuthSession(req);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    email: session.email,
    name: session.name,
    picture: session.picture ?? null,
  });
}
