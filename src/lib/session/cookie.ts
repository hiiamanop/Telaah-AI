import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "telaah_owner";
export const SESSION_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

const MIN_SESSION_SECRET_LENGTH = 32;
const PLACEHOLDER_SESSION_SECRET =
  "replace-with-a-random-32-byte-secret";

const OWNER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/i;

let fallbackSecret: string | null = null;
let warnedAboutFallback = false;

function getSessionSecret(explicit?: string): string {
  if (explicit) return explicit;

  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) {
    if (fromEnv === PLACEHOLDER_SESSION_SECRET) {
      throw new Error("SESSION_SECRET is still the example placeholder.");
    }
    if (
      process.env.NODE_ENV === "production" &&
      fromEnv.length < MIN_SESSION_SECRET_LENGTH
    ) {
      throw new Error(
        `SESSION_SECRET must be at least ${MIN_SESSION_SECRET_LENGTH} characters.`
      );
    }
    return fromEnv;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is required in production.");
  }

  if (!fallbackSecret) {
    fallbackSecret = randomBytes(32).toString("hex");
  }
  if (!warnedAboutFallback) {
    warnedAboutFallback = true;
    console.warn(
      "SESSION_SECRET is not set; using an in-process development secret."
    );
  }
  return fallbackSecret;
}

function signatureFor(ownerId: string, secret: string): string {
  return createHmac("sha256", secret).update(ownerId).digest("hex");
}

export function signOwnerCookie(
  ownerId: string,
  secret: string = getSessionSecret()
): string {
  if (!OWNER_ID_PATTERN.test(ownerId)) {
    throw new Error("ownerId must be a UUID.");
  }
  return `${ownerId}.${signatureFor(ownerId, secret)}`;
}

export function verifyOwnerCookie(
  value: string | undefined,
  secret: string = getSessionSecret()
): string | null {
  if (!value) return null;

  const separator = value.lastIndexOf(".");
  if (separator <= 0) return null;

  const ownerId = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  if (!OWNER_ID_PATTERN.test(ownerId) || !SIGNATURE_PATTERN.test(signature)) {
    return null;
  }

  const expected = signatureFor(ownerId, secret);
  if (expected.length !== signature.length) return null;

  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
    ? ownerId
    : null;
}

export function getOwnerId(request: {
  cookies?: { get(name: string): { value: string } | undefined };
}): string | null {
  return verifyOwnerCookie(request.cookies?.get(SESSION_COOKIE_NAME)?.value);
}

export function setOwnerCookie(response: NextResponse, ownerId: string): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: signOwnerCookie(ownerId),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
}

export function clearOwnerCookie(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
