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
  PingCheckResult,
  SanitizedIpDhcp,
  SanitizedSecurityQos,
  SanitizedTopology,
} from "@/lib/router/types";

// === 1. Structured Agent Output Contracts (Zod v4) ===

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

// 8 Canonical Intents v1 (shared forward with Ticket 04 Validator & Ticket 05 Compiler)
const BaseStepFields = {
  stepId: z.string().min(1),
  humanSummary: z.string().min(1),
};

export const CreateBridgeStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("create_bridge"),
  params: z.object({
    name: z.string().min(1),
    ports: z.array(z.string().min(1)),
  }),
});

export const AddIpAddressStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("add_ip_address"),
  params: z.object({
    interface: z.string().min(1),
    addressCidr: z.string().min(1),
  }),
});

export const SetupDhcpServerStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("setup_dhcp_server"),
  params: z.object({
    interface: z.string().min(1),
    networkCidr: z.string().min(1),
    gatewayIp: z.string().min(1),
    poolRange: z.string().min(1),
    dnsServers: z.array(z.string()).optional(),
  }),
});

export const AddNatMasqueradeStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("add_nat_masquerade"),
  params: z.object({
    outInterface: z.string().min(1),
  }),
});

export const SetDnsServersStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("set_dns_servers"),
  params: z.object({
    servers: z.array(z.string().min(1)).min(1),
    allowRemoteRequests: z.boolean(),
  }),
});

export const AddSimpleQueueStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("add_simple_queue"),
  params: z.object({
    name: z.string().min(1),
    targetCidr: z.string().min(1),
    maxLimitUpload: z.string().min(1),
    maxLimitDownload: z.string().min(1),
  }),
});

export const IsolateSubnetStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("isolate_subnet"),
  params: z.object({
    sourceSubnet: z.string().min(1),
    blockedTargetSubnets: z.array(z.string().min(1)).min(1),
  }),
});

export const BlockMgmtFromSubnetStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("block_mgmt_from_subnet"),
  params: z.object({
    sourceSubnet: z.string().min(1),
    ports: z.array(z.number().int().positive()).optional(),
  }),
});

export const ConfigureWifiStepSchema = z.object({
  ...BaseStepFields,
  intent: z.literal("configure_wifi"),
  params: z.object({
    masterSsid: z.string().min(1),
    passphrase: z.string().min(8),
    bridge: z.string().min(1),
    guestSsid: z.string().optional(),
    guestPassphrase: z.string().optional(),
    guestBridge: z.string().optional(),
  }),
});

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

export const PlanOutputSchema = z.object({
  type: z.literal("plan"),
  summary: z.string().min(1),
  assumptions: z.array(z.string()).default([]),
  unsupportedNotes: z.array(z.string()).default([]),
  steps: z.array(IntentStepSchema).min(1),
});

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
  summary: z.string().optional(),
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
  messages?: SessionMessageView[];
}

export type SseEventName =
  | "session_created"
  | "phase_changed"
  | "tool_call_started"
  | "tool_call_done"
  | "system_notice"
  | "answer_ready"
  | "clarify_needed"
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
  error: {
    code: string;
    message: string;
  };
};
