import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { resolveAuthRedirect } from "@/lib/auth-guard";

export function proxy(request: NextRequest) {
  const sessionCookie = getSessionCookie(request);
  const redirectTarget = resolveAuthRedirect(
    request.nextUrl.pathname,
    Boolean(sessionCookie)
  );

  if (redirectTarget) {
    return NextResponse.redirect(new URL(redirectTarget, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/workspace/:path*"],
};
