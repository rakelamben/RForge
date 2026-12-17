import type { AgentOutput } from "@/lib/agent/schemas";
import { withModelFallback, type ModelConfig } from "./fallback";
import type {
  DecideInput,
  DecideResult,
  InspectInput,
  InspectResult,
  LlmGateway,
  ReadToolCall,
  ReadToolRunner,
} from "./types";

export interface ScriptedLlmOptions {
  inspectCalls?: ReadToolCall[];
  decideQueue?: Array<AgentOutput | ((input: DecideInput) => AgentOutput)>;
  failPrimaryOnceWith?: Error;
  models?: ModelConfig;
}

/**
 * Deterministic 0-quota test double for Seam #2 (LlmGateway).
 */
export class ScriptedLlmGateway implements LlmGateway {
  private readonly inspectCalls: ReadToolCall[];
  private readonly decideQueue: Array<
    AgentOutput | ((input: DecideInput) => AgentOutput)
  >;
  private failPrimaryOnceWith?: Error;
  private readonly models: ModelConfig;
  public readonly recordedDecideInputs: DecideInput[] = [];

  constructor(options: ScriptedLlmOptions = {}) {
    this.inspectCalls = options.inspectCalls ?? [
      { name: "get_topology", args: {} },
      { name: "get_ip_and_dhcp", args: {} },
      { name: "get_security_and_qos", args: {} },
    ];
    this.decideQueue = [...(options.decideQueue ?? [])];
    this.failPrimaryOnceWith = options.failPrimaryOnceWith;
    this.models = options.models ?? {
      primary: "gemini-3.8-flash",
      fallback: "gemini-3.5-flash-lite",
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
