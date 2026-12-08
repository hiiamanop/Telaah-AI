import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  createSessionToken,
  getAuthSession,
  ownerIdForGoogleSub,
  safeReturnTo,
  verifySessionToken,
} from "../session";
import {
  googleAuthConfigured,
  isEmailAllowed,
  pkceChallenge,
} from "../google";

const PROFILE = {
  sub: "google-sub-123",
  email: "owner@example.com",
  emailVerified: true,
  name: "Owner",
};

afterEach(() => {
  delete process.env.AUTH_SESSION_SECRET;
  delete process.env.AUTH_ALLOWED_EMAILS;
  delete process.env.AUTH_ALLOW_ANY_GOOGLE_EMAIL;
  delete process.env.AUTH_SESSION_VERSION;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.OWNER_SECRET;
  delete process.env.SESSION_SECRET;
});

describe("auth session", () => {
  it("signs and verifies a session token", () => {
    process.env.AUTH_SESSION_SECRET = "test-secret";
    const token = createSessionToken(PROFILE);
    const session = verifySessionToken(token);
    expect(session?.email).toBe("owner@example.com");
    expect(session?.ownerId).toBe(ownerIdForGoogleSub(PROFILE.sub));
    expect(session?.exp).toBeGreaterThan(session!.iat);
  });

  it("rejects a tampered token", () => {
    process.env.AUTH_SESSION_SECRET = "test-secret";
    const token = createSessionToken(PROFILE);
    const [payload, signature] = token.split(".");
    const tampered = `${payload.slice(0, -1)}x.${signature}`;
    expect(verifySessionToken(tampered)).toBeNull();
  });

  it("rejects a token signed with a different secret", () => {
    process.env.AUTH_SESSION_SECRET = "secret-a";
    const token = createSessionToken(PROFILE);
    process.env.AUTH_SESSION_SECRET = "secret-b";
    expect(verifySessionToken(token)).toBeNull();
  });

  it("rejects tokens from an older session version", () => {
    process.env.AUTH_SESSION_SECRET = "test-secret";
    process.env.AUTH_SESSION_VERSION = "1";
    const token = createSessionToken(PROFILE);
    expect(verifySessionToken(token)?.sessionVersion).toBe("1");

    process.env.AUTH_SESSION_VERSION = "2";
    expect(verifySessionToken(token)).toBeNull();

    process.env.AUTH_SESSION_VERSION = "1";
    expect(verifySessionToken(token)?.email).toBe("owner@example.com");
  });

  it("reads the session from the request cookie", () => {
    process.env.AUTH_SESSION_SECRET = "test-secret";
    const token = createSessionToken(PROFILE);
    const req = new NextRequest("http://localhost/", {
      headers: { cookie: `telaah_auth=${token}` },
    });
    expect(getAuthSession(req)?.email).toBe("owner@example.com");
  });

  it("only allows safe relative return paths", () => {
    expect(safeReturnTo("/?symbol=BBCA")).toBe("/?symbol=BBCA");
    expect(safeReturnTo("https://evil.example")).toBe("/");
    expect(safeReturnTo("//evil.example")).toBe("/");
    expect(safeReturnTo("/api/auth/login")).toBe("/");
  });
});

describe("google helpers", () => {
  it("computes the RFC PKCE challenge", () => {
    expect(
      pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")
    ).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("checks the email allowlist case-insensitively", () => {
    process.env.AUTH_ALLOWED_EMAILS = "Owner@Example.com, second@example.com";
    expect(isEmailAllowed("owner@example.com")).toBe(true);
    expect(isEmailAllowed("other@example.com")).toBe(false);
  });

  it("allows every email at an allowlisted domain", () => {
    process.env.AUTH_ALLOWED_EMAILS =
      "owner@example.com,@std.stei.itb.ac.id";
    expect(isEmailAllowed("student@std.stei.itb.ac.id")).toBe(true);
    expect(isEmailAllowed("STUDENT@STD.STEI.ITB.AC.ID")).toBe(true);
    expect(isEmailAllowed("student@stei.itb.ac.id")).toBe(false);
    expect(isEmailAllowed("student@evilstd.stei.itb.ac.id")).toBe(false);
  });

  it("treats a domain rule as configured auth", () => {
    process.env.AUTH_ALLOWED_EMAILS = "@std.stei.itb.ac.id";
    process.env.GOOGLE_CLIENT_ID = "client-id";
    process.env.GOOGLE_CLIENT_SECRET = "client-secret";
    process.env.AUTH_SESSION_SECRET = "session-secret";
    expect(googleAuthConfigured()).toBe(true);
  });

  it("can open signup to any verified Google email when explicitly enabled", () => {
    process.env.AUTH_ALLOW_ANY_GOOGLE_EMAIL = "1";
    process.env.AUTH_ALLOWED_EMAILS = "";
    process.env.GOOGLE_CLIENT_ID = "client-id";
    process.env.GOOGLE_CLIENT_SECRET = "client-secret";
    process.env.AUTH_SESSION_SECRET = "session-secret";
    expect(googleAuthConfigured()).toBe(true);
    expect(isEmailAllowed("anyone@gmail.com")).toBe(true);
  });

  it("keeps signup closed without the open-signup flag", () => {
    process.env.AUTH_ALLOW_ANY_GOOGLE_EMAIL = "0";
    process.env.AUTH_ALLOWED_EMAILS = "owner@example.com";
    expect(isEmailAllowed("anyone@gmail.com")).toBe(false);
  });
});
