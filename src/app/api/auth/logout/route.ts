import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl } from "@/lib/auth/google";
import { clearAuthCookie } from "@/lib/auth/session";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const response = NextResponse.redirect(`${appBaseUrl(req)}/login`);
  clearAuthCookie(response);
  return response;
}
