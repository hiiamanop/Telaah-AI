import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const AUTH_COOKIE = "telaah_auth";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
}

export interface AuthSession {
  v: 1;
  sub: string;
  email: string;
  name: string;
  picture?: string;
  ownerId: string;
  jti: string;
  sessionVersion: string;
  iat: number;
  exp: number;
}

export function currentSessionVersion(): string {
  return (process.env.AUTH_SESSION_VERSION || "1").trim() || "1";
}

function secret(): string {
  const value =
    process.env.AUTH_SESSION_SECRET ||
    process.env.OWNER_SECRET ||
    process.env.SESSION_SECRET;
  if (!value) {
    throw new Error("AUTH_SESSION_SECRET/OWNER_SECRET belum diset.");
  }
  return value;
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function sign(payload: string): string {
  return base64url(createHmac("sha256", secret()).update(payload).digest());
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Stable owner id derived from the Google subject, never from email. */
export function ownerIdForGoogleSub(sub: string): string {
  return `own_google_${createHash("sha256").update(sub).digest("hex").slice(0, 24)}`;
}

export function createSessionToken(profile: GoogleProfile): string {
  const now = Math.floor(Date.now() / 1000);
  const session: AuthSession = {
    v: 1,
    sub: profile.sub,
    email: profile.email,
    name: profile.name,
    picture: profile.picture,
    ownerId: ownerIdForGoogleSub(profile.sub),
    jti: randomUUID(),
    sessionVersion: currentSessionVersion(),
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const payload = base64url(JSON.stringify(session));
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string): AuthSession | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  if (!safeEqual(signature, sign(payload))) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
        "utf8"
      )
    ) as AuthSession;
    if (parsed.v !== 1 || !parsed.ownerId || !parsed.email) return null;
    if ((parsed.sessionVersion ?? "1") !== currentSessionVersion()) return null;
    if (!Number.isFinite(parsed.exp) || parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getAuthSession(req: NextRequest): AuthSession | null {
  const token = req.cookies?.get?.(AUTH_COOKIE)?.value;
  if (!token) return null;
  try {
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export function setAuthCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: AUTH_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearAuthCookie(response: NextResponse): void {
  response.cookies.set({
    name: AUTH_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Only allow same-origin relative paths. Reject protocol-relative URLs and
 * anything that could become an open redirect.
 */
export function safeReturnTo(value: string | null | undefined, fallback = "/"): string {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (value.startsWith("/api/auth/")) return fallback;
  return value;
}
