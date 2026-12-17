import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { getInitialPublicRouters } from "@/lib/router/registry";
import {
  DrizzleSessionStore,
  toSessionListItem,
} from "@/lib/agent/session-store";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const dynamic = "force-dynamic";

function formatModelLabel(rawModel: string | undefined): string {
  const model = rawModel?.trim();
  if (!model) return "Gemini 3.8 Flash";
  return model
    .split("-")
    .map((part) =>
      /^[a-z]/.test(part) ? part[0].toUpperCase() + part.slice(1) : part
    )
    .join(" ");
}

export default async function WorkspacePage() {
  if (!isDatabaseConfigured()) {
    redirect("/");
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect("/");
  }

  // Return fast initial profile list (0ms SSR wait) + user's persisted sessions from Neon
  const initialRouters = getInitialPublicRouters();
  const store = new DrizzleSessionStore();
  const now = new Date();
  let initialSessions: ReturnType<typeof toSessionListItem>[] = [];
  let initialSessionsError: string | null = null;
  try {
    const rows = await store.listSessionsForUser(session.user.id);
    initialSessions = rows.map((row) => toSessionListItem(row, now));
  } catch {
    initialSessionsError = "Tidak dapat memuat daftar sesi saat ini.";
  }

  return (
    <WorkspaceShell
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      }}
      initialRouters={initialRouters}
      initialSessions={initialSessions}
      initialSessionsError={initialSessionsError}
      initialProbeOnMount
      enableLiveSessionSync
      modelDisplayLabel={formatModelLabel(process.env.GEMINI_MODEL_PRIMARY)}
    />
  );
}
