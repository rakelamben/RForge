import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  agentSessions,
  auditLogs,
  type AgentSessionStatus,
  type AuditPhase,
  type AuditStatus,
  type RouterTargetId,
} from "@/db/schema";
import type {
  AnswerOutput,
  ClarifyOutput,
  ClarifyQaEntry,
  PlanOutput,
  RouterFacts,
} from "./schemas";

export interface StoredClarifyState {
  pending?: ClarifyOutput;
  history: ClarifyQaEntry[];
}

export interface StoredSessionRecord {
  id: string;
  userId: string;
  title: string;
  routerTarget: RouterTargetId;
  status: AgentSessionStatus;
  brief: string;
  clarifyQa: StoredClarifyState | null;
  routerFacts: RouterFacts | null;
  agentAnswer: string | null;
  plan: PlanOutput | null;
  revisionCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewAuditLogInput {
  sessionId: string;
  phase: AuditPhase;
  toolName: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
  summary: string;
  payload?: unknown;
  status: AuditStatus;
}

export interface SessionStore {
  createSession(input: {
    userId: string;
    title: string;
    routerTarget: RouterTargetId;
    brief: string;
    status: AgentSessionStatus;
  }): Promise<StoredSessionRecord>;
  getSessionByIdForUser(
    sessionId: string,
    userId: string
  ): Promise<StoredSessionRecord | null>;
  updateSession(
    sessionId: string,
    patch: Partial<{
      title: string;
      status: AgentSessionStatus;
      clarifyQa: StoredClarifyState | null;
      routerFacts: RouterFacts | null;
      agentAnswer: string | null;
      plan: PlanOutput | null;
      revisionCount: number;
    }>
  ): Promise<StoredSessionRecord>;
  appendAuditLog(entry: NewAuditLogInput): Promise<void>;
  listSessionsForUser(userId: string): Promise<StoredSessionRecord[]>;
}

export function serializeAnswer(answer: AnswerOutput): string {
  return JSON.stringify(answer);
}

export function parseStoredAnswer(raw: string | null): AnswerOutput | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as AnswerOutput;
    if (parsed && parsed.type === "answer") return parsed;
  } catch {
    // Plain text fallback
  }
  return {
    type: "answer",
    summary: raw,
    findings: [],
    recommendations: [],
  };
}

function mapRow(row: typeof agentSessions.$inferSelect): StoredSessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    routerTarget: row.routerTarget,
    status: row.status,
    brief: row.brief,
    clarifyQa: (row.clarifyQa as StoredClarifyState | null) ?? null,
    routerFacts: (row.routerFacts as RouterFacts | null) ?? null,
    agentAnswer: row.agentAnswer,
    plan: (row.plan as PlanOutput | null) ?? null,
    revisionCount: row.revisionCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class DrizzleSessionStore implements SessionStore {
  async createSession(input: {
    userId: string;
    title: string;
    routerTarget: RouterTargetId;
    brief: string;
    status: AgentSessionStatus;
  }): Promise<StoredSessionRecord> {
    const [row] = await db
      .insert(agentSessions)
      .values({
        userId: input.userId,
        title: input.title,
        routerTarget: input.routerTarget,
        brief: input.brief,
        status: input.status,
      })
      .returning();
    return mapRow(row);
  }

  async getSessionByIdForUser(
    sessionId: string,
    userId: string
  ): Promise<StoredSessionRecord | null> {
    const [row] = await db
      .select()
      .from(agentSessions)
      .where(
        and(eq(agentSessions.id, sessionId), eq(agentSessions.userId, userId))
      )
      .limit(1);
    return row ? mapRow(row) : null;
  }

  async updateSession(
    sessionId: string,
    patch: Partial<{
      title: string;
      status: AgentSessionStatus;
      clarifyQa: StoredClarifyState | null;
      routerFacts: RouterFacts | null;
      agentAnswer: string | null;
      plan: PlanOutput | null;
      revisionCount: number;
    }>
  ): Promise<StoredSessionRecord> {
    const [row] = await db
      .update(agentSessions)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(eq(agentSessions.id, sessionId))
      .returning();
    return mapRow(row);
  }

  async appendAuditLog(entry: NewAuditLogInput): Promise<void> {
    await db.insert(auditLogs).values({
      sessionId: entry.sessionId,
      phase: entry.phase,
      toolName: entry.toolName,
      modelUsed: entry.modelUsed ?? null,
      fallbackTriggered: entry.fallbackTriggered ?? false,
      summary: entry.summary,
      payload: entry.payload ?? null,
      status: entry.status,
    });
  }

  async listSessionsForUser(userId: string): Promise<StoredSessionRecord[]> {
    const rows = await db
      .select()
      .from(agentSessions)
      .where(eq(agentSessions.userId, userId))
      .orderBy(desc(agentSessions.updatedAt));
    return rows.map(mapRow);
  }
}

/**
 * In-memory SessionStore for fast 0-DB Vitest integration suites.
 */
export class InMemorySessionStore implements SessionStore {
  public readonly sessions = new Map<string, StoredSessionRecord>();
  public readonly auditLogEntries: NewAuditLogInput[] = [];

  async createSession(input: {
    userId: string;
    title: string;
    routerTarget: RouterTargetId;
    brief: string;
    status: AgentSessionStatus;
  }): Promise<StoredSessionRecord> {
    const now = new Date();
    const record: StoredSessionRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      title: input.title,
      routerTarget: input.routerTarget,
      status: input.status,
      brief: input.brief,
      clarifyQa: null,
      routerFacts: null,
      agentAnswer: null,
      plan: null,
      revisionCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(record.id, record);
    return record;
  }

  async getSessionByIdForUser(
    sessionId: string,
    userId: string
  ): Promise<StoredSessionRecord | null> {
    const record = this.sessions.get(sessionId);
    if (!record || record.userId !== userId) return null;
    return record;
  }

  async updateSession(
    sessionId: string,
    patch: Partial<{
      title: string;
      status: AgentSessionStatus;
      clarifyQa: StoredClarifyState | null;
      routerFacts: RouterFacts | null;
      agentAnswer: string | null;
      plan: PlanOutput | null;
      revisionCount: number;
    }>
  ): Promise<StoredSessionRecord> {
    const existing = this.sessions.get(sessionId);
    if (!existing) {
      throw new Error(`Session ${sessionId} tidak ditemukan.`);
    }
    const updated: StoredSessionRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date(),
    };
    this.sessions.set(sessionId, updated);
    return updated;
  }

  async appendAuditLog(entry: NewAuditLogInput): Promise<void> {
    this.auditLogEntries.push(entry);
  }

  async listSessionsForUser(userId: string): Promise<StoredSessionRecord[]> {
    return Array.from(this.sessions.values())
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }
}
