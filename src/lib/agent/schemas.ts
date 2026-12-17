import { z } from "zod";
import {
  ROUTER_TARGET_IDS,
  type ActiveRunKind,
  type AgentSessionStatus,
  type ChangeProposalStatus,
  type RouterTargetId,
  type SessionMessageKind,
  type SessionMessageRole,
} from "@/db/schema";
import type {
  AllowedWriteMenu,
  PingCheckResult,
  SanitizedIpDhcp,
  SanitizedSecurityQos,
  SanitizedTopology,
} from "@/lib/router/types";

// === 1. Structured Agent Output Contracts (Zod v4) ===

export const DEFAULT_MGMT_PORTS = [8291, 443, 80, 22, 8728, 8729] as const;

export const AnswerFindingSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  title: z.string().min(1),
  detail: z.string().min(1),
});

export const AnswerOutputSchema = z.object({
  type: z.literal("answer"),
  summary: z.string().min(1),
  findings: z.array(AnswerFindingSchema).default([]),
  recommendations: z.array(z.string()).default([]),
});

export const ClarifyQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  recommendedDefault: z.string().min(1),
});

export const ClarifyOutputSchema = z.object({
  type: z.literal("clarify"),
  contextSummary: z.string().min(1),
  questions: z.array(ClarifyQuestionSchema).min(1).max(3),
});

export const MAX_CANONICAL_REVISIONS = 10;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

// 8 Canonical Intent Categories v1 (9 step schemas; strict mode rejects wild/rogue fields)
const BaseStepFields = {
  stepId: z.string().min(1),
  humanSummary: z.string().min(1),
};

export const CreateBridgeStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("create_bridge"),
    params: z
      .object({
        name: z.string().min(1),
        ports: z.array(z.string().min(1)),
      })
      .strict(),
  })
  .strict();

export const AddIpAddressStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("add_ip_address"),
    params: z
      .object({
        interface: z.string().min(1),
        addressCidr: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export const SetupDhcpServerStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("setup_dhcp_server"),
    params: z
      .object({
        interface: z.string().min(1),
        networkCidr: z.string().min(1),
        gatewayIp: z.string().min(1),
        poolRange: z.string().min(1),
        dnsServers: z.array(z.string()).optional(),
      })
      .strict(),
  })
  .strict();

