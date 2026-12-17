import type { AuditPhase } from "@/db/schema";
import type { RouterClient, RouterProfile } from "@/lib/router/types";
import type { LlmGateway } from "@/lib/llm/types";
import { createRouterReadToolRunner } from "./read-tools";
import {
  parseStoredAnswer,
  serializeAnswer,
  type SessionStore,
  type StoredClarifyState,
  type StoredSessionRecord,
} from "./session-store";
import type { SseEmitter } from "./sse";
import type {
  AgentOutput,
  AnswerOutput,
  ClarifyQaEntry,
  RouterFacts,
  SessionView,
} from "./schemas";

export function deriveSessionTitle(brief: string): string {
  const clean = brief.replace(/\s+/g, " ").trim();
  if (clean.length <= 52) return clean || "Sesi Baru";
  return `${clean.slice(0, 49).trimEnd()}...`;
}

function toSessionView(
  record: StoredSessionRecord,
  meta?: { modelUsed?: string; fallbackTriggered?: boolean }
): SessionView {
  return {
    id: record.id,
    title: record.title,
    routerTarget: record.routerTarget,
    status: record.status,
    brief: record.brief,
    modelUsed: meta?.modelUsed,
    fallbackTriggered: meta?.fallbackTriggered,
    revisionCount: record.revisionCount,
    answer: parseStoredAnswer(record.agentAnswer),
    clarify: record.clarifyQa?.pending,
    clarifyQa: record.clarifyQa?.history,
  };
}

function toFriendlyOrchestratorError(err: unknown): {
  code: string;
  message: string;
} {
  const raw = err instanceof Error ? err.message : "";
  const lower = raw.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted")
  ) {
    return {
      code: "LLM_RATE_LIMIT",
      message:
        "Kuota Gemini API sedang penuh (termasuk model cadangan). Tunggu beberapa saat lalu coba lagi.",
    };
  }
  if (lower.includes("api key") || lower.includes("gemini_api_key")) {
    return {
      code: "LLM_CONFIG_ERROR",
      message: "Konfigurasi GEMINI_API_KEY di server belum valid.",
    };
  }
  if (lower.includes("offline") || lower.includes("timeout")) {
    return {
      code: "ROUTER_UNREACHABLE",
      message:
        "Router target tidak dapat dijangkau saat inspeksi. Pastikan perangkat aktif lalu coba lagi.",
    };
  }
  return {
    code: "AGENT_EXECUTION_ERROR",
    message:
      "Terjadi kendala saat memproses permintaan agen. Input Anda tetap aman — silakan coba lagi.",
  };
}

async function finalizeDecisionOutput(params: {
  session: StoredSessionRecord;
  output: AgentOutput;
  decideModelUsed: string;
  decideFallbackTriggered: boolean;
  store: SessionStore;
  emit: SseEmitter;
  existingClarifyHistory?: ClarifyQaEntry[];
}): Promise<StoredSessionRecord> {
  const {
    session,
    output,
    decideModelUsed,
    decideFallbackTriggered,
    store,
    emit,
    existingClarifyHistory = [],
  } = params;

  await store.appendAuditLog({
    sessionId: session.id,
    phase: "PLAN",
    toolName: "llm_decide",
    modelUsed: decideModelUsed,
    fallbackTriggered: decideFallbackTriggered,
    summary:
      output.type === "answer"
        ? "Agen menghasilkan jawaban baca-saja."
        : output.type === "clarify"
          ? `Agen meminta klarifikasi (${output.questions.length} pertanyaan).`
          : `Agen menyusun draf rencana (${output.steps.length} langkah — menunggu Validator).`,
    payload: { type: output.type },
    status: "ok",
  });

  if (output.type === "answer") {
    const updated = await store.updateSession(session.id, {
      status: "DONE",
      agentAnswer: serializeAnswer(output),
      clarifyQa:
        existingClarifyHistory.length > 0
          ? { history: existingClarifyHistory }
          : null,
    });
    emit("answer_ready", {
      session: toSessionView(updated, {
        modelUsed: decideModelUsed,
        fallbackTriggered: decideFallbackTriggered,
      }),
      answer: output,
    });
    return updated;
  }

  if (output.type === "clarify") {
    const nextClarify: StoredClarifyState = {
      pending: output,
      history: existingClarifyHistory,
    };
    const updated = await store.updateSession(session.id, {
      status: "AWAIT_CLARIFY",
      clarifyQa: nextClarify,
    });
    emit("clarify_needed", {
      session: toSessionView(updated, {
        modelUsed: decideModelUsed,
        fallbackTriggered: decideFallbackTriggered,
      }),
      clarify: output,
    });
    return updated;
  }

  // Per docs/04-agent-safety-and-eval.md §2: NEVER enter AWAIT_APPROVAL without
  // the 9-rule deterministic Validator (wired in Ticket 04). Present safe read-only summary.
  const draftAnswer: AnswerOutput = {
    type: "answer",
    summary: output.summary,
    findings: output.steps.map((step, idx) => ({
      severity: "info" as const,
      title: `Draf Langkah ${idx + 1}`,
      detail: step.humanSummary,
    })),
    recommendations: [
      ...output.assumptions.map((a) => `Asumsi: ${a}`),
      ...output.unsupportedNotes.map((n) => `Di luar cakupan v1: ${n}`),
      "Tidak ada perubahan yang dikirim ke router pada tahap inspeksi baca-saja.",
    ],
  };

  const updated = await store.updateSession(session.id, {
    status: "DONE",
    agentAnswer: serializeAnswer(draftAnswer),
    clarifyQa:
      existingClarifyHistory.length > 0
        ? { history: existingClarifyHistory }
        : null,
  });
  emit("answer_ready", {
    session: toSessionView(updated, {
      modelUsed: decideModelUsed,
      fallbackTriggered: decideFallbackTriggered,
    }),
    answer: draftAnswer,
  });
  return updated;
}

