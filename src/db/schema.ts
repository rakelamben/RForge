import {
  pgTable,
  text,
  timestamp,
  boolean,
  uuid,
  jsonb,
  integer,
  index,
} from "drizzle-orm/pg-core";

// === 1. Better Auth Core Tables ===

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
);

// === 2. RForge Domain Tables ===

export const ROUTER_TARGET_IDS = [
  "chr-vps",
  "chr-local",
  "hap-fisik",
  "mock",
] as const;

export type RouterTargetId = (typeof ROUTER_TARGET_IDS)[number];

export const AGENT_SESSION_STATUSES = [
  "CREATED",
  "INSPECTING",
  "AWAIT_CLARIFY",
  "PLANNING",
  "VALIDATING",
  "AWAIT_APPROVAL",
  "APPLYING",
  "VERIFYING",
  "ROLLING_BACK",
  "DONE",
  "DONE_WITH_WARNING",
  "ROLLED_BACK",
  "REJECTED",
  "FAILED",
] as const;

export type AgentSessionStatus = (typeof AGENT_SESSION_STATUSES)[number];

export const AUDIT_PHASES = [
  "INSPECT",
  "PLAN",
  "VALIDATE",
  "REVISE",
  "APPROVE",
  "APPLY",
  "VERIFY",
  "ROLLBACK",
] as const;

export type AuditPhase = (typeof AUDIT_PHASES)[number];

export const AUDIT_STATUSES = ["ok", "warning", "error"] as const;

export type AuditStatus = (typeof AUDIT_STATUSES)[number];

export const agentSessions = pgTable(
  "agent_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Sesi Baru"),
    routerTarget: text("router_target").notNull().$type<RouterTargetId>(),
    status: text("status").notNull().$type<AgentSessionStatus>(),
    brief: text("brief").notNull(),
    clarifyQa: jsonb("clarify_qa"),
    routerFacts: jsonb("router_facts"),
    agentAnswer: text("agent_answer"),
    plan: jsonb("plan"),
    validation: jsonb("validation"),
    appliedResources: jsonb("applied_resources").notNull().default([]),
    verification: jsonb("verification"),
    revisionCount: integer("revision_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("agent_sessions_user_id_idx").on(table.userId)]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => agentSessions.id, { onDelete: "cascade" }),
    phase: text("phase").notNull().$type<AuditPhase>(),
    toolName: text("tool_name").notNull(),
    modelUsed: text("model_used"),
    fallbackTriggered: boolean("fallback_triggered").notNull().default(false),
    summary: text("summary").notNull(),
    payload: jsonb("payload"),
    status: text("status").notNull().$type<AuditStatus>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("audit_logs_session_id_idx").on(table.sessionId)]
);

export const routerLocks = pgTable("router_locks", {
  routerTarget: text("router_target").primaryKey().$type<RouterTargetId>(),
  sessionId: uuid("session_id").notNull(),
  lockedByUserId: text("locked_by_user_id").notNull(),
  lockedAt: timestamp("locked_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
