import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth/session";

const COOKIE_NAME = "telaah_owner";
const FALLBACK_SECRET = randomUUID();
const TTL_SECONDS = 30 * 24 * 60 * 60;

function secret(): string {
  return process.env.OWNER_SECRET || process.env.SESSION_SECRET || FALLBACK_SECRET;
}

function sign(ownerId: string): string {
  return createHmac("sha256", secret()).update(ownerId).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseOwnerCookie(value: string | undefined): string | null {
  if (!value) return null;
  const [ownerId, signature] = value.split(".");
  if (!ownerId || !signature) return null;
  return safeEqual(sign(ownerId), signature) ? ownerId : null;
}

export function getOwnerId(req: NextRequest): string | null {
  const auth = getAuthSession(req);
  if (auth) return auth.ownerId;
  return parseOwnerCookie(req.cookies?.get?.(COOKIE_NAME)?.value);
}

export function newOwnerId(): string {
  return `own_${randomUUID()}`;
}

export function setOwnerCookie(response: NextResponse, ownerId: string): void {
  response.cookies.set({
    name: COOKIE_NAME,
    value: `${ownerId}.${sign(ownerId)}`,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TTL_SECONDS,
  });
}

export function ensureOwner(req: NextRequest): { ownerId: string; isNew: boolean } {
  const auth = getAuthSession(req);
  if (auth) return { ownerId: auth.ownerId, isNew: false };
  const existing = parseOwnerCookie(req.cookies?.get?.(COOKIE_NAME)?.value);
  if (existing) return { ownerId: existing, isNew: false };
  return { ownerId: newOwnerId(), isNew: true };
}
