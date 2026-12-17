import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentSessions } from "@/db/schema";

export const RATE_LIMIT_MAX_SESSIONS = 10;
export const RATE_LIMIT_WINDOW_MINUTES = 15;
export const RATE_LIMIT_WINDOW_SECONDS = RATE_LIMIT_WINDOW_MINUTES * 60;

export interface RateLimitResult {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export type SessionCountReader = (userId: string) => Promise<number>;

async function countRecentSessionsInNeon(userId: string): Promise<number> {
  // Uses PostgreSQL NOW() directly to prevent Node.js vs DB clock skew
  const [row] = await db
    .select({ total: count() })
    .from(agentSessions)
    .where(
      and(
        eq(agentSessions.userId, userId),
        sql`${agentSessions.createdAt} >= NOW() - INTERVAL '15 minutes'`
      )
    );
  return Number(row?.total ?? 0);
}

/**
 * Stateless Neon PostgreSQL rate limiter (10 new sessions / 15 minutes per user).
 */
export async function checkSessionRateLimit(
  userId: string,
  countReader: SessionCountReader = countRecentSessionsInNeon
): Promise<RateLimitResult> {
  const used = await countReader(userId);
  const allowed = used < RATE_LIMIT_MAX_SESSIONS;

  return {
    allowed,
    used,
    limit: RATE_LIMIT_MAX_SESSIONS,
    remaining: Math.max(0, RATE_LIMIT_MAX_SESSIONS - used),
    retryAfterSeconds: allowed ? 0 : RATE_LIMIT_WINDOW_SECONDS,
  };
}
