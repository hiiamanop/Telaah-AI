import { NextRequest, NextResponse } from "next/server";
import {
  appBaseUrl,
  exchangeGoogleCode,
  googleAuthConfigured,
  googleRedirectUri,
  isEmailAllowed,
  verifyGoogleIdToken,
} from "@/lib/auth/google";
import {
  createSessionToken,
  safeReturnTo,
  setAuthCookie,
} from "@/lib/auth/session";
import { recordAuthEvent, requestContext } from "@/lib/auth/audit";

const OAUTH_COOKIE_PATH = "/api/auth";

function clearOauthCookie(response: NextResponse, name: string): void {
  response.cookies.set({
    name,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: OAUTH_COOKIE_PATH,
    maxAge: 0,
  });
}

function loginError(
  req: NextRequest,
  code: string,
  email = ""
): NextResponse {
  const context = requestContext(req.headers);
  void recordAuthEvent({
    email,
    result: "failure",
    reason: code,
    ...context,
  });
  return NextResponse.redirect(`${appBaseUrl(req)}/login?error=${code}`);
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const params = req.nextUrl.searchParams;
  if (params.get("error")) {
    return loginError(req, "access_denied");
  }

  const code = params.get("code");
  const state = params.get("state");
  const cookieState = req.cookies.get("telaah_oauth_state")?.value;
  const nonce = req.cookies.get("telaah_oauth_nonce")?.value;
  const verifier = req.cookies.get("telaah_oauth_verifier")?.value;
  const next = safeReturnTo(req.cookies.get("telaah_oauth_next")?.value);

  if (!googleAuthConfigured()) return loginError(req, "config");
  if (!code || !state || !cookieState || state !== cookieState) {
    return loginError(req, "state");
  }
  if (!nonce || !verifier) return loginError(req, "state");

  try {
    const tokens = await exchangeGoogleCode({
      code,
      codeVerifier: verifier,
      redirectUri: googleRedirectUri(req),
    });
    if (!tokens.id_token) return loginError(req, "token");

    const profile = await verifyGoogleIdToken(tokens.id_token, nonce);
    if (!isEmailAllowed(profile.email)) {
      return loginError(req, "not_allowed", profile.email);
    }

    const token = createSessionToken({
      sub: profile.sub,
      email: profile.email,
      emailVerified: profile.email_verified === true,
      name: profile.name || profile.email,
      picture: profile.picture,
    });

    void recordAuthEvent({
      email: profile.email,
      result: "success",
      ...requestContext(req.headers),
    });

    const response = NextResponse.redirect(`${appBaseUrl(req)}${next}`);
    setAuthCookie(response, token);
    clearOauthCookie(response, "telaah_oauth_state");
    clearOauthCookie(response, "telaah_oauth_nonce");
    clearOauthCookie(response, "telaah_oauth_verifier");
    clearOauthCookie(response, "telaah_oauth_next");
    return response;
  } catch (error) {
    console.error("Google OAuth callback failed:", error);
    return loginError(req, "auth_failed");
  }
}