export const AddNatMasqueradeStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("add_nat_masquerade"),
    params: z
      .object({
        outInterface: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export const SetDnsServersStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("set_dns_servers"),
    params: z
      .object({
        servers: z.array(z.string().min(1)).min(1),
        allowRemoteRequests: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const AddSimpleQueueStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("add_simple_queue"),
    params: z
      .object({
        name: z.string().min(1),
        targetCidr: z.string().min(1),
        maxLimitUpload: z.string().min(1),
        maxLimitDownload: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export const IsolateSubnetStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("isolate_subnet"),
    params: z
      .object({
        sourceSubnet: z.string().min(1),
        blockedTargetSubnets: z.array(z.string().min(1)).min(1),
      })
      .strict(),
  })
  .strict();

export const BlockMgmtFromSubnetStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("block_mgmt_from_subnet"),
    params: z
      .object({
        sourceSubnet: z.string().min(1),
        ports: z.array(z.number().int().positive()).optional(),
      })
      .strict(),
  })
  .strict();

export const ConfigureWifiStepSchema = z
  .object({
    ...BaseStepFields,
    intent: z.literal("configure_wifi"),
    params: z
      .object({
        masterSsid: z.string().min(1),
        passphrase: z.string().min(8),
        bridge: z.string().min(1),
        guestSsid: z.string().optional(),
        guestPassphrase: z.string().optional(),
        guestBridge: z.string().optional(),
      })
      .strict(),
  })
  .strict();

export const IntentStepSchema = z.discriminatedUnion("intent", [
  CreateBridgeStepSchema,
  AddIpAddressStepSchema,
  SetupDhcpServerStepSchema,
  AddNatMasqueradeStepSchema,
  SetDnsServersStepSchema,
  AddSimpleQueueStepSchema,
  IsolateSubnetStepSchema,
  BlockMgmtFromSubnetStepSchema,
  ConfigureWifiStepSchema,
]);

export const PlanOutputSchema = z
  .object({
    type: z.literal("plan"),
    summary: z.string().min(1),
    assumptions: z.array(z.string()).default([]),
    unsupportedNotes: z.array(z.string()).default([]),
    steps: z.array(IntentStepSchema).min(1),
  })
  .strict();

export const AgentOutputSchema = z.discriminatedUnion("type", [
  AnswerOutputSchema,
  ClarifyOutputSchema,
  PlanOutputSchema,
]);

/**
 * Gemini-friendly flat Zod v4 envelope (converted via z.toJSONSchema() without
 * nested $ref/oneOf hazards, with explicit params properties for all 8 intents).
 * Parsed output is strictly validated by AgentOutputSchema.safeParse().
 */
const FlatIntentParamsSchema = z.object({
  name: z.string().optional(),
  ports: z.array(z.string()).optional(),
  interface: z.string().optional(),
  addressCidr: z.string().optional(),
  networkCidr: z.string().optional(),
  gatewayIp: z.string().optional(),
  poolRange: z.string().optional(),
  dnsServers: z.array(z.string()).optional(),
  outInterface: z.string().optional(),
  servers: z.array(z.string()).optional(),
  allowRemoteRequests: z.boolean().optional(),
  targetCidr: z.string().optional(),
  maxLimitUpload: z.string().optional(),
  maxLimitDownload: z.string().optional(),
  sourceSubnet: z.string().optional(),
  blockedTargetSubnets: z.array(z.string()).optional(),
  mgmtPorts: z.array(z.number().int()).optional(),
  masterSsid: z.string().optional(),
  passphrase: z.string().optional(),
  bridge: z.string().optional(),
  guestSsid: z.string().optional(),
  guestPassphrase: z.string().optional(),
  guestBridge: z.string().optional(),
});

export const DecideEnvelopeSchema = z.object({
  type: z.enum(["answer", "clarify", "plan"]),
  summary: z.string(),
  findings: z.array(AnswerFindingSchema).optional(),
  recommendations: z.array(z.string()).optional(),
  contextSummary: z.string().optional(),
  questions: z.array(ClarifyQuestionSchema).optional(),
  assumptions: z.array(z.string()).optional(),
  unsupportedNotes: z.array(z.string()).optional(),
  steps: z
    .array(
      z.object({
        stepId: z.string(),
        intent: z.enum([
          "create_bridge",
          "add_ip_address",
          "setup_dhcp_server",
          "add_nat_masquerade",
          "set_dns_servers",
          "add_simple_queue",
          "isolate_subnet",
          "block_mgmt_from_subnet",
          "configure_wifi",
        ]),
        humanSummary: z.string(),
        params: FlatIntentParamsSchema,
      })
    )
    .optional(),
});

export function buildDecideResponseJsonSchema(): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(DecideEnvelopeSchema) as Record<
    string,
    unknown
  >;
  // Gemini responseJsonSchema does not require JSON Schema draft $schema URI
  delete jsonSchema.$schema;
  return jsonSchema;
}

export const TurnIntentSchema = z.enum([
  "general_chat",
  "clarify_answer",
  "ask_about_plan",
  "plan_revision",
  "cancel_proposal",
  "read_only_diagnose",
  "config_change",
]);

export const TurnClassificationSchema = z.object({
  intent: TurnIntentSchema,
  directReply: z.string().optional(),
  reason: z.string().optional(),
});

export type TurnClassification = z.infer<typeof TurnClassificationSchema>;

export function buildTurnClassifyResponseJsonSchema(): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(TurnClassificationSchema) as Record<
    string,
    unknown
  >;
  delete jsonSchema.$schema;
  return jsonSchema;
}

export type AnswerFinding = z.infer<typeof AnswerFindingSchema>;
export type AnswerOutput = z.infer<typeof AnswerOutputSchema>;
export type ClarifyQuestion = z.infer<typeof ClarifyQuestionSchema>;
export type ClarifyOutput = z.infer<typeof ClarifyOutputSchema>;
export type IntentStep = z.infer<typeof IntentStepSchema>;
export type PlanOutput = z.infer<typeof PlanOutputSchema>;
export type AgentOutput = z.infer<typeof AgentOutputSchema>;

// === 2. Router Facts & Clarify QA ===

export interface RouterFacts {
  topology?: SanitizedTopology;
  ipAndDhcp?: SanitizedIpDhcp;
  securityAndQos?: SanitizedSecurityQos;
  pingCheck?: PingCheckResult;
}

export interface ClarifyQaEntry {
  question: string;
  answer: string;
}

// === 3. API Request Schemas ===

export const CreateSessionRequestSchema = z.object({
  routerTarget: z.enum(ROUTER_TARGET_IDS),
  brief: z.string().trim().min(1, "Instruksi tidak boleh kosong.").max(2000),
  clientMessageId: z.string().trim().max(120).optional(),
});

