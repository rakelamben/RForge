import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

const FALLBACK_BUILD_URL =
  "postgresql://placeholder:placeholder@localhost.invalid/placeholder";

export function isDatabaseConfigured(): boolean {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return false;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost.invalid" || host.startsWith("ep-xxx")) {
      return false;
    }
    if (parsed.password === "PASSWORD") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

let cachedDb: NeonHttpDatabase<typeof schema> | null = null;
let cachedUrl: string | null = null;

export function getDb(): NeonHttpDatabase<typeof schema> {
  const activeUrl = isDatabaseConfigured()
    ? process.env.DATABASE_URL!.trim()
    : FALLBACK_BUILD_URL;

  if (!cachedDb || cachedUrl !== activeUrl) {
    cachedDb = drizzle(neon(activeUrl), { schema });
    cachedUrl = activeUrl;
  }

  return cachedDb;
}

export const db = new Proxy({} as NeonHttpDatabase<typeof schema>, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
