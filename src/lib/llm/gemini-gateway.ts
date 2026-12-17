import {
  FunctionCallingConfigMode,
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
} from "@google/genai";
import {
  AgentOutputSchema,
  buildDecideResponseJsonSchema,
  buildTurnClassifyResponseJsonSchema,
  TurnClassificationSchema,
  type AgentOutput,
} from "@/lib/agent/schemas";
import {
  getGeminiModelConfig,
  withModelFallback,
  type ModelConfig,
} from "./fallback";
import {
  buildCanonicalRevisionUserPrompt,
  buildDecideUserPrompt,
  buildTurnClassifyUserPrompt,
  DECIDE_SYSTEM_PROMPT,
  INSPECT_SYSTEM_PROMPT,
  REVISE_PLAN_SYSTEM_PROMPT,
  TURN_CLASSIFY_SYSTEM_PROMPT,
} from "./prompts";
import {
  READ_TOOL_NAMES,
  type CanonicalRevisionInput,
  type CanonicalRevisionResult,
  type DecideInput,
  type DecideResult,
  type InspectInput,
  type InspectResult,
  type LlmGateway,
  type ReadToolName,
  type ReadToolRunner,
  type TurnClassifyInput,
  type TurnClassifyResult,
} from "./types";

const MAX_INSPECT_TURNS = 5;
const MAX_TOTAL_TOOL_CALLS = 8;

const READ_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_topology",
    description:
      "Membaca informasi versi RouterOS, daftar interface fisik/virtual, bridge, port bridge, status WiFi, dan daftar interface terlindungi.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_ip_and_dhcp",
    description:
      "Membaca alamat IP router (dengan IP publik WAN ter-masking dan label tipe WAN), IP pool, DHCP network, DHCP server, dan konfigurasi DNS.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_security_and_qos",
    description:
      "Membaca aturan firewall filter, firewall NAT, simple queue bandwidth, dan audit layanan aktif seperti telnet, ftp, ssh, winbox, dan www-ssl.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "run_ping_check",
    description:
      "Menguji konektivitas internet dari router ke DNS publik (hanya target 8.8.8.8 atau 1.1.1.1, maksimal 4 paket).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          enum: ["8.8.8.8", "1.1.1.1"],
          description: "Target IP publik yang diizinkan.",
        },
        count: {
          type: Type.INTEGER,
          description: "Jumlah paket ping (1 sampai 4).",
        },
      },
      required: ["target"],
    },
  },
];

const DECIDE_RESPONSE_JSON_SCHEMA = buildDecideResponseJsonSchema();
const TURN_CLASSIFY_RESPONSE_JSON_SCHEMA = buildTurnClassifyResponseJsonSchema();

function isReadToolName(name: string | undefined): name is ReadToolName {
  return Boolean(name && (READ_TOOL_NAMES as readonly string[]).includes(name));
}

function normalizeStepForZod(rawStep: unknown): unknown {
  if (!rawStep || typeof rawStep !== "object") return rawStep;
  const step = rawStep as Record<string, unknown>;
  const rawParams =
    step.params && typeof step.params === "object"
      ? { ...(step.params as Record<string, unknown>) }
      : {};

  // Map flat envelope field `mgmtPorts` -> strict Zod `ports` for block_mgmt_from_subnet
  if (
    step.intent === "block_mgmt_from_subnet" &&
    Array.isArray(rawParams.mgmtPorts) &&
    rawParams.ports === undefined
  ) {
    rawParams.ports = rawParams.mgmtPorts;
    delete rawParams.mgmtPorts;
  }

  return {
    stepId: step.stepId,
    intent: step.intent,
    humanSummary: step.humanSummary,
    params: rawParams,
  };
}

