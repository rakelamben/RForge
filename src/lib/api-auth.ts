import { NextResponse } from "next/server";
import { auth, type AuthSession } from "@/lib/auth";

export async function requireApiSession(
  request: Request
): Promise<
  | { session: AuthSession; response: null }
  | { session: null; response: NextResponse }
> {
  const session = await auth.api.getSession({
    headers: request.headers,
  });

  if (!session?.user) {
    return {
      session: null,
      response: NextResponse.json(
        { error: "Autentikasi diperlukan." },
        { status: 401 }
      ),
    };
  }

  return { session, response: null };
}
