"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Tabs } from "radix-ui";
import {
  ArrowRight,
  CircleNotch,
  SignOut,
  UserCircle,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { signIn, signUp } from "@/lib/auth-client";
import { DEMO_ACCOUNTS, PRIMARY_DEMO_ACCOUNT } from "@/lib/demo-accounts";
import { useSignOutAction } from "@/lib/use-sign-out";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type AuthMode = "login" | "register";

const AUTH_TABS: Array<{ value: AuthMode; label: string }> = [
  { value: "login", label: "Masuk" },
  { value: "register", label: "Daftar" },
];

export interface AuthCardProps {
  currentUser?: {
    name: string;
    email: string;
  } | null;
  databaseConfigured?: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapAuthErrorMessage(
  rawMessage: string | undefined,
  mode: AuthMode
): string {
  const lower = (rawMessage ?? "").toLowerCase();
  if (
    lower.includes("invalid email or password") ||
    lower.includes("invalid credentials")
  ) {
    return "Email atau password tidak sesuai.";
  }
  if (lower.includes("already exists") || lower.includes("already used")) {
    return "Email ini sudah terdaftar. Gunakan tab Masuk.";
  }
  if (lower.includes("password") && lower.includes("short")) {
    return "Password minimal 8 karakter.";
  }
  return mode === "login"
    ? "Gagal masuk. Periksa kembali email dan password Anda."
    : "Gagal mendaftarkan akun baru. Periksa data yang dimasukkan.";
}

export function AuthCard({
  currentUser = null,
  databaseConfigured = true,
}: AuthCardProps) {
  const router = useRouter();
  const { isSigningOut, executeSignOut } = useSignOutAction();
  const [mode, setMode] = React.useState<AuthMode>("login");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isDemoLoading, setIsDemoLoading] = React.useState(false);

  const busy = isSubmitting || isDemoLoading || isSigningOut;
  const demoAccountSummary = DEMO_ACCOUNTS.map((a) => a.email).join("  /  ");

  function completeSignIn(message: string) {
    toast.success(message);
    router.push("/workspace");
    router.refresh();
  }

  function ensureDatabaseReady(): boolean {
    if (!databaseConfigured) {
      setErrorMessage(
        "Database Neon belum terhubung. Lengkapi konfigurasi server sebelum masuk."
      );
      return false;
    }
    return true;
  }

  function validateForm(): string | null {
    const trimmedEmail = email.trim();
    if (mode === "register" && name.trim().length < 2) {
      return "Nama teknisi minimal 2 karakter.";
    }
    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      return "Masukkan alamat email yang valid.";
    }
    if (password.length < 8) {
      return "Password minimal 8 karakter.";
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);

    const validationError = validateForm();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    if (!ensureDatabaseReady()) return;

    setIsSubmitting(true);
    try {
      if (mode === "login") {
        const res = await signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) {
          setErrorMessage(mapAuthErrorMessage(res.error.message, "login"));
          return;
        }
        completeSignIn("Berhasil masuk ke RForge.");
      } else {
        const res = await signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (res.error) {
          setErrorMessage(mapAuthErrorMessage(res.error.message, "register"));
          return;
        }
        completeSignIn("Akun dibuat. Mengarahkan ke workspace...");
      }
    } catch {
      setErrorMessage("Tidak dapat terhubung ke server autentikasi. Coba lagi.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    setErrorMessage(null);
    if (!ensureDatabaseReady()) return;

    setIsDemoLoading(true);
    try {
      const res = await signIn.email({
        email: PRIMARY_DEMO_ACCOUNT.email,
        password: PRIMARY_DEMO_ACCOUNT.password,
      });

      if (res.error) {
        const lower = (res.error.message ?? "").toLowerCase();
        if (lower.includes("invalid") || lower.includes("not found")) {
          setErrorMessage(
            "Akun demo belum tersedia di database. Pastikan seeding akun demo sudah dijalankan."
          );
        } else {
          setErrorMessage(
            "Gagal masuk ke akun demo saat ini. Silakan coba lagi."
          );
        }
        return;
      }

      completeSignIn(`Masuk sebagai ${PRIMARY_DEMO_ACCOUNT.name}`);
    } catch {
      setErrorMessage("Tidak dapat terhubung ke server autentikasi. Coba lagi.");
    } finally {
      setIsDemoLoading(false);
    }
  }

  if (currentUser) {
    return (
      <div className="card-forge-elevated w-full max-w-[420px] rounded-[16px] px-6 py-5">
        <div className="flex items-center gap-3 rounded-xl border border-hairline bg-subtle p-3.5">
          <UserCircle
            weight="duotone"
            className="h-9 w-9 shrink-0 text-ink"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">
              {currentUser.name}
            </p>
            <p className="truncate font-mono text-xs text-muted-ink">
              {currentUser.email}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <Button
            type="button"
            variant="forgePrimary"
            className="h-[44px] w-full text-[14.5px]"
            onClick={() => router.push("/workspace")}
          >
            <span>Buka Workspace</span>
            <ArrowRight weight="bold" className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="forgeSecondary"
            className="h-[40px] w-full text-[13.5px]"
            disabled={busy}
            onClick={executeSignOut}
          >
            <SignOut weight="bold" className="h-4 w-4" aria-hidden="true" />
            <span>{isSigningOut ? "Menutup sesi..." : "Ganti Akun"}</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="card-forge-elevated w-full max-w-[420px] rounded-[16px] px-6 py-5">
      <Tabs.Root
        value={mode}
        onValueChange={(value) => {
          setMode(value as AuthMode);
          setErrorMessage(null);
        }}
      >
        <Tabs.List
          aria-label="Mode autentikasi"
          className="grid h-[38px] grid-cols-2 gap-1 rounded-[9px] border border-nav-border bg-subtle p-[3px]"
        >
          {AUTH_TABS.map((tab) => (
            <Tabs.Trigger
              key={tab.value}
              value={tab.value}
              className={cn(
                "cursor-pointer text-[13px] outline-none transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-forge-primary/60 focus-visible:ring-offset-1",
                mode === tab.value
                  ? "btn-forge-tactical font-bold"
                  : "rounded-[7px] font-semibold text-muted-ink hover:text-ink"
              )}
            >
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <form onSubmit={handleSubmit} className="mt-[13px] space-y-[12px]" noValidate>
          {mode === "register" && (
            <div className="space-y-[5px]">
              <label
                htmlFor="auth-name"
                className="block text-[12.5px] font-semibold text-ink"
              >
                Nama Teknisi
              </label>
              <Input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="budi_netops"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={busy}
                required
              />
            </div>
          )}

          <div className="space-y-[5px]">
            <label
              htmlFor="auth-email"
              className="block text-[12.5px] font-semibold text-ink"
            >
              Email
            </label>
            <Input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="teknisi@contoh.id"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
              className="font-mono text-[12.5px]"
              required
            />
          </div>

          <div className="space-y-[5px]">
            <label
              htmlFor="auth-password"
              className="block text-[12.5px] font-semibold text-ink"
            >
              Password
            </label>
            <Input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
              className="font-mono text-[13.5px]"
              minLength={8}
              required
            />
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border-l-4 border-forge-primary-depth bg-status-risk-bg px-3 py-2 text-xs leading-relaxed text-status-risk"
            >
              {errorMessage}
            </p>
          )}

          <Button
            type="submit"
            variant="forgeSecondary"
            disabled={busy}
            className="h-[40px] w-full text-[13.5px]"
          >
            {isSubmitting ? (
              <>
                <CircleNotch
                  weight="bold"
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
                <span>Memproses...</span>
              </>
            ) : mode === "login" ? (
              "Masuk"
            ) : (
              "Daftar Akun"
            )}
          </Button>
        </form>
      </Tabs.Root>

      {/* Divider */}
      <div className="my-[13px] flex items-center gap-2.5">
        <div className="h-px flex-1 bg-nav-border" />
        <span className="text-xs font-medium text-muted-ink">atau</span>
        <div className="h-px flex-1 bg-nav-border" />
      </div>

      {/* Primary 3D CTA: 1-Click Demo Login */}
      <Button
        type="button"
        variant="forgePrimary"
        disabled={busy}
        onClick={handleDemoLogin}
        className="h-[44px] w-full text-[14.5px]"
      >
        {isDemoLoading ? (
          <>
            <CircleNotch
              weight="bold"
              className="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
            <span>Masuk ke akun demo...</span>
          </>
        ) : (
          "Masuk sebagai Teknisi Demo"
        )}
      </Button>

      <p className="mt-3 text-center font-mono text-xs text-muted-ink">
        Akun demo: {demoAccountSummary}
      </p>
    </div>
  );
}
