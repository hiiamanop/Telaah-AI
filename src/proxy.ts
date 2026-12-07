import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, verifySessionToken } from "@/lib/auth/session";

const PUBLIC_PATHS = new Set([
  "/login",
  "/api/auth/login",
  "/api/auth/callback",
  "/api/auth/logout",
  "/api/auth/me",
  "/api/health",
  "/api/health/live",
  "/api/health/ready",
  "/api/telegram/webhook",
  "/api/brief/harmonic",
  "/api/alerts/run",
  "/api/stockbit/session-check",
]);

const PUBLIC_PREFIXES = ["/_next/", "/brand/", "/images/", "/favicon.ico"];

function isPublic(pathname: string): boolean {
  return (
    PUBLIC_PATHS.has(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

export async function proxy(req: NextRequest): Promise<NextResponse> {
  const { pathname, search } = req.nextUrl;

  if (isPublic(pathname)) {
    // A signed-in user should not sit on the login screen.
    if (pathname === "/login") {
      const token = req.cookies.get(AUTH_COOKIE)?.value;
      let session = null;
      try {
        session = token ? verifySessionToken(token) : null;
      } catch {
        session = null;
      }
      if (session) return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  const token = req.cookies.get(AUTH_COOKIE)?.value;
  let session = null;
  try {
    session = token ? verifySessionToken(token) : null;
  } catch {
    session = null;
  }
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Unauthorized. Silakan login terlebih dahulu." },
        { status: 401 }
      );
    }
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  const headers = new Headers(req.headers);
  headers.set("x-telaah-owner", session.ownerId);
  headers.set("x-telaah-email", session.email);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|images/).*)"],
};