export const ReplySessionRequestSchema = z.object({
  message: z.string().trim().min(1, "Balasan tidak boleh kosong.").max(2000),
  action: z.enum(["cancel_proposal"]).optional(),
  clientMessageId: z.string().trim().max(120).optional(),
});

// === 4. Typed SSE Event Protocol ===

export interface ToolCallLog {
  toolName: string;
  label: string;
  summary: string;
  durationMs: number;
  status: "ok" | "warning" | "error";
  warnings?: string[];
}

export interface RestCallPreview {
  method: "PUT" | "POST" | "PATCH";
  endpoint: string;
  payload: Record<string, string>;
}

export interface BeforeAfterDiff {
  field: string;
  before: string;
  after: string;
}

export interface ValidatedStepPreview {
  stepId: string;
  humanSummary: string;
  actionKind: "add" | "modify" | "skip";
  risk: "normal" | "high";
  willSkip: boolean;
  skipReason?: string;
  routerOsMenu: string;
  routerOsSubtext: string;
  restCalls: RestCallPreview[];
  beforeAfter?: BeforeAfterDiff[];
  rollbackNote: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  highestRisk: "normal" | "high";
  requiresSecondConfirm: boolean;
  highRiskStepCount: number;
  activeStepCount: number;
  skippedStepCount: number;
  stepPreviews: ValidatedStepPreview[];
}

export type AppliedResourceRecord =
  | {
      kind: "created";
      stepId: string;
      menu: AllowedWriteMenu;
      routerId: string;
      rollbackRank: number;
      label: string;
    }
  | {
      kind: "modified";
      stepId: string;
      menu: AllowedWriteMenu;
      routerId?: string;
      previousState: Record<string, string>;
      rollbackRank: number;
      label: string;
    };

export interface ApplyStepProgress {
  stepId: string;
  index: number;
  total: number;
  status: "applied" | "skipped" | "failed";
  label: string;
  detail: string;
}

export interface VerificationCheckItem {
  id: "readback" | "dhcp" | "dns" | "ping";
  title: string;
  detail: string;
  status: "pass" | "warning" | "fail" | "skipped";
  durationMs: number;
  severity: "hard" | "external";
}

export interface ActiveSettingSummaryItem {
  label: string;
  value: string;
}

export interface VerificationReport {
  passedCount: number;
  totalCount: number;
  overall: "pass" | "warning" | "hard_fail";
  checks: VerificationCheckItem[];
  appliedCount: number;
  skippedCount: number;
  activeSettingsSummary: ActiveSettingSummaryItem[];
  checkedAt: string;
}

export interface RollbackStepResult {
  label: string;
  status: "ok" | "error";
  detail?: string;
}

export interface RollbackReport {
  triggeredBy: "auto" | "manual" | "demo_simulation";
  reason: string;
  completed: boolean;
  steps: RollbackStepResult[];
  rolledBackAt: string;
}

export interface ChangeProposalView {
  id: string;
  routerTarget: RouterTargetId;
  status: ChangeProposalStatus;
  version: number;
  goal: string;
  clarifyRounds: number;
  revisionCount: number;
  factsFingerprint?: string | null;
  expiresAt?: string | null;
  plan?: PlanOutput | null;
  validation?: ValidationResult | null;
  appliedResources?: AppliedResourceRecord[];
  verification?: VerificationReport | null;
}

export interface SessionMessageView {
  id: string;
  role: SessionMessageRole;
  kind: SessionMessageKind;
  payload: Record<string, unknown>;
  proposalId?: string | null;
  createdAt: string;
}

export interface SessionView {
  id: string;
  title: string;
  routerTarget: RouterTargetId;
  status: AgentSessionStatus;
  brief: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
  revisionCount: number;
  activeRunKind?: ActiveRunKind | null;
  activeProposal?: ChangeProposalView | null;
  answer?: AnswerOutput;
  clarify?: ClarifyOutput;
  clarifyQa?: ClarifyQaEntry[];
  plan?: PlanOutput | null;
  validation?: ValidationResult | null;
  appliedResources?: AppliedResourceRecord[];
  verification?: VerificationReport | null;
  messages?: SessionMessageView[];
}