export async function runInspectAndDecide(params: {
  userId: string;
  profile: RouterProfile;
  brief: string;
  routerClient: RouterClient;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  const { userId, profile, brief, routerClient, llmGateway, store, emit } =
    params;

  const title = deriveSessionTitle(brief);
  const session = await store.createSession({
    userId,
    title,
    routerTarget: profile.id,
    brief,
    status: "INSPECTING",
  });

  emit("session_created", {
    sessionId: session.id,
    status: "INSPECTING",
    title: session.title,
  });
  emit("phase_changed", {
    phase: "INSPECTING",
    message: "Memeriksa kondisi router secara baca-saja...",
  });

  const pendingAudits: Array<Promise<void>> = [];
  let currentPhase: AuditPhase = "INSPECT";

  try {
    const toolRunner = createRouterReadToolRunner(routerClient, {
      onStart: (toolName, label) => {
        emit("tool_call_started", { toolName, label });
      },
      onDone: (result, label) => {
        emit("tool_call_done", {
          toolName: result.toolName,
          label,
          summary: result.summary,
          durationMs: result.durationMs,
          status: result.status,
          warnings: result.warnings,
        });
        pendingAudits.push(
          store.appendAuditLog({
            sessionId: session.id,
            phase: "INSPECT",
            toolName: result.toolName,
            summary: result.summary,
            payload: {
              durationMs: result.durationMs,
              warnings: result.warnings ?? [],
            },
            status: result.status,
          })
        );
      },
    });

    const inspectResult = await llmGateway.inspectWithTools(
      {
        brief,
        routerLabel: profile.label,
        hasWifi: profile.hasWifi,
        protectedInterfaces: profile.protectedInterfaces,
      },
      toolRunner
    );

    await Promise.allSettled(pendingAudits);

    await store.appendAuditLog({
      sessionId: session.id,
      phase: "INSPECT",
      toolName: "llm_inspect",
      modelUsed: inspectResult.modelUsed,
      fallbackTriggered: inspectResult.fallbackTriggered,
      summary: `Inspeksi selesai (${inspectResult.toolCallsExecuted} tool baca).`,
      status: "ok",
    });

    currentPhase = "PLAN";
    await store.updateSession(session.id, {
      status: "PLANNING",
      routerFacts: inspectResult.facts,
    });
    emit("phase_changed", {
      phase: "PLANNING",
      message: "Menganalisis fakta router...",
    });

    const decideResult = await llmGateway.decideOrPlan({
      brief,
      routerLabel: profile.label,
      facts: inspectResult.facts,
    });

    return await finalizeDecisionOutput({
      session,
      output: decideResult.output,
      decideModelUsed: decideResult.modelUsed,
      decideFallbackTriggered: decideResult.fallbackTriggered,
      store,
      emit,
    });
  } catch (err) {
    await Promise.allSettled(pendingAudits);
    const friendly = toFriendlyOrchestratorError(err);
    await store.updateSession(session.id, { status: "FAILED" });
    await store.appendAuditLog({
      sessionId: session.id,
      phase: currentPhase,
      toolName: "orchestrator_error",
      summary: friendly.message,
      payload: { code: friendly.code },
      status: "error",
    });
    emit("error", friendly);
    return (await store.getSessionByIdForUser(session.id, userId)) ?? session;
  }
}

export async function runClarifyReply(params: {
  session: StoredSessionRecord;
  profileLabel: string;
  message: string;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  const { session, profileLabel, message, llmGateway, store, emit } = params;

  const existingHistory = session.clarifyQa?.history ?? [];
  const pendingQuestions = session.clarifyQa?.pending?.questions ?? [];
  const combinedQuestion =
    pendingQuestions.length > 0
      ? pendingQuestions.map((q) => q.question).join(" | ")
      : "Klarifikasi lanjutan";

  const nextHistory: ClarifyQaEntry[] = [
    ...existingHistory,
    { question: combinedQuestion, answer: message },
  ];

  await store.updateSession(session.id, {
    status: "PLANNING",
    clarifyQa: { history: nextHistory },
  });

  emit("phase_changed", {
    phase: "PLANNING",
    message: "Memproses jawaban klarifikasi...",
  });

  try {
    const facts: RouterFacts = session.routerFacts ?? {};
    const decideResult = await llmGateway.decideOrPlan({
      brief: session.brief,
      routerLabel: profileLabel,
      facts,
      clarifyQa: nextHistory,
    });

    return await finalizeDecisionOutput({
      session,
      output: decideResult.output,
      decideModelUsed: decideResult.modelUsed,
      decideFallbackTriggered: decideResult.fallbackTriggered,
      store,
      emit,
      existingClarifyHistory: nextHistory,
    });
  } catch (err) {
    const friendly = toFriendlyOrchestratorError(err);
    await store.updateSession(session.id, {
      status: "AWAIT_CLARIFY",
      clarifyQa: session.clarifyQa,
    });
    await store.appendAuditLog({
      sessionId: session.id,
      phase: "PLAN",
      toolName: "clarify_reply_error",
      summary: friendly.message,
      payload: { code: friendly.code },
      status: "error",
    });
    emit("error", friendly);
    return session;
  }
}
