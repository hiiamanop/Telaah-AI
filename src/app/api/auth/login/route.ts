import { NextRequest, NextResponse } from "next/server";
import {
  appBaseUrl,
  buildGoogleAuthUrl,
  googleAuthConfigured,
  googleRedirectUri,
  pkceChallenge,
  randomToken,
} from "@/lib/auth/google";
import { getAuthSession, safeReturnTo } from "@/lib/auth/session";

const OAUTH_COOKIE_PATH = "/api/auth";
const OAUTH_COOKIE_MAX_AGE = 10 * 60;

function oauthCookie(response: NextResponse, name: string, value: string): void {
  response.cookies.set({
    name,
    value,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: OAUTH_COOKIE_PATH,
    maxAge: OAUTH_COOKIE_MAX_AGE,
  });
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (getAuthSession(req)) {
    return NextResponse.redirect(`${appBaseUrl(req)}/`);
  }

  if (!googleAuthConfigured()) {
    return NextResponse.redirect(`${appBaseUrl(req)}/login?error=config`);
  }

  const state = randomToken(32);
  const nonce = randomToken(24);
  const verifier = randomToken(48);
  const next = safeReturnTo(req.nextUrl.searchParams.get("next"));
  const redirectUri = googleRedirectUri(req);

  const response = NextResponse.redirect(
    buildGoogleAuthUrl({
      redirectUri,
      state,
      nonce,
      codeChallenge: pkceChallenge(verifier),
    })
  );
  oauthCookie(response, "telaah_oauth_state", state);
  oauthCookie(response, "telaah_oauth_nonce", nonce);
  oauthCookie(response, "telaah_oauth_verifier", verifier);
  oauthCookie(response, "telaah_oauth_next", next);
  return response;
}
