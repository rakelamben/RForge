import crypto from "node:crypto";
import { and, asc, desc, eq, isNull, lt, lte, ne, notInArray, or } from "drizzle-orm";
import { db } from "@/db";
import {
  agentSessions,
  auditLogs,
  changeProposals,
  sessionMessages,
  type ActiveRunKind,
  type AgentSessionStatus,
  type AuditPhase,
  type AuditStatus,
  type ChangeProposalStatus,
  type RouterTargetId,
  type SessionMessageKind,
  type SessionMessageRole,
} from "@/db/schema";
import {
  ACTIVE_PROPOSAL_STATUSES,
} from "./facts-fingerprint";
import {
  deriveSidebarGroup,
  IN_FLIGHT_MUTATION_STATUSES,
  isSessionDeletionBlocked,
  type AnswerOutput,
  type AppliedResourceRecord,
  type ClarifyOutput,
  type ClarifyQaEntry,
  type PlanOutput,
  type RouterFacts,
  type SessionListItem,
  type SessionRunSnapshot,
  type ValidationResult,
  type VerificationReport,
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
  validation: ValidationResult | null;
  appliedResources: AppliedResourceRecord[];
  verification: VerificationReport | null;
  revisionCount: number;
  activeProposalId: string | null;
  activeRunId: string | null;
  activeRunKind: ActiveRunKind | null;
  activeRunExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredProposalRecord {
  id: string;
  sessionId: string;
  routerTarget: RouterTargetId;
  status: ChangeProposalStatus;
  version: number;
  goal: string;
  clarifyQa: StoredClarifyState | null;
  clarifyRounds: number;
  routerFacts: RouterFacts | null;
  factsFingerprint: string | null;
  expiresAt: Date | null;
  plan: PlanOutput | null;
  validation: ValidationResult | null;
  appliedResources: AppliedResourceRecord[];
  verification: VerificationReport | null;
  revisionCount: number;
  applyIdempotencyKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredMessageRecord {
  id: string;
  sessionId: string;
  proposalId: string | null;
  role: SessionMessageRole;
  kind: SessionMessageKind;
  payload: Record<string, unknown>;
  clientMessageId: string | null;
  createdAt: Date;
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

export interface RunLeaseResult {
  acquired: boolean;
  runId?: string;
  conflictingKind?: ActiveRunKind | null;
}

export type SessionUpdatePatch = Partial<{
  title: string;
  status: AgentSessionStatus;
  clarifyQa: StoredClarifyState | null;
  routerFacts: RouterFacts | null;
  agentAnswer: string | null;
  plan: PlanOutput | null;
  validation: ValidationResult | null;
  appliedResources: AppliedResourceRecord[];
  verification: VerificationReport | null;
  revisionCount: number;
  activeProposalId: string | null;
}>;

export type ProposalUpdatePatch = Partial<{
  status: ChangeProposalStatus;
  version: number;
  goal: string;
  clarifyQa: StoredClarifyState | null;
  clarifyRounds: number;
  routerFacts: RouterFacts | null;
  factsFingerprint: string | null;
  expiresAt: Date | null;
  plan: PlanOutput | null;
  validation: ValidationResult | null;
  appliedResources: AppliedResourceRecord[];
  verification: VerificationReport | null;
  revisionCount: number;
  applyIdempotencyKey: string | null;
}>;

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
    patch: SessionUpdatePatch
  ): Promise<StoredSessionRecord>;
  acquireRunLease(
    sessionId: string,
    kind: ActiveRunKind,
    ttlMs: number
  ): Promise<RunLeaseResult>;
  releaseRunLease(sessionId: string, runId: string): Promise<void>;

  createProposal(input: {
    sessionId: string;
    routerTarget: RouterTargetId;
    status: ChangeProposalStatus;
    goal: string;
    clarifyQa?: StoredClarifyState | null;
    clarifyRounds?: number;
    routerFacts?: RouterFacts | null;
    factsFingerprint?: string | null;
    expiresAt?: Date | null;
    plan?: PlanOutput | null;
    validation?: ValidationResult | null;
  }): Promise<StoredProposalRecord>;
  getProposalById(proposalId: string): Promise<StoredProposalRecord | null>;
  findProposalByIdempotencyKey(
    sessionId: string,
    idempotencyKey: string
  ): Promise<StoredProposalRecord | null>;
  getActiveProposalForSession(
    sessionId: string
  ): Promise<StoredProposalRecord | null>;
  listProposalsForSession(sessionId: string): Promise<StoredProposalRecord[]>;
  updateProposal(
    proposalId: string,
    patch: ProposalUpdatePatch
  ): Promise<StoredProposalRecord>;
  compareAndSwapProposalForApply(params: {
    proposalId: string;
    expectedVersion?: number;
    idempotencyKey?: string | null;
  }): Promise<
    | { ok: true; proposal: StoredProposalRecord }
    | { ok: false; reason: "status_changed" | "version_mismatch" | "duplicate_key" }
  >;

  appendMessage(input: {
    sessionId: string;
    proposalId?: string | null;
    role: SessionMessageRole;
    kind: SessionMessageKind;
    payload: Record<string, unknown>;
    clientMessageId?: string | null;
  }): Promise<StoredMessageRecord>;
  listMessages(sessionId: string): Promise<StoredMessageRecord[]>;

  appendAuditLog(entry: NewAuditLogInput): Promise<void>;
  listSessionsForUser(userId: string): Promise<StoredSessionRecord[]>;
  renameSessionForUser(
    sessionId: string,
    userId: string,
    title: string
  ): Promise<StoredSessionRecord | null>;
  deleteSessionForUser(
    sessionId: string,
    userId: string
  ): Promise<{ ok: true } | { ok: false; reason: "not_found" | "in_flight" }>;
}

export function toSessionListItem(
  record: StoredSessionRecord,
  now: Date = new Date()
): SessionListItem {
  const snapshot: SessionRunSnapshot = {
    status: record.status,
    activeRunKind: record.activeRunKind,
    activeRunExpiresAt: record.activeRunExpiresAt,
    now,
  };
  const hasActiveConfig =
    record.status === "DONE" ||
    record.status === "DONE_WITH_WARNING" ||
    (record.appliedResources.length > 0 && record.status !== "ROLLED_BACK");

  return {
    id: record.id,
    title: record.title,
    routerTarget: record.routerTarget,
    status: record.status,
    group: deriveSidebarGroup(snapshot),
    canDelete: !isSessionDeletionBlocked(snapshot),
    hasActiveConfig,
    updatedAt: record.updatedAt.toISOString(),
  };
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

function mapSessionRow(
  row: typeof agentSessions.$inferSelect
): StoredSessionRecord {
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
    validation: (row.validation as ValidationResult | null) ?? null,
    appliedResources: Array.isArray(row.appliedResources)
      ? (row.appliedResources as AppliedResourceRecord[])
      : [],
    verification: (row.verification as VerificationReport | null) ?? null,
    revisionCount: row.revisionCount,
    activeProposalId: row.activeProposalId ?? null,
    activeRunId: row.activeRunId ?? null,
    activeRunKind: row.activeRunKind ?? null,
    activeRunExpiresAt: row.activeRunExpiresAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapProposalRow(
  row: typeof changeProposals.$inferSelect
): StoredProposalRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    routerTarget: row.routerTarget,
    status: row.status,
    version: row.version,
    goal: row.goal,
    clarifyQa: (row.clarifyQa as StoredClarifyState | null) ?? null,
    clarifyRounds: row.clarifyRounds,
    routerFacts: (row.routerFacts as RouterFacts | null) ?? null,
    factsFingerprint: row.factsFingerprint ?? null,
    expiresAt: row.expiresAt ?? null,
    plan: (row.plan as PlanOutput | null) ?? null,
    validation: (row.validation as ValidationResult | null) ?? null,
    appliedResources: Array.isArray(row.appliedResources)
      ? (row.appliedResources as AppliedResourceRecord[])
      : [],
    verification: (row.verification as VerificationReport | null) ?? null,
    revisionCount: row.revisionCount,
    applyIdempotencyKey: row.applyIdempotencyKey ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapMessageRow(
  row: typeof sessionMessages.$inferSelect
): StoredMessageRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    proposalId: row.proposalId ?? null,
    role: row.role,
    kind: row.kind,
    payload: (row.payload as Record<string, unknown>) ?? {},
    clientMessageId: row.clientMessageId ?? null,
    createdAt: row.createdAt,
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
    return mapSessionRow(row);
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
    return row ? mapSessionRow(row) : null;
  }

  async updateSession(
    sessionId: string,
    patch: SessionUpdatePatch
  ): Promise<StoredSessionRecord> {
    const [row] = await db
      .update(agentSessions)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(eq(agentSessions.id, sessionId))
      .returning();
    return mapSessionRow(row);
  }

  async acquireRunLease(
    sessionId: string,
    kind: ActiveRunKind,
    ttlMs: number
  ): Promise<RunLeaseResult> {
    const runId = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs);

    const updated = await db
      .update(agentSessions)
      .set({
        activeRunId: runId,
        activeRunKind: kind,
        activeRunExpiresAt: expiresAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(agentSessions.id, sessionId),
          or(
            isNull(agentSessions.activeRunKind),
            isNull(agentSessions.activeRunExpiresAt),
            lt(agentSessions.activeRunExpiresAt, now)
          )
        )
      )
      .returning({ id: agentSessions.id });

    if (updated.length > 0) {
      return { acquired: true, runId };
    }

    const [current] = await db
      .select({ activeRunKind: agentSessions.activeRunKind })
      .from(agentSessions)
      .where(eq(agentSessions.id, sessionId))
      .limit(1);

    return {
      acquired: false,
      conflictingKind: current?.activeRunKind ?? null,
    };
  }

  async releaseRunLease(sessionId: string, runId: string): Promise<void> {
    await db
      .update(agentSessions)
      .set({
        activeRunId: null,
        activeRunKind: null,
        activeRunExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(agentSessions.id, sessionId),
          eq(agentSessions.activeRunId, runId)
        )
      );
  }

  async createProposal(input: {
    sessionId: string;
    routerTarget: RouterTargetId;
    status: ChangeProposalStatus;
    goal: string;
    clarifyQa?: StoredClarifyState | null;
    clarifyRounds?: number;
    routerFacts?: RouterFacts | null;
    factsFingerprint?: string | null;
    expiresAt?: Date | null;
    plan?: PlanOutput | null;
    validation?: ValidationResult | null;
  }): Promise<StoredProposalRecord> {
    const [row] = await db
      .insert(changeProposals)
      .values({
        sessionId: input.sessionId,
        routerTarget: input.routerTarget,
        status: input.status,
        goal: input.goal,
        clarifyQa: input.clarifyQa ?? null,
        clarifyRounds: input.clarifyRounds ?? 0,
        routerFacts: input.routerFacts ?? null,
        factsFingerprint: input.factsFingerprint ?? null,
        expiresAt: input.expiresAt ?? null,
        plan: input.plan ?? null,
        validation: input.validation ?? null,
      })
      .returning();

    if (ACTIVE_PROPOSAL_STATUSES.has(row.status)) {
      await db
        .update(agentSessions)
        .set({ activeProposalId: row.id, updatedAt: new Date() })
        .where(eq(agentSessions.id, input.sessionId));
    }

    return mapProposalRow(row);
  }

  async getProposalById(
    proposalId: string
  ): Promise<StoredProposalRecord | null> {
    const [row] = await db
      .select()
      .from(changeProposals)
      .where(eq(changeProposals.id, proposalId))
      .limit(1);
    return row ? mapProposalRow(row) : null;
  }

  async findProposalByIdempotencyKey(
    sessionId: string,
    idempotencyKey: string
  ): Promise<StoredProposalRecord | null> {
    const [row] = await db
      .select()
      .from(changeProposals)
      .where(
        and(
          eq(changeProposals.sessionId, sessionId),
          eq(changeProposals.applyIdempotencyKey, idempotencyKey)
        )
      )
      .limit(1);
    return row ? mapProposalRow(row) : null;
  }

  async getActiveProposalForSession(
    sessionId: string
  ): Promise<StoredProposalRecord | null> {
    const [sessionRow] = await db
      .select({ activeProposalId: agentSessions.activeProposalId })
      .from(agentSessions)
      .where(eq(agentSessions.id, sessionId))
      .limit(1);

    if (sessionRow?.activeProposalId) {
      const proposal = await this.getProposalById(sessionRow.activeProposalId);
      if (proposal && ACTIVE_PROPOSAL_STATUSES.has(proposal.status)) {
        return proposal;
      }
    }

    const rows = await db
      .select()
      .from(changeProposals)
      .where(eq(changeProposals.sessionId, sessionId))
      .orderBy(desc(changeProposals.createdAt))
      .limit(5);

    const active = rows.find((r) => ACTIVE_PROPOSAL_STATUSES.has(r.status));
    return active ? mapProposalRow(active) : null;
  }

  async listProposalsForSession(
    sessionId: string
  ): Promise<StoredProposalRecord[]> {
    const rows = await db
      .select()
      .from(changeProposals)
      .where(eq(changeProposals.sessionId, sessionId))
      .orderBy(asc(changeProposals.createdAt));
    return rows.map(mapProposalRow);
  }

  async updateProposal(
    proposalId: string,
    patch: ProposalUpdatePatch
  ): Promise<StoredProposalRecord> {
    const [row] = await db
      .update(changeProposals)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(eq(changeProposals.id, proposalId))
      .returning();

    if (patch.status && !ACTIVE_PROPOSAL_STATUSES.has(patch.status)) {
      await db
        .update(agentSessions)
        .set({ activeProposalId: null, updatedAt: new Date() })
        .where(
          and(
            eq(agentSessions.id, row.sessionId),
            eq(agentSessions.activeProposalId, proposalId)
          )
        );
    }

    return mapProposalRow(row);
  }

  async compareAndSwapProposalForApply(params: {
    proposalId: string;
    expectedVersion?: number;
    idempotencyKey?: string | null;
  }): Promise<
    | { ok: true; proposal: StoredProposalRecord }
    | { ok: false; reason: "status_changed" | "version_mismatch" | "duplicate_key" }
  > {
    const conditions = [
      eq(changeProposals.id, params.proposalId),
      eq(changeProposals.status, "AWAIT_APPROVAL"),
    ];
    if (params.expectedVersion !== undefined) {
      conditions.push(eq(changeProposals.version, params.expectedVersion));
    }

    const rows = await db
      .update(changeProposals)
      .set({
        status: "APPLYING",
        applyIdempotencyKey: params.idempotencyKey ?? null,
        updatedAt: new Date(),
      })
      .where(and(...conditions))
      .returning();

    if (rows.length > 0) {
      return { ok: true, proposal: mapProposalRow(rows[0]) };
    }

    const current = await this.getProposalById(params.proposalId);
    if (
      current &&
      params.idempotencyKey &&
      current.applyIdempotencyKey === params.idempotencyKey
    ) {
      return { ok: false, reason: "duplicate_key" };
    }
    if (
      current &&
      params.expectedVersion !== undefined &&
      current.version !== params.expectedVersion
    ) {
      return { ok: false, reason: "version_mismatch" };
    }
    return { ok: false, reason: "status_changed" };
  }

  async appendMessage(input: {
    sessionId: string;
    proposalId?: string | null;
    role: SessionMessageRole;
    kind: SessionMessageKind;
    payload: Record<string, unknown>;
    clientMessageId?: string | null;
  }): Promise<StoredMessageRecord> {
    if (input.clientMessageId) {
      const [existing] = await db
        .select()
        .from(sessionMessages)
        .where(
          and(
            eq(sessionMessages.sessionId, input.sessionId),
            eq(sessionMessages.clientMessageId, input.clientMessageId)
          )
        )
        .limit(1);
      if (existing) {
        return mapMessageRow(existing);
      }
    }

    const [row] = await db
      .insert(sessionMessages)
      .values({
        sessionId: input.sessionId,
        proposalId: input.proposalId ?? null,
        role: input.role,
        kind: input.kind,
        payload: input.payload,
        clientMessageId: input.clientMessageId ?? null,
      })
      .returning();
    return mapMessageRow(row);
  }

  async listMessages(sessionId: string): Promise<StoredMessageRecord[]> {
    const rows = await db
      .select()
      .from(sessionMessages)
      .where(eq(sessionMessages.sessionId, sessionId))
      .orderBy(asc(sessionMessages.createdAt));
    return rows.map(mapMessageRow);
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
    return rows.map(mapSessionRow);
  }

  async renameSessionForUser(
    sessionId: string,
    userId: string,
    title: string
  ): Promise<StoredSessionRecord | null> {
    const [row] = await db
      .update(agentSessions)
      .set({
        title,
        updatedAt: new Date(),
      })
      .where(
        and(eq(agentSessions.id, sessionId), eq(agentSessions.userId, userId))
      )
      .returning();
    return row ? mapSessionRow(row) : null;
  }

  async deleteSessionForUser(
    sessionId: string,
    userId: string
  ): Promise<{ ok: true } | { ok: false; reason: "not_found" | "in_flight" }> {
    const now = new Date();

    // Single atomic conditional DELETE on happy path; guards against concurrent APPLY/VERIFY/ROLLBACK
    const deleted = await db
      .delete(agentSessions)
      .where(
        and(
          eq(agentSessions.id, sessionId),
          eq(agentSessions.userId, userId),
          notInArray(agentSessions.status, [...IN_FLIGHT_MUTATION_STATUSES]),
          or(
            isNull(agentSessions.activeRunKind),
            ne(agentSessions.activeRunKind, "MUTATION"),
            isNull(agentSessions.activeRunExpiresAt),
            lte(agentSessions.activeRunExpiresAt, now)
          )
        )
      )
      .returning({ id: agentSessions.id });

    if (deleted.length > 0) {
      return { ok: true };
    }

    const stillExists = await this.getSessionByIdForUser(sessionId, userId);
    return { ok: false, reason: stillExists ? "in_flight" : "not_found" };
  }
}

