import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { getInitialPublicRouters } from "@/lib/router/registry";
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

  // Return fast initial profile list (0ms SSR wait) so Workspace paints instantly;
  // client immediately probes /api/routers in parallel with "Checking..." badge.
  const initialRouters = getInitialPublicRouters();

  return (
    <WorkspaceShell
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      }}
      initialRouters={initialRouters}
      initialProbeOnMount
      modelDisplayLabel={formatModelLabel(process.env.GEMINI_MODEL_PRIMARY)}
    />
  );
}
