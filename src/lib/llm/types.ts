import type { ChangeProposalStatus } from "@/db/schema";
import type {
  AgentOutput,
  ClarifyOutput,
  ClarifyQaEntry,
  PlanOutput,
  RouterFacts,
  TurnClassification,
} from "@/lib/agent/schemas";

export const READ_TOOL_NAMES = [
  "get_topology",
  "get_ip_and_dhcp",
  "get_security_and_qos",
  "run_ping_check",
] as const;

export type ReadToolName = (typeof READ_TOOL_NAMES)[number];

export interface ReadToolCall {
  name: ReadToolName;
  args: Record<string, unknown>;
}

export interface ReadToolExecutionResult {
  toolName: ReadToolName;
  summary: string;
  data: unknown;
  durationMs: number;
  status: "ok" | "warning" | "error";
  warnings?: string[];
}

export interface ReadToolRunner {
  execute(call: ReadToolCall): Promise<ReadToolExecutionResult>;
  getCollectedFacts(): RouterFacts;
}

export interface InspectInput {
  brief: string;
  routerLabel: string;
  hasWifi: boolean;
  protectedInterfaces: string[];
}

export interface InspectResult {
  facts: RouterFacts;
  toolCallsExecuted: number;
  modelUsed: string;
  fallbackTriggered: boolean;
}

export interface DecideInput {
  brief: string;
  routerLabel: string;
  facts: RouterFacts;
  clarifyQa?: ClarifyQaEntry[];
  validationErrors?: string[];
}

export interface DecideResult {
  output: AgentOutput;
  modelUsed: string;
  fallbackTriggered: boolean;
}

export interface TurnClassifyInput {
  message: string;
  routerLabel: string;
  activeProposalStatus: ChangeProposalStatus | null;
  activeProposalGoal?: string;
  pendingClarify?: ClarifyOutput;
  currentPlan?: PlanOutput | null;
  routerFacts?: RouterFacts | null;
}

export interface TurnClassifyResult {
  decision: TurnClassification;
  modelUsed: string;
  fallbackTriggered: boolean;
}

export interface CanonicalRevisionInput {
  routerLabel: string;
  facts: RouterFacts;
  currentPlan: PlanOutput;
  instruction: string;
  validationErrors?: string[];
}

export interface CanonicalRevisionResult {
  output: PlanOutput;
  modelUsed: string;
  fallbackTriggered: boolean;
}

/**
 * Vendor-agnostic Seam #2: zero @google/genai types leak outside src/lib/llm/.
 */
export interface LlmGateway {
  classifyTurn(input: TurnClassifyInput): Promise<TurnClassifyResult>;
  inspectWithTools(
    input: InspectInput,
    toolRunner: ReadToolRunner
  ): Promise<InspectResult>;
  decideOrPlan(input: DecideInput): Promise<DecideResult>;
  revisePlanCanonical(
    input: CanonicalRevisionInput
  ): Promise<CanonicalRevisionResult>;
}