/**
 * In-memory SessionStore for fast 0-DB Vitest integration suites.
 */
export class InMemorySessionStore implements SessionStore {
  public readonly sessions = new Map<string, StoredSessionRecord>();
  public readonly proposals = new Map<string, StoredProposalRecord>();
  public readonly messages: StoredMessageRecord[] = [];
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
      validation: null,
      appliedResources: [],
      verification: null,
      revisionCount: 0,
      activeProposalId: null,
      activeRunId: null,
      activeRunKind: null,
      activeRunExpiresAt: null,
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
    patch: SessionUpdatePatch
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

  async acquireRunLease(
    sessionId: string,
    kind: ActiveRunKind,
    ttlMs: number
  ): Promise<RunLeaseResult> {
    const existing = this.sessions.get(sessionId);
    if (!existing) {
      throw new Error(`Session ${sessionId} tidak ditemukan.`);
    }
    const now = new Date();
    if (
      existing.activeRunKind &&
      existing.activeRunExpiresAt &&
      existing.activeRunExpiresAt.getTime() > now.getTime()
    ) {
      return {
        acquired: false,
        conflictingKind: existing.activeRunKind,
      };
    }

    const runId = crypto.randomUUID();
    this.sessions.set(sessionId, {
      ...existing,
      activeRunId: runId,
      activeRunKind: kind,
      activeRunExpiresAt: new Date(now.getTime() + ttlMs),
      updatedAt: now,
    });
    return { acquired: true, runId };
  }