export function parseRawAgentOutput(rawText: string): AgentOutput {
  const parsedJson = JSON.parse(rawText.trim()) as Record<string, unknown>;

  let candidate: unknown;
  if (parsedJson.type === "answer") {
    candidate = {
      type: "answer",
      summary: parsedJson.summary ?? parsedJson.contextSummary,
      findings: Array.isArray(parsedJson.findings) ? parsedJson.findings : [],
      recommendations: Array.isArray(parsedJson.recommendations)
        ? parsedJson.recommendations
        : [],
    };
  } else if (parsedJson.type === "clarify") {
    candidate = {
      type: "clarify",
      contextSummary: parsedJson.contextSummary ?? parsedJson.summary,
      questions: Array.isArray(parsedJson.questions)
        ? parsedJson.questions
        : [],
    };
  } else if (parsedJson.type === "plan") {
    const normalizedSteps = Array.isArray(parsedJson.steps)
      ? parsedJson.steps.map(normalizeStepForZod)
      : [];
    const rawSummary =
      typeof parsedJson.summary === "string" && parsedJson.summary.trim()
        ? parsedJson.summary.trim()
        : typeof parsedJson.contextSummary === "string" &&
            parsedJson.contextSummary.trim()
          ? parsedJson.contextSummary.trim()
          : normalizedSteps.length > 0
            ? `Rencana konfigurasi siap ditinjau (${normalizedSteps.length} langkah).`
            : undefined;
    candidate = {
      type: "plan",
      summary: rawSummary,
      assumptions: Array.isArray(parsedJson.assumptions)
        ? parsedJson.assumptions
        : [],
      unsupportedNotes: Array.isArray(parsedJson.unsupportedNotes)
        ? parsedJson.unsupportedNotes
        : [],
      steps: normalizedSteps,
    };
  } else {
    throw new Error(
      `Output agen tidak dikenali: type="${String(parsedJson.type)}"`
    );
  }

  const validated = AgentOutputSchema.safeParse(candidate);
  if (!validated.success) {
    const details = validated.error.issues
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    throw new Error(`Validasi skema output agen gagal: ${details}`);
  }

  return validated.data;
}

export interface GeminiModelsLike {
  generateContent(params: {
    model: string;
    contents: Content[];
    config?: Record<string, unknown>;
  }): Promise<{
    text?: string;
    functionCalls?: Array<{ name?: string; args?: Record<string, unknown> }>;
    candidates?: Array<{ content?: Content }>;
  }>;
}

export class GeminiLlmGateway implements LlmGateway {
  private readonly modelsApi: GeminiModelsLike;
  private readonly models: ModelConfig;

