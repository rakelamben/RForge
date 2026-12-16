import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/db";
import * as schema from "@/db/schema";

const DEV_FALLBACK_SECRET =
  "rforge-dev-only-secret-change-in-env-local-32chars";

function resolveAuthSecret(): string {
  const envSecret = process.env.BETTER_AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }

  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !isBuildPhase) {
    throw new Error(
      "BETTER_AUTH_SECRET wajib diset (minimal 32 karakter) pada environment produksi."
    );
  }

  return envSecret || DEV_FALLBACK_SECRET;
}

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  secret: resolveAuthSecret(),
  baseURL:
    process.env.BETTER_AUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000",
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
