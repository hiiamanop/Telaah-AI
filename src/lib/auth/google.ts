import {
  createHash,
  createPublicKey,
  randomBytes,
  verify as verifySignature,
  type JsonWebKey,
} from "node:crypto";
import type { NextRequest } from "next/server";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  expires_in?: number;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface GoogleJwtHeader {
  alg: string;
  kid: string;
  typ?: string;
}

interface GoogleJwtPayload {
  iss: string;
  aud: string | string[];
  sub: string;
  email: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  nonce?: string;
  iat: number;
  exp: number;
}

interface Jwk {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

let jwksCache: { keys: Map<string, Jwk>; expiresAt: number } | null = null;

function decodeSegment<T>(segment: string): T {
  return JSON.parse(
    Buffer.from(segment.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
      "utf8"
    )
  ) as T;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function googleClientId(): string {
  return process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
}

export function googleClientSecret(): string {
  return process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
}

export function allowedEmails(): string[] {
  return (process.env.AUTH_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function appBaseUrl(req?: NextRequest): string {
  return (
    process.env.APP_URL?.trim().replace(/\/+$/, "") ||
    req?.nextUrl.origin ||
    "http://localhost:3000"
  );
}

export function googleRedirectUri(req?: NextRequest): string {
  if (process.env.GOOGLE_REDIRECT_URI?.trim()) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  return `${appBaseUrl(req)}/api/auth/callback`;
}

function allowAnyGoogleEmail(): boolean {
  const value = (process.env.AUTH_ALLOW_ANY_GOOGLE_EMAIL ?? "")
    .trim()
    .toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

export function googleAuthConfigured(): boolean {
  return Boolean(
    googleClientId() &&
      googleClientSecret() &&
      (allowedEmails().length > 0 || allowAnyGoogleEmail()) &&
      (process.env.AUTH_SESSION_SECRET ||
        process.env.OWNER_SECRET ||
        process.env.SESSION_SECRET)
  );
}

export function isEmailAllowed(email: string): boolean {
  // The OAuth callback only reaches this function after Google confirms
  // email_verified === true. This flag therefore opens signup, not unverified
  // or unauthenticated access.
  if (allowAnyGoogleEmail()) return true;
  const normalized = email.trim().toLowerCase();
  return allowedEmails().some((entry) =>
    entry.startsWith("@")
      ? normalized.endsWith(entry)
      : normalized === entry
  );
}

export function buildGoogleAuthUrl(params: {
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", googleClientId());
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("nonce", params.nonce);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleCode(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: googleClientId(),
    client_secret: googleClientSecret(),
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
  });
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await response.json()) as GoogleTokenResponse;
  if (!response.ok || data.error || !data.id_token) {
    throw new Error(
      `Google token exchange failed: ${data.error_description || data.error || response.status}`
    );
  }
  return data;
}

async function loadGoogleKeys(force = false): Promise<Map<string, Jwk>> {
  if (!force && jwksCache && jwksCache.expiresAt > Date.now()) {
    return jwksCache.keys;
  }
  const response = await fetch(GOOGLE_JWKS_URL, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Gagal mengambil Google JWKS.");
  const data = (await response.json()) as { keys?: Jwk[] };
  const keys = new Map<string, Jwk>();
  for (const key of data.keys ?? []) {
    if (key.kid && key.kty === "RSA") keys.set(key.kid, key);
  }
  jwksCache = { keys, expiresAt: Date.now() + 60 * 60 * 1000 };
  return keys;
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce: string
): Promise<GoogleJwtPayload> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("ID token tidak valid.");
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeSegment<GoogleJwtHeader>(encodedHeader);
  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Algoritma ID token tidak didukung.");
  }

  let keys = await loadGoogleKeys();
  let jwk = keys.get(header.kid);
  if (!jwk) {
    keys = await loadGoogleKeys(true);
    jwk = keys.get(header.kid);
  }
  if (!jwk) throw new Error("Kunci publik Google tidak ditemukan.");

  const publicKey = createPublicKey({
    key: jwk as unknown as JsonWebKey,
    format: "jwk",
  });
  const valid = verifySignature(
    "RSA-SHA256",
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    publicKey,
    Buffer.from(encodedSignature, "base64url")
  );
  if (!valid) throw new Error("Tanda tangan ID token tidak valid.");

  const payload = decodeSegment<GoogleJwtPayload>(encodedPayload);
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== "https://accounts.google.com" && payload.iss !== "accounts.google.com") {
    throw new Error("Issuer ID token tidak valid.");
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(googleClientId())) {
    throw new Error("Audience ID token tidak valid.");
  }
  if (!Number.isFinite(payload.exp) || payload.exp <= now - 30) {
    throw new Error("ID token sudah kedaluwarsa.");
  }
  if (!Number.isFinite(payload.iat) || payload.iat > now + 60) {
    throw new Error("Waktu terbit ID token tidak valid.");
  }
  if (payload.nonce !== expectedNonce) {
    throw new Error("Nonce ID token tidak cocok.");
  }
  if (!payload.email || payload.email_verified !== true) {
    throw new Error("Email Google belum terverifikasi.");
  }
  if (!payload.sub) throw new Error("Subject Google tidak ada.");

  return payload;
}