  async releaseRunLease(sessionId: string, runId: string): Promise<void> {
    const existing = this.sessions.get(sessionId);
    if (!existing || existing.activeRunId !== runId) return;
    this.sessions.set(sessionId, {
      ...existing,
      activeRunId: null,
      activeRunKind: null,
      activeRunExpiresAt: null,
      updatedAt: new Date(),
    });
  }

  async createProposal(input: {
    sessionId: string;
    routerTarget: RouterTargetId;
    status: ChangeProposalStatus;
    goal: string;
    clarifyQa?: StoredClarifyState | null;
    clarifyRounds?: number;
    routerFacts?: RouterFacts | null;
    factsFingerprint?: string | null;
    expiresAt?: Date | null;
    plan?: PlanOutput | null;
    validation?: ValidationResult | null;
  }): Promise<StoredProposalRecord> {
    const now = new Date();
    const record: StoredProposalRecord = {
      id: crypto.randomUUID(),
      sessionId: input.sessionId,
      routerTarget: input.routerTarget,
      status: input.status,
      version: 1,
      goal: input.goal,
      clarifyQa: input.clarifyQa ?? null,
      clarifyRounds: input.clarifyRounds ?? 0,
      routerFacts: input.routerFacts ?? null,
      factsFingerprint: input.factsFingerprint ?? null,
      expiresAt: input.expiresAt ?? null,
      plan: input.plan ?? null,
      validation: input.validation ?? null,
      appliedResources: [],
      verification: null,
      revisionCount: 0,
      applyIdempotencyKey: null,
      createdAt: now,
      updatedAt: now,
    };
    this.proposals.set(record.id, record);

    const session = this.sessions.get(input.sessionId);
    if (session && ACTIVE_PROPOSAL_STATUSES.has(record.status)) {
      this.sessions.set(input.sessionId, {
        ...session,
        activeProposalId: record.id,
        updatedAt: now,
      });
    }

    return record;
  }