  constructor(
    apiKey: string,
    models: ModelConfig = getGeminiModelConfig(),
    modelsApiOverride?: GeminiModelsLike
  ) {
    if (modelsApiOverride) {
      this.modelsApi = modelsApiOverride;
    } else {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          timeout: 15000,
          retryOptions: { attempts: 1 },
        },
      });
      this.modelsApi = ai.models as unknown as GeminiModelsLike;
    }
    this.models = models;
  }

  async classifyTurn(input: TurnClassifyInput): Promise<TurnClassifyResult> {
    const userPrompt = buildTurnClassifyUserPrompt(input);
    // Use lightweight fallback models first for low-latency routing, keeping primary as last resort
    const fastFirstModels: ModelConfig = {
      primary: this.models.fallback,
      fallback: this.models.fallbacks?.[0] ?? this.models.primary,
      fallbacks: [
        ...(this.models.fallbacks?.slice(1) ?? []),
        this.models.primary,
      ],
    };

    const {
      result: decision,
      modelUsed,
      fallbackTriggered,
    } = await withModelFallback(
      async (model) => {
        const response = await this.modelsApi.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          config: {
            systemInstruction: TURN_CLASSIFY_SYSTEM_PROMPT,
            temperature: 0.0,
            responseMimeType: "application/json",
            responseJsonSchema: TURN_CLASSIFY_RESPONSE_JSON_SCHEMA,
          },
        });
        const rawText = response.text;
        if (!rawText) {
          throw new SyntaxError("Turn classifier tidak mengembalikan output JSON.");
        }
        const parsedJson = JSON.parse(rawText.trim()) as unknown;
        const validated = TurnClassificationSchema.safeParse(parsedJson);
        if (!validated.success) {
          throw new Error(
            `Validasi hasil Turn Router gagal: ${validated.error.issues[0]?.message ?? "invalid"}`
          );
        }
        return validated.data;
      },
      fastFirstModels,
      { retryOnMalformedJson: true }
    );

    return {
      decision,
      modelUsed,
      fallbackTriggered,
    };
  }

  async inspectWithTools(
    input: InspectInput,
    toolRunner: ReadToolRunner
  ): Promise<InspectResult> {
    const contents: Content[] = [
      {
        role: "user",
        parts: [
          {
            text: [
              `Target Router: ${input.routerLabel}`,
              `Hardware WiFi: ${input.hasWifi ? "Ada" : "Tidak ada (CHR)"}`,
              `Interface terlindungi: ${input.protectedInterfaces.join(", ")}`,
              `Brief teknisi:\n${input.brief}`,
              "Panggil tools inspeksi read-only yang diperlukan untuk mengumpulkan fakta router.",
            ].join("\n"),
          },
        ],
      },
    ];

    let totalCalls = 0;
    let lastModelUsed = this.models.primary;
    let anyFallback = false;

    for (let turn = 0; turn < MAX_INSPECT_TURNS; turn++) {
      if (totalCalls >= MAX_TOTAL_TOOL_CALLS) break;

      const mode =
        turn === 0
          ? FunctionCallingConfigMode.ANY
          : FunctionCallingConfigMode.AUTO;

      // Process-level circuit breaker automatically skips degraded models across turns & phases
      const {
        result: response,
        modelUsed,
        fallbackTriggered,
      } = await withModelFallback(
        (model) =>
          this.modelsApi.generateContent({
            model,
            contents,
            config: {
              systemInstruction: INSPECT_SYSTEM_PROMPT,
              temperature: 0.1,
              tools: [{ functionDeclarations: READ_TOOL_DECLARATIONS }],
              toolConfig: {
                functionCallingConfig: {
                  mode,
                  ...(mode === FunctionCallingConfigMode.ANY
                    ? { allowedFunctionNames: [...READ_TOOL_NAMES] }
                    : {}),
                },
              },
            },
          }),
        this.models
      );

      lastModelUsed = modelUsed;
      anyFallback = anyFallback || fallbackTriggered;

      const functionCalls = response.functionCalls ?? [];
      if (functionCalls.length === 0) {
        break;
      }

      const modelCandidateContent = response.candidates?.[0]?.content;
      if (modelCandidateContent) {
        contents.push(modelCandidateContent);
      }

      // Every functionCall in the turn MUST receive a matching functionResponse
      // so Gemini never rejects the next turn with 400 mismatched count.
      const responseParts = [];
      for (const call of functionCalls) {
        if (!isReadToolName(call.name)) {
          responseParts.push({
            functionResponse: {
              name: call.name ?? "unknown",
              response: {
                error: `Tool "${String(call.name)}" tidak terdaftar pada daftar read tools.`,
              },
            },
          });
          continue;
        }

        if (totalCalls >= MAX_TOTAL_TOOL_CALLS) {
          responseParts.push({
            functionResponse: {
              name: call.name,
              response: {
                error: `Batas maksimal ${MAX_TOTAL_TOOL_CALLS} tool calls inspeksi telah tercapai.`,
              },
            },
          });
          continue;
        }

        totalCalls++;
        const execResult = await toolRunner.execute({
          name: call.name,
          args: (call.args as Record<string, unknown>) ?? {},
        });

        responseParts.push({
          functionResponse: {
            name: call.name,
            response: {
              status: execResult.status,
              summary: execResult.summary,
              data: execResult.data,
            },
          },
        });
      }

      contents.push({
        role: "user",
        parts: responseParts,
      });
    }

    return {
      facts: toolRunner.getCollectedFacts(),
      toolCallsExecuted: totalCalls,
      modelUsed: lastModelUsed,
      fallbackTriggered: anyFallback,
    };
  }

  async decideOrPlan(input: DecideInput): Promise<DecideResult> {
    const userPrompt = buildDecideUserPrompt(input);

    const {
      result: output,
      modelUsed,
      fallbackTriggered,
    } = await withModelFallback(
      async (model) => {
        const response = await this.modelsApi.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          config: {
            systemInstruction: DECIDE_SYSTEM_PROMPT,
            temperature: 0.15,
            responseMimeType: "application/json",
            responseJsonSchema: DECIDE_RESPONSE_JSON_SCHEMA,
          },
        });
        const rawText = response.text;
        if (!rawText) {
          throw new SyntaxError("Model Gemini tidak mengembalikan output JSON.");
        }
        return parseRawAgentOutput(rawText);
      },
      this.models,
      { retryOnMalformedJson: true }
    );

    return {
      output,
      modelUsed,
      fallbackTriggered,
    };
  }

  async revisePlanCanonical(
    input: CanonicalRevisionInput
  ): Promise<CanonicalRevisionResult> {
    const userPrompt = buildCanonicalRevisionUserPrompt(input);

    const {
      result: output,
      modelUsed,
      fallbackTriggered,
    } = await withModelFallback(
      async (model) => {
        const response = await this.modelsApi.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          config: {
            systemInstruction: REVISE_PLAN_SYSTEM_PROMPT,
            temperature: 0.1,
            responseMimeType: "application/json",
            responseJsonSchema: DECIDE_RESPONSE_JSON_SCHEMA,
          },
        });
        const rawText = response.text;
        if (!rawText) {
          throw new SyntaxError(
            "Model Gemini tidak mengembalikan output revisi JSON."
          );
        }
        const parsed = parseRawAgentOutput(rawText);
        if (parsed.type !== "plan") {
          throw new Error(
            `Revisi Kanonis wajib mengembalikan type="plan", bukan "${parsed.type}".`
          );
        }
        return parsed;
      },
      this.models,
      { retryOnMalformedJson: true }
    );

    return {
      output,
      modelUsed,
      fallbackTriggered,
    };
  }
}
