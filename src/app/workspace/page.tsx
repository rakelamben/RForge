import Image from "next/image";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { ThemeToggleButton } from "@/components/theme-toggle-button";
import { SignOutButton } from "@/components/workspace/sign-out-button";

export const dynamic = "force-dynamic";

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

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="flex h-12 items-center justify-between border-b border-nav-border bg-surface px-4">
        <div className="flex items-center gap-2.5">
          <Image
            src="/rforge-logo.png"
            alt="Logo RForge"
            width={24}
            height={24}
            className="rounded-md"
          />
          <span className="text-sm font-bold tracking-tight">RForge</span>
          <span className="text-hairline">/</span>
          <span className="text-xs font-medium text-muted-ink">Workspace</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-xs text-muted-ink">
            RouterOS v7.1+
          </span>
          <ThemeToggleButton />
          <div className="flex items-center gap-2 border-l border-nav-border pl-3">
            <span className="text-xs font-semibold text-ink">
              {session.user.name}
            </span>
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 text-center">
        <Image
          src="/rforge-logo.png"
          alt="Logo RForge"
          width={44}
          height={44}
          className="rounded-xl"
        />
        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          Konfigurasi MikroTik apa hari ini?
        </h1>
        <p className="mt-2 text-sm text-muted-ink">
          Sesi aktif sebagai{" "}
          <span className="font-mono text-ink">{session.user.email}</span>.
          Siap memilih profil router dan mulai percakapan konfigurasi.
        </p>
      </main>
    </div>
  );
}