  async getProposalById(
    proposalId: string
  ): Promise<StoredProposalRecord | null> {
    return this.proposals.get(proposalId) ?? null;
  }

  async findProposalByIdempotencyKey(
    sessionId: string,
    idempotencyKey: string
  ): Promise<StoredProposalRecord | null> {
    for (const p of this.proposals.values()) {
      if (p.sessionId === sessionId && p.applyIdempotencyKey === idempotencyKey) {
        return p;
      }
    }
    return null;
  }

  async getActiveProposalForSession(
    sessionId: string
  ): Promise<StoredProposalRecord | null> {
    const session = this.sessions.get(sessionId);
    if (session?.activeProposalId) {
      const candidate = this.proposals.get(session.activeProposalId);
      if (candidate && ACTIVE_PROPOSAL_STATUSES.has(candidate.status)) {
        return candidate;
      }
    }
    const all = Array.from(this.proposals.values())
      .filter((p) => p.sessionId === sessionId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return all.find((p) => ACTIVE_PROPOSAL_STATUSES.has(p.status)) ?? null;
  }

  async listProposalsForSession(
    sessionId: string
  ): Promise<StoredProposalRecord[]> {
    return Array.from(this.proposals.values())
      .filter((p) => p.sessionId === sessionId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async updateProposal(
    proposalId: string,
    patch: ProposalUpdatePatch
  ): Promise<StoredProposalRecord> {
    const existing = this.proposals.get(proposalId);
    if (!existing) {
      throw new Error(`Proposal ${proposalId} tidak ditemukan.`);
    }
    const now = new Date();
    const updated: StoredProposalRecord = {
      ...existing,
      ...patch,
      updatedAt: now,
    };
    this.proposals.set(proposalId, updated);

    if (patch.status && !ACTIVE_PROPOSAL_STATUSES.has(patch.status)) {
      const session = this.sessions.get(existing.sessionId);
      if (session && session.activeProposalId === proposalId) {
        this.sessions.set(existing.sessionId, {
          ...session,
          activeProposalId: null,
          updatedAt: now,
        });
      }
    }

    return updated;
  }

  async compareAndSwapProposalForApply(params: {
    proposalId: string;
    expectedVersion?: number;
    idempotencyKey?: string | null;
  }): Promise<
    | { ok: true; proposal: StoredProposalRecord }
    | { ok: false; reason: "status_changed" | "version_mismatch" | "duplicate_key" }
  > {
    const current = this.proposals.get(params.proposalId);
    if (!current) return { ok: false, reason: "status_changed" };
    if (
      params.idempotencyKey &&
      current.applyIdempotencyKey === params.idempotencyKey
    ) {
      return { ok: false, reason: "duplicate_key" };
    }
    if (
      params.expectedVersion !== undefined &&
      current.version !== params.expectedVersion
    ) {
      return { ok: false, reason: "version_mismatch" };
    }
    if (current.status !== "AWAIT_APPROVAL") {
      return { ok: false, reason: "status_changed" };
    }
    const updated: StoredProposalRecord = {
      ...current,
      status: "APPLYING",
      applyIdempotencyKey: params.idempotencyKey ?? null,
      updatedAt: new Date(),
    };
    this.proposals.set(params.proposalId, updated);
    return { ok: true, proposal: updated };
  }

  async appendMessage(input: {
    sessionId: string;
    proposalId?: string | null;
    role: SessionMessageRole;
    kind: SessionMessageKind;
    payload: Record<string, unknown>;
    clientMessageId?: string | null;
  }): Promise<StoredMessageRecord> {
    if (input.clientMessageId) {
      const existing = this.messages.find(
        (m) =>
          m.sessionId === input.sessionId &&
          m.clientMessageId === input.clientMessageId
      );
      if (existing) return existing;
    }

    const record: StoredMessageRecord = {
      id: crypto.randomUUID(),
      sessionId: input.sessionId,
      proposalId: input.proposalId ?? null,
      role: input.role,
      kind: input.kind,
      payload: input.payload,
      clientMessageId: input.clientMessageId ?? null,
      createdAt: new Date(),
    };
    this.messages.push(record);
    return record;
  }

  async listMessages(sessionId: string): Promise<StoredMessageRecord[]> {
    return this.messages
      .filter((m) => m.sessionId === sessionId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async appendAuditLog(entry: NewAuditLogInput): Promise<void> {
    this.auditLogEntries.push(entry);
  }

  async listSessionsForUser(userId: string): Promise<StoredSessionRecord[]> {
    return Array.from(this.sessions.values())
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async renameSessionForUser(
    sessionId: string,
    userId: string,
    title: string
  ): Promise<StoredSessionRecord | null> {
    const existing = this.sessions.get(sessionId);
    if (!existing || existing.userId !== userId) return null;
    const updated: StoredSessionRecord = {
      ...existing,
      title,
      updatedAt: new Date(),
    };
    this.sessions.set(sessionId, updated);
    return updated;
  }

  async deleteSessionForUser(
    sessionId: string,
    userId: string
  ): Promise<{ ok: true } | { ok: false; reason: "not_found" | "in_flight" }> {
    const existing = this.sessions.get(sessionId);
    if (!existing || existing.userId !== userId) {
      return { ok: false, reason: "not_found" };
    }
    if (
      isSessionDeletionBlocked({
        status: existing.status,
        activeRunKind: existing.activeRunKind,
        activeRunExpiresAt: existing.activeRunExpiresAt,
      })
    ) {
      return { ok: false, reason: "in_flight" };
    }

    this.sessions.delete(sessionId);
    for (const [pid, proposal] of this.proposals.entries()) {
      if (proposal.sessionId === sessionId) {
        this.proposals.delete(pid);
      }
    }
    for (let i = this.messages.length - 1; i >= 0; i--) {
      if (this.messages[i].sessionId === sessionId) {
        this.messages.splice(i, 1);
      }
    }
    for (let i = this.auditLogEntries.length - 1; i >= 0; i--) {
      if (this.auditLogEntries[i].sessionId === sessionId) {
        this.auditLogEntries.splice(i, 1);
      }
    }
    return { ok: true };
  }
}
