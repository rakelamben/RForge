import type { AgentOutput, TurnClassification } from "@/lib/agent/schemas";
import { withModelFallback, type ModelConfig } from "./fallback";
import type {
  DecideInput,
  DecideResult,
  InspectInput,
  InspectResult,
  LlmGateway,
  ReadToolCall,
  ReadToolRunner,
  TurnClassifyInput,
  TurnClassifyResult,
} from "./types";

export interface ScriptedLlmOptions {
  inspectCalls?: ReadToolCall[];
  classifyQueue?: Array<
    TurnClassification | ((input: TurnClassifyInput) => TurnClassification)
  >;
  decideQueue?: Array<AgentOutput | ((input: DecideInput) => AgentOutput)>;
  failPrimaryOnceWith?: Error;
  models?: ModelConfig;
}

/**
 * Deterministic 0-quota test double for Seam #2 (LlmGateway).
 */
export class ScriptedLlmGateway implements LlmGateway {
  private readonly inspectCalls: ReadToolCall[];
  private readonly classifyQueue: Array<
    TurnClassification | ((input: TurnClassifyInput) => TurnClassification)
  >;
  private readonly decideQueue: Array<
    AgentOutput | ((input: DecideInput) => AgentOutput)
  >;
  private failPrimaryOnceWith?: Error;
  private readonly models: ModelConfig;
  public readonly recordedClassifyInputs: TurnClassifyInput[] = [];
  public readonly recordedDecideInputs: DecideInput[] = [];

  constructor(options: ScriptedLlmOptions = {}) {
    this.inspectCalls = options.inspectCalls ?? [
      { name: "get_topology", args: {} },
      { name: "get_ip_and_dhcp", args: {} },
      { name: "get_security_and_qos", args: {} },
    ];
    this.classifyQueue = [...(options.classifyQueue ?? [])];
    this.decideQueue = [...(options.decideQueue ?? [])];
    this.failPrimaryOnceWith = options.failPrimaryOnceWith;
    this.models = options.models ?? {
      primary: "gemini-3.8-flash",
      fallback: "gemini-3.5-flash-lite",
    };
  }

  async classifyTurn(input: TurnClassifyInput): Promise<TurnClassifyResult> {
    this.recordedClassifyInputs.push(input);
    const next = this.classifyQueue.shift();
    if (next) {
      const decision = typeof next === "function" ? next(input) : next;
      return {
        decision,
        modelUsed: this.models.fallback,
        fallbackTriggered: false,
      };
    }

    // Sensible default heuristic for tests that don't explicitly script classifyQueue
    if (input.activeProposalStatus === "CLARIFYING") {
      return {
        decision: { intent: "clarify_answer" },
        modelUsed: this.models.fallback,
        fallbackTriggered: false,
      };
    }
    if (input.activeProposalStatus === "AWAIT_APPROVAL") {
      return {
        decision: { intent: "plan_revision" },
        modelUsed: this.models.fallback,
        fallbackTriggered: false,
      };
    }
    return {
      decision: { intent: "read_only_diagnose" },
      modelUsed: this.models.fallback,
      fallbackTriggered: false,
    };
  }

  async inspectWithTools(
    _input: InspectInput,
    toolRunner: ReadToolRunner
  ): Promise<InspectResult> {
    const { modelUsed, fallbackTriggered } = await withModelFallback(
      async (model) => {
        if (model === this.models.primary && this.failPrimaryOnceWith) {
          const err = this.failPrimaryOnceWith;
          this.failPrimaryOnceWith = undefined;
          throw err;
        }
        return true;
      },
      this.models
    );

    let executed = 0;
    for (const call of this.inspectCalls.slice(0, 8)) {
      await toolRunner.execute(call);
      executed++;
    }

    return {
      facts: toolRunner.getCollectedFacts(),
      toolCallsExecuted: executed,
      modelUsed,
      fallbackTriggered,
    };
  }

  async decideOrPlan(input: DecideInput): Promise<DecideResult> {
    this.recordedDecideInputs.push(input);

    const { result, modelUsed, fallbackTriggered } = await withModelFallback(
      async (model) => {
        if (model === this.models.primary && this.failPrimaryOnceWith) {
          const err = this.failPrimaryOnceWith;
          this.failPrimaryOnceWith = undefined;
          throw err;
        }
        const next = this.decideQueue.shift();
        if (!next) {
          throw new Error("ScriptedLlmGateway kehabisan respons di decideQueue.");
        }
        return typeof next === "function" ? next(input) : next;
      },
      this.models
    );

    return {
      output: result,
      modelUsed,
      fallbackTriggered,
    };
  }
}
