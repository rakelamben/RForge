export function resolveAuthRedirect(
  pathname: string,
  hasSessionCookie: boolean
): string | null {
  const isProtected =
    pathname === "/workspace" || pathname.startsWith("/workspace/");

  if (isProtected && !hasSessionCookie) {
    return "/";
  }

  return null;
}
