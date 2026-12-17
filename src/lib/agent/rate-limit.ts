import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentSessions } from "@/db/schema";

export const RATE_LIMIT_MAX_SESSIONS = 10;
export const RATE_LIMIT_MAX_TOTAL_ATTEMPTS = 30;
export const RATE_LIMIT_WINDOW_MINUTES = 15;
export const RATE_LIMIT_WINDOW_SECONDS = RATE_LIMIT_WINDOW_MINUTES * 60;

export interface RateLimitResult {
  allowed: boolean;
  used: number;
  totalAttempts: number;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export type SessionCountSnapshot =
  | number
  | {
      /** Non-FAILED sessions counted against the 10 sessions / 15m quota. */
      active: number;
      /** All session creation attempts (including FAILED) against the 30 / 15m abuse cap. */
      total: number;
    };

export type SessionCountReader = (
  userId: string
) => Promise<SessionCountSnapshot>;

async function countRecentSessionsInNeon(
  userId: string
): Promise<{ active: number; total: number }> {
  // Single query using PostgreSQL NOW() to prevent Node.js vs DB clock skew.
  // Excludes FAILED sessions (e.g. transient upstream Gemini 503/504 errors) from the 10-session cap
  // while keeping a 30-attempt ceiling against scripted spam.
  const [row] = await db
    .select({
      active: sql<number>`count(*) filter (where ${agentSessions.status} <> 'FAILED')`,
      total: count(),
    })
    .from(agentSessions)
    .where(
      and(
        eq(agentSessions.userId, userId),
        sql`${agentSessions.createdAt} >= NOW() - INTERVAL '15 minutes'`
      )
    );
  return {
    active: Number(row?.active ?? 0),
    total: Number(row?.total ?? 0),
  };
}

/**
 * Stateless Neon PostgreSQL rate limiter:
 * - 10 non-FAILED sessions / 15 minutes per user
 * - 30 total attempts / 15 minutes hard abuse cap (so LLM 503 retries don't unfairly burn user quota)
 */
export async function checkSessionRateLimit(
  userId: string,
  countReader: SessionCountReader = countRecentSessionsInNeon
): Promise<RateLimitResult> {
  const snapshot = await countReader(userId);
  const used = typeof snapshot === "number" ? snapshot : snapshot.active;
  const totalAttempts =
    typeof snapshot === "number" ? snapshot : snapshot.total;

  const allowed =
    used < RATE_LIMIT_MAX_SESSIONS &&
    totalAttempts < RATE_LIMIT_MAX_TOTAL_ATTEMPTS;

  return {
    allowed,
    used,
    totalAttempts,
    limit: RATE_LIMIT_MAX_SESSIONS,
    remaining: Math.max(0, RATE_LIMIT_MAX_SESSIONS - used),
    retryAfterSeconds: allowed ? 0 : RATE_LIMIT_WINDOW_SECONDS,
  };
}