export const ApproveSessionRequestSchema = z.object({
  secondConfirm: z.boolean().default(false),
  simulateFailureLastStep: z.boolean().default(false),
  expectedVersion: z.number().int().positive().optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const ProposalTargetRequestSchema = z.object({
  proposalId: z.string().uuid().optional(),
});

export const ResetSandboxRequestSchema = z.object({
  routerTarget: z.enum(ROUTER_TARGET_IDS),
});

export type SseEventName =
  | "session_created"
  | "phase_changed"
  | "tool_call_started"
  | "tool_call_done"
  | "self_correction"
  | "system_notice"
  | "answer_ready"
  | "clarify_needed"
  | "plan_ready"
  | "step_applied"
  | "rollback_started"
  | "rollback_step"
  | "session_finished"
  | "error";

export type SseEventPayloadMap = {
  session_created: {
    sessionId: string;
    status: AgentSessionStatus;
    title: string;
  };
  phase_changed: {
    phase: AgentSessionStatus;
    message: string;
  };
  tool_call_started: {
    toolName: string;
    label: string;
  };
  tool_call_done: ToolCallLog;
  self_correction: {
    attempt: number;
    maxAttempts: number;
    errors: string[];
  };
  system_notice: {
    text: string;
    session?: SessionView;
  };
  answer_ready: {
    session: SessionView;
    answer: AnswerOutput;
  };
  clarify_needed: {
    session: SessionView;
    clarify: ClarifyOutput;
  };
  plan_ready: {
    session: SessionView;
    proposal: ChangeProposalView;
    plan: PlanOutput;
    validation: ValidationResult;
    routerFindings: string[];
    highRiskSummary?: string;
    isRevision?: boolean;
  };
  step_applied: ApplyStepProgress;
  rollback_started: {
    triggeredBy: "auto" | "manual" | "demo_simulation";
    reason: string;
  };
  rollback_step: RollbackStepResult;
  session_finished: {
    status: AgentSessionStatus;
    session: SessionView;
    proposal?: ChangeProposalView | null;
    verification?: VerificationReport | null;
    rollback?: RollbackReport | null;
    summaryText: string;
  };
  error: {
    code: string;
    message: string;
  };
};

// === 6. Session Sidebar Contracts ===

export const RenameSessionRequestSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Judul sesi tidak boleh kosong.")
      .max(80, "Judul sesi maksimal 80 karakter."),
  })
  .strict();

export const IN_FLIGHT_MUTATION_STATUSES = [
  "APPLYING",
  "VERIFYING",
  "ROLLING_BACK",
] as const;

export type SidebarOperationalGroup = "running" | "needs_action" | "history";

export interface SessionRunSnapshot {
  status: AgentSessionStatus;
  activeRunKind?: ActiveRunKind | null;
  activeRunExpiresAt?: Date | null;
  now?: Date;
}

export interface SessionListItem {
  id: string;
  title: string;
  routerTarget: RouterTargetId;
  status: AgentSessionStatus;
  group: SidebarOperationalGroup;
  canDelete: boolean;
  /** True when the session still has applied configuration active on the router (including multi-BAST). */
  hasActiveConfig?: boolean;
  updatedAt: string;
}

/**
 * Deterministic 3-group Sidebar mapping covering ALL 17 statuses + run leases
 * so zero statuses can ever fall through the cracks. Safe for both client and server.
 */
export function deriveSidebarGroup(
  params: SessionRunSnapshot
): SidebarOperationalGroup {
  const now = params.now ?? new Date();
  const hasLiveRun =
    Boolean(params.activeRunKind) &&
    Boolean(params.activeRunExpiresAt) &&
    (params.activeRunExpiresAt as Date).getTime() > now.getTime();

  if (
    hasLiveRun ||
    params.status === "CREATED" ||
    params.status === "INSPECTING" ||
    params.status === "PLANNING" ||
    params.status === "VALIDATING" ||
    params.status === "APPLYING" ||
    params.status === "VERIFYING" ||
    params.status === "ROLLING_BACK"
  ) {
    return "running";
  }

  if (
    params.status === "AWAIT_CLARIFY" ||
    params.status === "AWAIT_APPROVAL" ||
    params.status === "DONE_WITH_WARNING" ||
    params.status === "STALE"
  ) {
    return "needs_action";
  }

  return "history";
}

export function isSessionDeletionBlocked(params: SessionRunSnapshot): boolean {
  if (
    (IN_FLIGHT_MUTATION_STATUSES as readonly string[]).includes(params.status)
  ) {
    return true;
  }
  const now = params.now ?? new Date();
  if (
    params.activeRunKind === "MUTATION" &&
    params.activeRunExpiresAt &&
    params.activeRunExpiresAt.getTime() > now.getTime()
  ) {
    return true;
  }
  return false;
}
