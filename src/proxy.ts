import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Fast gate for the signed-in areas: no session cookie → login. This only
 * checks the cookie exists (no database call); every page and action still
 * verifies the session and role on the server (lib/auth requireRole +
 * lib/permissions). Public pages never run this, so they stay cacheable.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  // Come back to the exact page afterwards, query included (e.g. which course to enrol in).
  const back = new URLSearchParams(request.nextUrl.searchParams);
  back.delete("_rsc");
  const next = request.nextUrl.pathname + (back.size ? `?${back}` : "");
  const url = request.nextUrl.clone();
  url.search = "";
  url.searchParams.set("next", next);
  // Enrolling is usually a new visitor's first step: offer sign-up (it links to log in).
  url.pathname = request.nextUrl.pathname === "/learn/enrol" ? "/signup" : "/login";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/learn/:path*", "/teach/:path*", "/admin/:path*", "/onboarding/:path*"],
};
