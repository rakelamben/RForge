import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { routerLocks, type RouterTargetId } from "@/db/schema";

export const ROUTER_LOCK_TTL_MS = 3 * 60 * 1000; // 3 minutes

export interface RouterLockResult {
  acquired: boolean;
  lockedBySessionId?: string;
}

export interface RouterLockStore {
  acquire(
    routerTarget: RouterTargetId,
    sessionId: string,
    userId: string
  ): Promise<RouterLockResult>;
  release(routerTarget: RouterTargetId, sessionId: string): Promise<void>;
}

/**
 * 1-query atomic PostgreSQL lock (anti race condition & anti clock skew)
 * per docs/03-contracts-and-schemas.md §1.4.
 */
export class DrizzleRouterLockStore implements RouterLockStore {
  async acquire(
    routerTarget: RouterTargetId,
    sessionId: string,
    userId: string
  ): Promise<RouterLockResult> {
    const rows = await db.execute(sql`
      INSERT INTO router_locks (router_target, session_id, locked_by_user_id, locked_at, expires_at)
      VALUES (${routerTarget}, ${sessionId}::uuid, ${userId}, NOW(), NOW() + INTERVAL '3 minutes')
      ON CONFLICT (router_target) DO UPDATE
        SET session_id = EXCLUDED.session_id,
            locked_by_user_id = EXCLUDED.locked_by_user_id,
            locked_at = NOW(),
            expires_at = NOW() + INTERVAL '3 minutes'
        WHERE router_locks.expires_at < NOW()
      RETURNING router_target, session_id
    `);

    if (rows.rows && rows.rows.length > 0) {
      return { acquired: true };
    }

    const [current] = await db
      .select({ sessionId: routerLocks.sessionId })
      .from(routerLocks)
      .where(eq(routerLocks.routerTarget, routerTarget))
      .limit(1);

    return {
      acquired: false,
      lockedBySessionId: current?.sessionId,
    };
  }

  async release(routerTarget: RouterTargetId, sessionId: string): Promise<void> {
    await db
      .delete(routerLocks)
      .where(
        and(
          eq(routerLocks.routerTarget, routerTarget),
          eq(routerLocks.sessionId, sessionId)
        )
      );
  }
}

/**
 * Deterministic 0-DB in-memory lock store for Vitest integration suites.
 */
export class InMemoryRouterLockStore implements RouterLockStore {
  public readonly locks = new Map<
    RouterTargetId,
    { sessionId: string; userId: string; expiresAt: Date }
  >();

  async acquire(
    routerTarget: RouterTargetId,
    sessionId: string,
    userId: string
  ): Promise<RouterLockResult> {
    const now = new Date();
    const existing = this.locks.get(routerTarget);
    if (existing && existing.expiresAt.getTime() > now.getTime()) {
      return {
        acquired: false,
        lockedBySessionId: existing.sessionId,
      };
    }

    this.locks.set(routerTarget, {
      sessionId,
      userId,
      expiresAt: new Date(now.getTime() + ROUTER_LOCK_TTL_MS),
    });
    return { acquired: true };
  }

  async release(routerTarget: RouterTargetId, sessionId: string): Promise<void> {
    const existing = this.locks.get(routerTarget);
    if (existing && existing.sessionId === sessionId) {
      this.locks.delete(routerTarget);
    }
  }
}
