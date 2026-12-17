import { beforeEach, describe, expect, it } from "vitest";
import {
  isModelInCooldown,
  LlmExecutionError,
  resetModelCircuitBreaker,
  withModelFallback,
} from "@/lib/llm/fallback";
import {
  GeminiLlmGateway,
  parseRawAgentOutput,
  type GeminiModelsLike,
} from "@/lib/llm/gemini-gateway";
import { checkSessionRateLimit } from "@/lib/agent/rate-limit";

describe("LLM Multi-Model Fallback Chain, Circuit Breaker & Rate Limit", () => {
  beforeEach(() => {
    resetModelCircuitBreaker();
  });

  it("falls through a 3-model chain (504 -> 503 with 1x micro-retry -> healthy 3rd model) and cools down unhealthy models", async () => {
    const calls: string[] = [];
    const config = {
      primary: "gemini-3.8-flash",
      fallback: "gemini-3.5-flash-lite",
      fallbacks: ["gemini-3.1-flash-lite"],
    };

    const first = await withModelFallback(
      async (model) => {
        calls.push(model);
        if (model === "gemini-3.8-flash") {
          throw new Error("504 DEADLINE_EXCEEDED");
        }
        if (model === "gemini-3.5-flash-lite") {
          throw new Error("503 UNAVAILABLE: high demand");
        }
        return "ok-from-third";
      },
      config,
      { microRetryDelayMs: 0 }
    );

    expect(first).toEqual({
      result: "ok-from-third",
      modelUsed: "gemini-3.1-flash-lite",
      fallbackTriggered: true,
    });
    // 3.8-flash (1x 504) -> 3.5-flash-lite (1x + 1x micro-retry 503) -> 3.1-flash-lite (OK)
    expect(calls).toEqual([
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
    expect(isModelInCooldown("gemini-3.8-flash")).toBe(true);
    expect(isModelInCooldown("gemini-3.5-flash-lite")).toBe(true);
    expect(isModelInCooldown("gemini-3.1-flash-lite")).toBe(false);

    // Subsequent call immediately jumps to healthy 3.1-flash-lite without waiting on cooled-down models!
    const secondCalls: string[] = [];
    const second = await withModelFallback(
      async (model) => {
        secondCalls.push(model);
        return "fast-path";
      },
      config,
      { microRetryDelayMs: 0 }
    );

    expect(second.modelUsed).toBe("gemini-3.1-flash-lite");
    expect(second.fallbackTriggered).toBe(true);
    expect(secondCalls).toEqual(["gemini-3.1-flash-lite"]);
  });

  it("wraps exhausted fallback chain into LlmExecutionError with httpStatus and attemptedModels", async () => {
    const config = {
      primary: "gemini-3.8-flash",
      fallback: "gemini-3.5-flash-lite",
      fallbacks: ["gemini-3.1-flash-lite"],
    };

    let caught: unknown;
    try {
      await withModelFallback(
        async () => {
          throw new Error("503 UNAVAILABLE: high demand");
        },
        config,
        { microRetryDelayMs: 0 }
      );
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(LlmExecutionError);
    const llmErr = caught as LlmExecutionError;
    expect(llmErr.httpStatus).toBe(503);
    expect(llmErr.isOverloaded).toBe(true);
    expect(llmErr.attemptedModels).toEqual([
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("falls back on truncated wire JSON (SyntaxError) in decideOrPlan but NEVER on Zod schema violations", async () => {
    const seen: string[] = [];
    const fakeModels: GeminiModelsLike = {
      generateContent: async ({ model }) => {
        seen.push(model);
        if (model === "gemini-3.8-flash") {
          return { text: '{"type":"answer","summary":"truncated' };
        }
        return {
          text: JSON.stringify({
            type: "answer",
            summary: "Recovered cleanly from fallback model.",
            findings: [],
            recommendations: [],
          }),
        };
      },
    };

    const gw = new GeminiLlmGateway(
      "test-key",
      {
        primary: "gemini-3.8-flash",
        fallback: "gemini-3.5-flash-lite",
        fallbacks: ["gemini-3.1-flash-lite"],
      },
      fakeModels
    );

    const res = await gw.decideOrPlan({
      brief: "Audit router",
      routerLabel: "CHR Lokal",
      facts: {},
    });

    expect(res.modelUsed).toBe("gemini-3.5-flash-lite");
    expect(res.fallbackTriggered).toBe(true);
    expect(res.output.type).toBe("answer");
    expect(seen).toEqual(["gemini-3.8-flash", "gemini-3.5-flash-lite"]);

    // Zod schema failure MUST NOT trigger model fallback
    resetModelCircuitBreaker();
    const zodSeen: string[] = [];
    const badSchemaModels: GeminiModelsLike = {
      generateContent: async ({ model }) => {
        zodSeen.push(model);
        return { text: JSON.stringify({ type: "unknown_type" }) };
      },
    };
    const gwBad = new GeminiLlmGateway(
      "test-key",
      { primary: "gemini-3.8-flash", fallback: "gemini-3.5-flash-lite" },
      badSchemaModels
    );
    await expect(
      gwBad.decideOrPlan({ brief: "Audit", routerLabel: "CHR", facts: {} })
    ).rejects.toThrow(/Output agen tidak dikenali/i);
    expect(zodSeen).toEqual(["gemini-3.8-flash"]);
  });

  it("excludes FAILED sessions from the 10-session quota while preserving the 30-attempt abuse ceiling", async () => {
    // 2 active sessions + 12 failed retries = 14 total -> still ALLOWED (only 2/10 active quota used)
    const afterFailedRetries = await checkSessionRateLimit("u1", async () => ({
      active: 2,
      total: 14,
    }));
    expect(afterFailedRetries.allowed).toBe(true);
    expect(afterFailedRetries.used).toBe(2);
    expect(afterFailedRetries.remaining).toBe(8);
    expect(afterFailedRetries.totalAttempts).toBe(14);

    // 10 active sessions -> BLOCKED
    const activeCap = await checkSessionRateLimit("u1", async () => ({
      active: 10,
      total: 10,
    }));
    expect(activeCap.allowed).toBe(false);
    expect(activeCap.remaining).toBe(0);

    // 30 total attempts even if mostly FAILED -> BLOCKED by abuse ceiling
    const abuseCap = await checkSessionRateLimit("u1", async () => ({
      active: 1,
      total: 30,
    }));
    expect(abuseCap.allowed).toBe(false);
  });

  it("normalizes contextSummary -> summary when Flash-Lite emits contextSummary on plan or answer outputs", () => {
    const plan = parseRawAgentOutput(
      JSON.stringify({
        type: "plan",
        contextSummary: "Rencana bridge dan isolasi subnet kos.",
        steps: [
          {
            stepId: "s1",
            intent: "create_bridge",
            humanSummary: "Buat bridge br-penghuni",
            params: { name: "br-penghuni", ports: ["ether3"] },
          },
        ],
      })
    );
    expect(plan.type).toBe("plan");
    if (plan.type === "plan") {
      expect(plan.summary).toBe("Rencana bridge dan isolasi subnet kos.");
    }

    const answer = parseRawAgentOutput(
      JSON.stringify({
        type: "answer",
        contextSummary: "Router dalam kondisi sehat.",
      })
    );
    expect(answer.type).toBe("answer");
    if (answer.type === "answer") {
      expect(answer.summary).toBe("Router dalam kondisi sehat.");
    }
  });
});
