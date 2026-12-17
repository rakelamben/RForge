import type { AuditPhase } from "@/db/schema";
import type { RouterClient, RouterProfile } from "@/lib/router/types";
import type { LlmGateway } from "@/lib/llm/types";
import { extractHttpStatus, LlmExecutionError } from "@/lib/llm/fallback";
import {
  computeFactsFingerprint,
  MAX_CLARIFY_ROUNDS,
  MUTATION_PROPOSAL_STATUSES,
  PROPOSAL_APPROVAL_TTL_MS,
  proposalStatusToSessionStatus,
  READ_RUN_LEASE_TTL_MS,
} from "./facts-fingerprint";
import { createRouterReadToolRunner } from "./read-tools";
import {
  parseStoredAnswer,
  serializeAnswer,
  type SessionStore,
  type StoredClarifyState,
  type StoredProposalRecord,
  type StoredSessionRecord,
} from "./session-store";
import type { SseEmitter } from "./sse";
import {
  hasStrongNetworkActionHint,
  matchDeterministicTurnRoute,
  type TurnIntent,
} from "./turn-router";
import { validatePlanDeterministically } from "./validator";
import {
  MAX_CANONICAL_REVISIONS,
  type AgentOutput,
  type AnswerOutput,
  type ChangeProposalView,
  type ClarifyQaEntry,
  type PlanOutput,
  type RouterFacts,
  type SessionView,
  type ToolCallLog,
  type ValidationResult,
} from "./schemas";

export { MAX_CANONICAL_REVISIONS };
export const MAX_SELF_CORRECTION_ATTEMPTS = 2;

export interface ResolvedTurnRoute {
  intent: TurnIntent;
  layer: "deterministic" | "llm" | "direct";
  directReply?: string;
  modelUsed?: string;
  fallbackTriggered: boolean;
}

export async function resolveTurnRoute(params: {
  message: string;
  action?: "cancel_proposal";
  routerLabel: string;
  activeProposal: StoredProposalRecord | null;
  sessionFacts: RouterFacts | null;
  llmGateway: LlmGateway;
}): Promise<ResolvedTurnRoute> {
  const activeStatus = params.activeProposal?.status ?? null;
  const deterministic = matchDeterministicTurnRoute(
    params.message,
    {
      activeProposalStatus: activeStatus,
      routerLabel: params.routerLabel,
    },
    params.action
  );

  if (deterministic) {
    return {
      intent: deterministic.intent,
      layer: "deterministic",
      directReply: deterministic.directReply,
      fallbackTriggered: false,
    };
  }

  if (
    activeStatus === "CLARIFYING" ||
    activeStatus === "AWAIT_APPROVAL" ||
    !hasStrongNetworkActionHint(params.message)
  ) {
    const classified = await params.llmGateway.classifyTurn({
      message: params.message,
      routerLabel: params.routerLabel,
      activeProposalStatus: activeStatus,
      activeProposalGoal: params.activeProposal?.goal,
      pendingClarify: params.activeProposal?.clarifyQa?.pending,
      currentPlan: params.activeProposal?.plan,
      routerFacts: params.activeProposal?.routerFacts ?? params.sessionFacts,
    });

    return {
      intent: classified.decision.intent,
      layer: "llm",
      directReply: classified.decision.directReply,
      modelUsed: classified.modelUsed,
      fallbackTriggered: classified.fallbackTriggered,
    };
  }

  return {
    intent: "read_only_diagnose",
    layer: "direct",
    fallbackTriggered: false,
  };
}

export function deriveSessionTitle(brief: string): string {
  const clean = brief.replace(/\s+/g, " ").trim();
  if (clean.length <= 52) return clean || "Sesi Baru";
  return `${clean.slice(0, 49).trimEnd()}...`;
}

export function toProposalView(
  proposal: StoredProposalRecord | null | undefined
): ChangeProposalView | null {
  if (!proposal) return null;
  return {
    id: proposal.id,
    routerTarget: proposal.routerTarget,
    status: proposal.status,
    version: proposal.version,
    goal: proposal.goal,
    clarifyRounds: proposal.clarifyRounds,
    revisionCount: proposal.revisionCount,
    factsFingerprint: proposal.factsFingerprint,
    expiresAt: proposal.expiresAt ? proposal.expiresAt.toISOString() : null,
    plan: proposal.plan,
    validation: proposal.validation,
    appliedResources: proposal.appliedResources,
    verification: proposal.verification,
  };
}

export function toSessionView(
  record: StoredSessionRecord,
  meta?: {
    modelUsed?: string;
    fallbackTriggered?: boolean;
    activeProposal?: StoredProposalRecord | null;
  }
): SessionView {
  const activeProposal = meta?.activeProposal ?? null;
  return {
    id: record.id,
    title: record.title,
    routerTarget: record.routerTarget,
    status: record.status,
    brief: record.brief,
    modelUsed: meta?.modelUsed,
    fallbackTriggered: meta?.fallbackTriggered,
    revisionCount: activeProposal?.revisionCount ?? record.revisionCount,
    activeRunKind: record.activeRunKind,
    activeProposal: toProposalView(activeProposal),
    answer: parseStoredAnswer(record.agentAnswer),
    clarify:
      activeProposal?.clarifyQa?.pending ?? record.clarifyQa?.pending,
    clarifyQa:
      activeProposal?.clarifyQa?.history ?? record.clarifyQa?.history,
    plan: activeProposal?.plan ?? record.plan,
    validation: activeProposal?.validation ?? record.validation,
    appliedResources:
      activeProposal?.appliedResources ?? record.appliedResources,
    verification: activeProposal?.verification ?? record.verification,
  };
}

function summarizeRouterFindings(
  profile: RouterProfile,
  facts: RouterFacts,
  validation: ValidationResult
): string[] {
  const findings: string[] = [];

  if (facts.ipAndDhcp?.wanType === "PRIVATE_NAT") {
    const wanAddr = facts.ipAndDhcp.addresses.find(
      (a) => a.interface === profile.wanInterface
    );
    findings.push(
      `WAN ${wanAddr ? wanAddr.address : profile.wanInterface} terdeteksi Double NAT (subnet rencana sudah dipastikan bebas bentrok).`
    );
  } else if (facts.ipAndDhcp?.wanType === "CGNAT") {
    findings.push(
      `WAN ${profile.wanInterface} berada di belakang CGNAT (akses remote langsung membutuhkan tunnel/IP publik).`
    );
  }

  if (validation.skippedStepCount > 0) {
    const skippedReasons = validation.stepPreviews
      .filter((s) => s.willSkip && s.skipReason)
      .map((s) => s.skipReason as string);
    for (const reason of skippedReasons) {
      findings.push(reason);
    }
  } else if (!profile.hasWifi) {
    findings.push(
      "Perangkat CHR tidak memiliki radio WiFi; konfigurasi fokus pada segmen bridge/Ethernet."
    );
  }

  return findings;
}

function summarizeHighRiskImpact(validation: ValidationResult): string | undefined {
  const highRiskSteps = validation.stepPreviews.filter(
    (s) => !s.willSkip && s.risk === "high"
  );
  if (highRiskSteps.length === 0) return undefined;
  const details = highRiskSteps
    .map((s) => s.humanSummary.replace(/\.$/, ""))
    .join("; ");
  return `Dampak ${highRiskSteps.length} langkah HIGH RISK: ${details}.`;
}

function toFriendlyOrchestratorError(err: unknown): {
  code: string;
  message: string;
  httpStatus?: number;
  attemptedModels?: string[];
} {
  if (err instanceof LlmExecutionError) {
    if (err.isQuotaExceeded) {
      return {
        code: "LLM_RATE_LIMIT",
        message:
          "Kuota Gemini API sedang penuh (termasuk model cadangan). Tunggu beberapa saat lalu coba lagi.",
        httpStatus: err.httpStatus,
        attemptedModels: err.attemptedModels,
      };
    }
    if (err.isOverloaded) {
      return {
        code: "LLM_OVERLOADED",
        message:
          "Layanan AI Gemini sedang padat sementara. Input Anda tetap aman — tunggu beberapa detik lalu klik Coba Lagi.",
        httpStatus: err.httpStatus,
        attemptedModels: err.attemptedModels,
      };
    }
    return {
      code: "AGENT_EXECUTION_ERROR",
      message:
        "Terjadi kendala saat memproses permintaan agen. Input Anda tetap aman — silakan coba lagi.",
      httpStatus: err.httpStatus,
      attemptedModels: err.attemptedModels,
    };
  }

  const raw = err instanceof Error ? err.message : "";
  const lower = raw.toLowerCase();
  const httpStatus = extractHttpStatus(err);

  if (
    httpStatus === 429 ||
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted")
  ) {
    return {
      code: "LLM_RATE_LIMIT",
      message:
        "Kuota Gemini API sedang penuh (termasuk model cadangan). Tunggu beberapa saat lalu coba lagi.",
      httpStatus,
    };
  }
  if (
    httpStatus === 503 ||
    httpStatus === 504 ||
    lower.includes("unavailable") ||
    lower.includes("deadline_exceeded") ||
    lower.includes("high demand")
  ) {
    return {
      code: "LLM_OVERLOADED",
      message:
        "Layanan AI Gemini sedang padat sementara. Input Anda tetap aman — tunggu beberapa detik lalu klik Coba Lagi.",
      httpStatus,
    };
  }
  if (lower.includes("api key") || lower.includes("gemini_api_key")) {
    return {
      code: "LLM_CONFIG_ERROR",
      message: "Konfigurasi GEMINI_API_KEY di server belum valid.",
      httpStatus,
    };
  }
  if (lower.includes("offline") || lower.includes("timeout")) {
    return {
      code: "ROUTER_UNREACHABLE",
      message:
        "Router target tidak dapat dijangkau saat inspeksi. Pastikan perangkat aktif lalu coba lagi.",
      httpStatus,
    };
  }
  return {
    code: "AGENT_EXECUTION_ERROR",
    message:
      "Terjadi kendala saat memproses permintaan agen. Input Anda tetap aman — silakan coba lagi.",
    httpStatus,
  };
}

async function emitDirectAnswer(params: {
  session: StoredSessionRecord;
  activeProposal: StoredProposalRecord | null;
  summary: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
  store: SessionStore;
  emit: SseEmitter;
  targetStatus?: StoredSessionRecord["status"];
}): Promise<StoredSessionRecord> {
  const answer: AnswerOutput = {
    type: "answer",
    summary: params.summary,
    findings: [],
    recommendations: [],
  };

  const nextStatus =
    params.targetStatus ??
    (params.activeProposal
      ? proposalStatusToSessionStatus(params.activeProposal.status)
      : "DONE");

  await params.store.appendMessage({
    sessionId: params.session.id,
    proposalId: params.activeProposal?.id ?? null,
    role: "assistant",
    kind: "answer",
    payload: { answer },
  });

  const updated = await params.store.updateSession(params.session.id, {
    status: nextStatus,
    agentAnswer: serializeAnswer(answer),
  });

  params.emit("answer_ready", {
    session: toSessionView(updated, {
      modelUsed: params.modelUsed,
      fallbackTriggered: params.fallbackTriggered,
      activeProposal: params.activeProposal,
    }),
    answer,
  });

  return updated;
}

async function runInspectPhase(params: {
  sessionId: string;
  brief: string;
  profile: RouterProfile;
  routerClient: RouterClient;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
  phaseMessage: string;
  proposalId?: string | null;
}): Promise<{
  facts: RouterFacts;
  fingerprint: string;
  toolCallsExecuted: number;
  modelUsed: string;
  fallbackTriggered: boolean;
}> {
  params.emit("phase_changed", {
    phase: "INSPECTING",
    message: params.phaseMessage,
  });

  const pendingAudits: Array<Promise<void>> = [];
  const completedTools: ToolCallLog[] = [];

  const toolRunner = createRouterReadToolRunner(params.routerClient, {
    onStart: (toolName, label) => {
      params.emit("tool_call_started", { toolName, label });
    },
    onDone: (result, label) => {
      const log: ToolCallLog = {
        toolName: result.toolName,
        label,
        summary: result.summary,
        durationMs: result.durationMs,
        status: result.status,
        warnings: result.warnings,
      };
      completedTools.push(log);
      params.emit("tool_call_done", log);
      pendingAudits.push(
        params.store.appendAuditLog({
          sessionId: params.sessionId,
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

  try {
    const inspectResult = await params.llmGateway.inspectWithTools(
      {
        brief: params.brief,
        routerLabel: params.profile.label,
        hasWifi: params.profile.hasWifi,
        protectedInterfaces: params.profile.protectedInterfaces,
      },
      toolRunner
    );

    await Promise.allSettled(pendingAudits);

    if (completedTools.length > 0) {
      await params.store.appendMessage({
        sessionId: params.sessionId,
        proposalId: params.proposalId ?? null,
        role: "assistant",
        kind: "tools",
        payload: { tools: completedTools },
      });
    }

    await params.store.appendAuditLog({
      sessionId: params.sessionId,
      phase: "INSPECT",
      toolName: "llm_inspect",
      modelUsed: inspectResult.modelUsed,
      fallbackTriggered: inspectResult.fallbackTriggered,
      summary: `Inspeksi selesai (${inspectResult.toolCallsExecuted} tool baca).`,
      status: "ok",
    });

    return {
      facts: inspectResult.facts,
      fingerprint: computeFactsFingerprint(inspectResult.facts),
      toolCallsExecuted: inspectResult.toolCallsExecuted,
      modelUsed: inspectResult.modelUsed,
      fallbackTriggered: inspectResult.fallbackTriggered,
    };
  } catch (err) {
    await Promise.allSettled(pendingAudits);
    throw err;
  }
}

async function validatePlanWithSelfCorrection(params: {
  sessionId: string;
  initialPlan: PlanOutput;
  initialModelUsed: string;
  initialFallbackTriggered: boolean;
  profile: RouterProfile;
  facts: RouterFacts;
  store: SessionStore;
  emit: SseEmitter;
  repairPlan: (
    errors: string[],
    latestPlan: PlanOutput
  ) => Promise<{
    plan: PlanOutput;
    modelUsed: string;
    fallbackTriggered: boolean;
  }>;
}): Promise<{
  plan: PlanOutput;
  validation: ValidationResult;
  modelUsed: string;
  fallbackTriggered: boolean;
  attemptsUsed: number;
}> {
  let currentPlan = params.initialPlan;
  let modelUsed = params.initialModelUsed;
  let fallbackTriggered = params.initialFallbackTriggered;

  await params.store.updateSession(params.sessionId, { status: "VALIDATING" });
  params.emit("phase_changed", {
    phase: "VALIDATING",
    message: "Memvalidasi keselamatan rencana...",
  });

  let validation = validatePlanDeterministically({
    rawPlan: currentPlan,
    profile: params.profile,
    facts: params.facts,
  });

  let attemptsUsed = 0;

  while (!validation.valid && attemptsUsed < MAX_SELF_CORRECTION_ATTEMPTS) {
    attemptsUsed++;
    await params.store.appendAuditLog({
      sessionId: params.sessionId,
      phase: "VALIDATE",
      toolName: "validator_self_correction",
      modelUsed,
      fallbackTriggered,
      summary: `Validator mendeteksi ${validation.errors.length} konflik (perbaikan otomatis ${attemptsUsed}/${MAX_SELF_CORRECTION_ATTEMPTS}).`,
      payload: { attempt: attemptsUsed, errors: validation.errors },
      status: "warning",
    });

    params.emit("self_correction", {
      attempt: attemptsUsed,
      maxAttempts: MAX_SELF_CORRECTION_ATTEMPTS,
      errors: validation.errors,
    });
    params.emit("phase_changed", {
      phase: "VALIDATING",
      message: `Memperbaiki konflik rencana otomatis (${attemptsUsed}/${MAX_SELF_CORRECTION_ATTEMPTS})...`,
    });

    try {
      const repaired = await params.repairPlan(validation.errors, currentPlan);
      currentPlan = repaired.plan;
      modelUsed = repaired.modelUsed;
      fallbackTriggered = fallbackTriggered || repaired.fallbackTriggered;

      validation = validatePlanDeterministically({
        rawPlan: currentPlan,
        profile: params.profile,
        facts: params.facts,
      });
    } catch (repairErr) {
      const errMsg =
        repairErr instanceof Error
          ? repairErr.message
          : "Output perbaikan rencana tidak sesuai skema.";
      validation = {
        ...validation,
        valid: false,
        errors: [errMsg],
      };
    }
  }

  await params.store.appendAuditLog({
    sessionId: params.sessionId,
    phase: "VALIDATE",
    toolName: "deterministic_validator",
    modelUsed,
    fallbackTriggered,
    summary: validation.valid
      ? `Validasi lulus (${validation.activeStepCount} langkah aktif, ${validation.skippedStepCount} dilewati, risiko: ${validation.highestRisk}).`
      : `Validasi gagal setelah ${attemptsUsed}x self-correction (${validation.errors.length} error).`,
    payload: {
      valid: validation.valid,
      highestRisk: validation.highestRisk,
      requiresSecondConfirm: validation.requiresSecondConfirm,
      errors: validation.errors,
    },
    status: validation.valid ? "ok" : "error",
  });

  return {
    plan: currentPlan,
    validation,
    modelUsed,
    fallbackTriggered,
    attemptsUsed,
  };
}

async function persistValidatedApprovalPlan(params: {
  session: StoredSessionRecord;
  profile: RouterProfile;
  goal: string;
  facts: RouterFacts;
  factsFingerprint: string;
  plan: PlanOutput;
  validation: ValidationResult;
  modelUsed: string;
  fallbackTriggered: boolean;
  store: SessionStore;
  emit: SseEmitter;
  existingProposal?: StoredProposalRecord | null;
  existingClarifyHistory?: ClarifyQaEntry[];
  isRevision: boolean;
}): Promise<StoredSessionRecord> {
  const {
    session,
    profile,
    goal,
    facts,
    factsFingerprint,
    plan,
    validation,
    modelUsed,
    fallbackTriggered,
    store,
    emit,
    existingProposal = null,
    existingClarifyHistory = [],
    isRevision,
  } = params;

  const expiresAt = new Date(Date.now() + PROPOSAL_APPROVAL_TTL_MS);

  const proposal = existingProposal
    ? await store.updateProposal(existingProposal.id, {
        status: "AWAIT_APPROVAL",
        version: isRevision
          ? existingProposal.version + 1
          : existingProposal.version,
        revisionCount: isRevision
          ? existingProposal.revisionCount + 1
          : existingProposal.revisionCount,
        plan,
        validation,
        routerFacts: facts,
        factsFingerprint,
        expiresAt,
        clarifyQa:
          existingClarifyHistory.length > 0
            ? { history: existingClarifyHistory }
            : existingProposal.clarifyQa,
      })
    : await store.createProposal({
        sessionId: session.id,
        routerTarget: profile.id,
        status: "AWAIT_APPROVAL",
        goal,
        plan,
        validation,
        routerFacts: facts,
        factsFingerprint,
        expiresAt,
        clarifyQa:
          existingClarifyHistory.length > 0
            ? { history: existingClarifyHistory }
            : null,
      });

  const routerFindings = summarizeRouterFindings(profile, facts, validation);
  const highRiskSummary = summarizeHighRiskImpact(validation);
  const proposalView = toProposalView(proposal)!;

  await store.appendMessage({
    sessionId: session.id,
    proposalId: proposal.id,
    role: "assistant",
    kind: "plan_summary",
    payload: {
      proposal: proposalView,
      plan,
      validation,
      routerFindings,
      highRiskSummary,
      isRevision,
    },
  });

  const updated = await store.updateSession(session.id, {
    status: "AWAIT_APPROVAL",
    activeProposalId: proposal.id,
    routerFacts: facts,
    plan,
    validation,
    revisionCount: proposal.revisionCount,
    clarifyQa:
      existingClarifyHistory.length > 0
        ? { history: existingClarifyHistory }
        : proposal.clarifyQa ?? session.clarifyQa,
  });

  emit("plan_ready", {
    session: toSessionView(updated, {
      modelUsed,
      fallbackTriggered,
      activeProposal: proposal,
    }),
    proposal: proposalView,
    plan,
    validation,
    routerFindings,
    highRiskSummary,
    isRevision,
  });

  return updated;
}

async function finalizeDecisionOutput(params: {
  session: StoredSessionRecord;
  profile: RouterProfile;
  goal: string;
  facts: RouterFacts;
  factsFingerprint: string;
  output: AgentOutput;
  decideModelUsed: string;
  decideFallbackTriggered: boolean;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
  existingProposal?: StoredProposalRecord | null;
  existingClarifyHistory?: ClarifyQaEntry[];
}): Promise<StoredSessionRecord> {
  const {
    session,
    profile,
    goal,
    facts,
    factsFingerprint,
    output,
    decideModelUsed,
    decideFallbackTriggered,
    llmGateway,
    store,
    emit,
    existingProposal = null,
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
          : `Agen menyusun rencana (${output.steps.length} langkah) menuju Validator.`,
    payload: { type: output.type },
    status: "ok",
  });

  if (output.type === "answer") {
    if (existingProposal && existingProposal.status === "CLARIFYING") {
      await store.updateProposal(existingProposal.id, { status: "DONE" });
    }
    await store.appendMessage({
      sessionId: session.id,
      proposalId: existingProposal?.id ?? null,
      role: "assistant",
      kind: "answer",
      payload: { answer: output },
    });
    const updated = await store.updateSession(session.id, {
      status: "DONE",
      agentAnswer: serializeAnswer(output),
      routerFacts: facts,
      clarifyQa:
        existingClarifyHistory.length > 0
          ? { history: existingClarifyHistory }
          : null,
    });
    emit("answer_ready", {
      session: toSessionView(updated, {
        modelUsed: decideModelUsed,
        fallbackTriggered: decideFallbackTriggered,
        activeProposal: null,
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

    const proposal = existingProposal
      ? await store.updateProposal(existingProposal.id, {
          status: "CLARIFYING",
          clarifyQa: nextClarify,
          clarifyRounds: existingProposal.clarifyRounds + 1,
          routerFacts: facts,
          factsFingerprint,
        })
      : await store.createProposal({
          sessionId: session.id,
          routerTarget: profile.id,
          status: "CLARIFYING",
          goal,
          clarifyQa: nextClarify,
          clarifyRounds: 1,
          routerFacts: facts,
          factsFingerprint,
        });

    await store.appendMessage({
      sessionId: session.id,
      proposalId: proposal.id,
      role: "assistant",
      kind: "clarify",
      payload: { clarify: output },
    });

    const updated = await store.updateSession(session.id, {
      status: "AWAIT_CLARIFY",
      activeProposalId: proposal.id,
      routerFacts: facts,
      clarifyQa: nextClarify,
    });
    emit("clarify_needed", {
      session: toSessionView(updated, {
        modelUsed: decideModelUsed,
        fallbackTriggered: decideFallbackTriggered,
        activeProposal: proposal,
      }),
      clarify: output,
    });
    return updated;
  }

  // Deterministic 9-rule Validator + bounded <=2x self-correction loop
  const validated = await validatePlanWithSelfCorrection({
    sessionId: session.id,
    initialPlan: output,
    initialModelUsed: decideModelUsed,
    initialFallbackTriggered: decideFallbackTriggered,
    profile,
    facts,
    store,
    emit,
    repairPlan: async (errors) => {
      const repaired = await llmGateway.decideOrPlan({
        brief: goal,
        routerLabel: profile.label,
        facts,
        clarifyQa:
          existingClarifyHistory.length > 0
            ? existingClarifyHistory
            : undefined,
        validationErrors: errors,
      });
      if (repaired.output.type !== "plan") {
        throw new Error(
          `Perbaikan rencana wajib mengembalikan type="plan", bukan "${repaired.output.type}".`
        );
      }
      return {
        plan: repaired.output,
        modelUsed: repaired.modelUsed,
        fallbackTriggered: repaired.fallbackTriggered,
      };
    },
  });

  if (!validated.validation.valid) {
    if (existingProposal) {
      await store.updateProposal(existingProposal.id, {
        status: "FAILED",
        validation: validated.validation,
      });
    } else {
      await store.createProposal({
        sessionId: session.id,
        routerTarget: profile.id,
        status: "FAILED",
        goal,
        plan: validated.plan,
        validation: validated.validation,
        routerFacts: facts,
        factsFingerprint,
      });
    }
    const updated = await store.updateSession(session.id, {
      status: "FAILED",
      activeProposalId: null,
      validation: validated.validation,
    });
    emit("error", {
      code: "VALIDATION_FAILED",
      message: `Rencana gagal melewati pemeriksaan keselamatan setelah ${MAX_SELF_CORRECTION_ATTEMPTS}x perbaikan otomatis: ${validated.validation.errors[0] ?? "Konflik konfigurasi terdeteksi."}`,
    });
    return updated;
  }

  return await persistValidatedApprovalPlan({
    session,
    profile,
    goal,
    facts,
    factsFingerprint,
    plan: validated.plan,
    validation: validated.validation,
    modelUsed: validated.modelUsed,
    fallbackTriggered: validated.fallbackTriggered,
    store,
    emit,
    existingProposal,
    existingClarifyHistory,
    isRevision: false,
  });
}

export async function runInspectAndDecide(params: {
  userId: string;
  profile: RouterProfile;
  brief: string;
  clientMessageId?: string;
  routerClient: RouterClient;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  const {
    userId,
    profile,
    brief,
    clientMessageId,
    routerClient,
    llmGateway,
    store,
    emit,
  } = params;

  const title = deriveSessionTitle(brief);
  const session = await store.createSession({
    userId,
    title,
    routerTarget: profile.id,
    brief,
    status: "CREATED",
  });

  const lease = await store.acquireRunLease(
    session.id,
    "READ",
    READ_RUN_LEASE_TTL_MS
  );

  await store.appendMessage({
    sessionId: session.id,
    role: "user",
    kind: "user",
    payload: { text: brief },
    clientMessageId: clientMessageId ?? null,
  });

  emit("session_created", {
    sessionId: session.id,
    status: "CREATED",
    title: session.title,
  });

  let currentPhase: AuditPhase = "ROUTE";

  try {
    // Layer 1: Deterministic Turn Router (0 LLM calls, 0 RouterOS calls)
    const deterministic = matchDeterministicTurnRoute(brief, {
      activeProposalStatus: null,
      routerLabel: profile.label,
    });

    if (deterministic && deterministic.directReply) {
      await store.appendAuditLog({
        sessionId: session.id,
        phase: "ROUTE",
        toolName: "turn_router_deterministic",
        summary: `Rute deterministik: ${deterministic.intent} (0 tool call, 0 LLM call).`,
        payload: { intent: deterministic.intent },
        status: "ok",
      });
      return await emitDirectAnswer({
        session,
        activeProposal: null,
        summary: deterministic.directReply,
        store,
        emit,
        targetStatus: "DONE",
      });
    }

    // Layer 2: Lightweight LLM classifier ONLY when message has no clear network keyword
    if (!hasStrongNetworkActionHint(brief)) {
      const classified = await llmGateway.classifyTurn({
        message: brief,
        routerLabel: profile.label,
        activeProposalStatus: null,
      });

      await store.appendAuditLog({
        sessionId: session.id,
        phase: "ROUTE",
        toolName: "turn_router_llm",
        modelUsed: classified.modelUsed,
        fallbackTriggered: classified.fallbackTriggered,
        summary: `Turn Router: ${classified.decision.intent}.`,
        payload: { intent: classified.decision.intent },
        status: "ok",
      });

      if (
        classified.decision.intent === "general_chat" &&
        classified.decision.directReply
      ) {
        return await emitDirectAnswer({
          session,
          activeProposal: null,
          summary: classified.decision.directReply,
          modelUsed: classified.modelUsed,
          fallbackTriggered: classified.fallbackTriggered,
          store,
          emit,
          targetStatus: "DONE",
        });
      }
    }

    currentPhase = "INSPECT";
    await store.updateSession(session.id, { status: "INSPECTING" });
    const inspected = await runInspectPhase({
      sessionId: session.id,
      brief,
      profile,
      routerClient,
      llmGateway,
      store,
      emit,
      phaseMessage: "Memeriksa kondisi router secara baca-saja...",
    });

    currentPhase = "PLAN";
    await store.updateSession(session.id, {
      status: "PLANNING",
      routerFacts: inspected.facts,
    });
    emit("phase_changed", {
      phase: "PLANNING",
      message: "Menganalisis fakta router...",
    });

    const decideResult = await llmGateway.decideOrPlan({
      brief,
      routerLabel: profile.label,
      facts: inspected.facts,
    });

    return await finalizeDecisionOutput({
      session,
      profile,
      goal: brief,
      facts: inspected.facts,
      factsFingerprint: inspected.fingerprint,
      output: decideResult.output,
      decideModelUsed: decideResult.modelUsed,
      decideFallbackTriggered: decideResult.fallbackTriggered,
      llmGateway,
      store,
      emit,
    });
  } catch (err) {
    const friendly = toFriendlyOrchestratorError(err);
    await store.updateSession(session.id, { status: "FAILED" });
    await store.appendAuditLog({
      sessionId: session.id,
      phase: currentPhase,
      toolName: "orchestrator_error",
      summary: friendly.message,
      payload: {
        code: friendly.code,
        ...(friendly.httpStatus !== undefined
          ? { httpStatus: friendly.httpStatus }
          : {}),
        ...(friendly.attemptedModels?.length
          ? { attemptedModels: friendly.attemptedModels }
          : {}),
      },
      status: "error",
    });
    emit("error", { code: friendly.code, message: friendly.message });
    return (await store.getSessionByIdForUser(session.id, userId)) ?? session;
  } finally {
    if (lease.acquired && lease.runId) {
      await store.releaseRunLease(session.id, lease.runId);
    }
  }
}

export async function runSessionTurn(params: {
  session: StoredSessionRecord;
  profile: RouterProfile;
  message: string;
  action?: "cancel_proposal";
  clientMessageId?: string;
  preResolvedRoute?: ResolvedTurnRoute;
  routerClient?: RouterClient;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  const {
    session,
    profile,
    message,
    action,
    clientMessageId,
    preResolvedRoute,
    routerClient,
    llmGateway,
    store,
    emit,
  } = params;

  const lease = await store.acquireRunLease(
    session.id,
    "READ",
    READ_RUN_LEASE_TTL_MS
  );
  if (!lease.acquired) {
    emit("error", {
      code: "SESSION_BUSY",
      message:
        lease.conflictingKind === "MUTATION"
          ? "Konfigurasi sedang diterapkan ke router. Tunggu hingga selesai sebelum mengirim pesan."
          : "Permintaan sebelumnya masih diproses. Tunggu sebentar lalu coba lagi.",
    });
    return session;
  }

  const previousStatus = session.status;
  let currentPhase: AuditPhase = "ROUTE";

  try {
    const activeProposal = await store.getActiveProposalForSession(session.id);

    if (
      activeProposal &&
      MUTATION_PROPOSAL_STATUSES.has(activeProposal.status)
    ) {
      emit("error", {
        code: "MUTATION_IN_PROGRESS",
        message:
          "Konfigurasi sedang berjalan di router. Tunggu proses selesai sebelum mengirim pesan baru.",
      });
      return session;
    }

    if (action !== "cancel_proposal") {
      await store.appendMessage({
        sessionId: session.id,
        proposalId: activeProposal?.id ?? null,
        role: "user",
        kind: "user",
        payload: { text: message },
        clientMessageId: clientMessageId ?? null,
      });
    }

    const activeStatus = activeProposal?.status ?? null;
    const resolvedRoute =
      preResolvedRoute ??
      (await resolveTurnRoute({
        message,
        action,
        routerLabel: profile.label,
        activeProposal,
        sessionFacts: session.routerFacts,
        llmGateway,
      }));

    const routedIntent: TurnIntent = resolvedRoute.intent;
    const directReply = resolvedRoute.directReply;
    const routeModelUsed = resolvedRoute.modelUsed;
    const routeFallbackTriggered = resolvedRoute.fallbackTriggered;

    if (resolvedRoute.layer === "deterministic") {
      await store.appendAuditLog({
        sessionId: session.id,
        phase: "ROUTE",
        toolName: "turn_router_deterministic",
        summary: `Rute deterministik: ${routedIntent} (0 tool call, 0 LLM call).`,
        payload: { intent: routedIntent, activeProposalStatus: activeStatus },
        status: "ok",
      });
    } else if (resolvedRoute.layer === "llm") {
      await store.appendAuditLog({
        sessionId: session.id,
        phase: "ROUTE",
        toolName: "turn_router_llm",
        modelUsed: routeModelUsed,
        fallbackTriggered: routeFallbackTriggered,
        summary: `Turn Router: ${routedIntent}.`,
        payload: { intent: routedIntent, activeProposalStatus: activeStatus },
        status: "ok",
      });
    }

    // === Branch 1: General chat / greeting / concept question (0 RouterOS calls; preserves active proposal!) ===
    if (routedIntent === "general_chat") {
      return await emitDirectAnswer({
        session,
        activeProposal,
        summary:
          directReply ??
          `Halo! RForge siap membantu pada ${profile.label}. Tulis kebutuhan jaringan atau pertanyaan tentang router Anda.`,
        modelUsed: routeModelUsed,
        fallbackTriggered: routeFallbackTriggered,
        store,
        emit,
      });
    }

    // === Branch 2: Cancel pending CLARIFYING / AWAIT_APPROVAL proposal ===
    if (routedIntent === "cancel_proposal") {
      if (
        activeProposal &&
        (activeProposal.status === "CLARIFYING" ||
          activeProposal.status === "AWAIT_APPROVAL")
      ) {
        const nextProposalStatus =
          activeProposal.status === "AWAIT_APPROVAL" ? "REJECTED" : "CANCELLED";
        await store.updateProposal(activeProposal.id, {
          status: nextProposalStatus,
        });
      }
      const updatedSession = await store.updateSession(session.id, {
        status: "DONE",
        activeProposalId: null,
        clarifyQa: null,
      });
      return await emitDirectAnswer({
        session: updatedSession,
        activeProposal: null,
        summary:
          directReply ??
          "Baik, rencana yang tertunda dibatalkan. Tidak ada perubahan yang diterapkan ke router.",
        modelUsed: routeModelUsed,
        fallbackTriggered: routeFallbackTriggered,
        store,
        emit,
        targetStatus: "DONE",
      });
    }

    // === Branch 3: Ask about pending plan (0 RouterOS calls; preserves AWAIT_APPROVAL!) ===
    if (
      routedIntent === "ask_about_plan" &&
      activeProposal?.status === "AWAIT_APPROVAL"
    ) {
      return await emitDirectAnswer({
        session,
        activeProposal,
        summary:
          directReply ??
          "Rencana konfigurasi masih siap ditinjau di panel kanan. Anda dapat meminta revisi atau klik tombol Approve & Apply / Tolak.",
        modelUsed: routeModelUsed,
        fallbackTriggered: routeFallbackTriggered,
        store,
        emit,
        targetStatus: "AWAIT_APPROVAL",
      });
    }

    // === Branch 4: Genuine clarify answer while CLARIFYING ===
    if (
      routedIntent === "clarify_answer" &&
      (activeProposal?.status === "CLARIFYING" ||
        session.status === "AWAIT_CLARIFY")
    ) {
      currentPhase = "PLAN";
      const existingHistory =
        activeProposal?.clarifyQa?.history ?? session.clarifyQa?.history ?? [];
      const pendingQuestions =
        activeProposal?.clarifyQa?.pending?.questions ??
        session.clarifyQa?.pending?.questions ??
        [];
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

      const facts: RouterFacts =
        activeProposal?.routerFacts ?? session.routerFacts ?? {};
      const fingerprint =
        activeProposal?.factsFingerprint ?? computeFactsFingerprint(facts);
      const goal = activeProposal?.goal ?? session.brief;

      const reachedClarifyCap =
        (activeProposal?.clarifyRounds ?? 1) >= MAX_CLARIFY_ROUNDS;

      const decideResult = await llmGateway.decideOrPlan({
        brief: reachedClarifyCap
          ? `${goal}\n\n[CATATAN SISTEM: Batas putaran klarifikasi tercapai. Gunakan rekomendasi default yang aman untuk detail yang belum disebutkan dan langsung susun rencana atau jawaban.]`
          : goal,
        routerLabel: profile.label,
        facts,
        clarifyQa: nextHistory,
      });

      return await finalizeDecisionOutput({
        session,
        profile,
        goal,
        facts,
        factsFingerprint: fingerprint,
        output: decideResult.output,
        decideModelUsed: decideResult.modelUsed,
        decideFallbackTriggered: decideResult.fallbackTriggered,
        llmGateway,
        store,
        emit,
        existingProposal: activeProposal,
        existingClarifyHistory: nextHistory,
      });
    }

    // === Branch 5: Canonical State Revision while AWAIT_APPROVAL ===
    if (
      routedIntent === "plan_revision" &&
      activeProposal?.status === "AWAIT_APPROVAL" &&
      activeProposal.plan
    ) {
      if (activeProposal.revisionCount >= MAX_CANONICAL_REVISIONS) {
        emit("error", {
          code: "REVISION_LIMIT_REACHED",
          message: `Batas maksimal ${MAX_CANONICAL_REVISIONS} revisi per rencana telah tercapai. Silakan Approve, Tolak, atau mulai sesi baru.`,
        });
        return session;
      }

      currentPhase = "REVISE";
      await store.updateSession(session.id, { status: "PLANNING" });
      emit("phase_changed", {
        phase: "PLANNING",
        message: "Merevisi rencana secara kanonis...",
      });

      const facts: RouterFacts =
        activeProposal.routerFacts ?? session.routerFacts ?? {};
      const fingerprint =
        activeProposal.factsFingerprint ?? computeFactsFingerprint(facts);

      const revised = await llmGateway.revisePlanCanonical({
        routerLabel: profile.label,
        facts,
        currentPlan: activeProposal.plan,
        instruction: message,
      });

      await store.appendAuditLog({
        sessionId: session.id,
        phase: "REVISE",
        toolName: "llm_revise_canonical",
        modelUsed: revised.modelUsed,
        fallbackTriggered: revised.fallbackTriggered,
        summary: `Revisi kanonis #${activeProposal.revisionCount + 1} (${revised.output.steps.length} langkah).`,
        payload: { instruction: message },
        status: "ok",
      });

      currentPhase = "VALIDATE";
      const validated = await validatePlanWithSelfCorrection({
        sessionId: session.id,
        initialPlan: revised.output,
        initialModelUsed: revised.modelUsed,
        initialFallbackTriggered: revised.fallbackTriggered,
        profile,
        facts,
        store,
        emit,
        repairPlan: async (errors, latestPlan) => {
          const repaired = await llmGateway.revisePlanCanonical({
            routerLabel: profile.label,
            facts,
            currentPlan: latestPlan,
            instruction: message,
            validationErrors: errors,
          });
          return {
            plan: repaired.output,
            modelUsed: repaired.modelUsed,
            fallbackTriggered: repaired.fallbackTriggered,
          };
        },
      });

      if (!validated.validation.valid) {
        // Forgiveness: preserve the previous valid plan in AWAIT_APPROVAL!
        const restored = await store.updateSession(session.id, {
          status: "AWAIT_APPROVAL",
        });
        emit("error", {
          code: "REVISION_VALIDATION_FAILED",
          message: `Revisi ditolak oleh pemeriksaan keselamatan: ${validated.validation.errors[0] ?? "Konflik terdeteksi."} Rencana sebelumnya tetap dipertahankan.`,
        });
        return restored;
      }

      return await persistValidatedApprovalPlan({
        session,
        profile,
        goal: activeProposal.goal,
        facts,
        factsFingerprint: fingerprint,
        plan: validated.plan,
        validation: validated.validation,
        modelUsed: validated.modelUsed,
        fallbackTriggered: validated.fallbackTriggered,
        store,
        emit,
        existingProposal: activeProposal,
        isRevision: true,
      });
    }

    // === Branch 6: Topic switch / new read-only diagnose / new config change ===
    if (
      activeProposal &&
      (activeProposal.status === "CLARIFYING" ||
        activeProposal.status === "AWAIT_APPROVAL")
    ) {
      await store.updateProposal(activeProposal.id, { status: "SUPERSEDED" });
      const noticeText =
        "Rencana sebelumnya dibatalkan otomatis karena Anda beralih ke permintaan baru.";
      await store.appendMessage({
        sessionId: session.id,
        proposalId: activeProposal.id,
        role: "system",
        kind: "system_notice",
        payload: { text: noticeText },
      });
      emit("system_notice", { text: noticeText });
    }

    if (!routerClient) {
      throw new Error(
        "RouterClient diperlukan untuk menjalankan inspeksi pada topik baru."
      );
    }

    currentPhase = "INSPECT";
    await store.updateSession(session.id, {
      status: "INSPECTING",
      activeProposalId: null,
      clarifyQa: null,
    });

    const inspected = await runInspectPhase({
      sessionId: session.id,
      brief: message,
      profile,
      routerClient,
      llmGateway,
      store,
      emit,
      phaseMessage: "Memeriksa kondisi router untuk permintaan baru...",
    });

    currentPhase = "PLAN";
    await store.updateSession(session.id, {
      status: "PLANNING",
      routerFacts: inspected.facts,
    });
    emit("phase_changed", {
      phase: "PLANNING",
      message: "Menganalisis fakta router...",
    });

    const decideResult = await llmGateway.decideOrPlan({
      brief: message,
      routerLabel: profile.label,
      facts: inspected.facts,
    });

    return await finalizeDecisionOutput({
      session,
      profile,
      goal: message,
      facts: inspected.facts,
      factsFingerprint: inspected.fingerprint,
      output: decideResult.output,
      decideModelUsed: decideResult.modelUsed,
      decideFallbackTriggered: decideResult.fallbackTriggered,
      llmGateway,
      store,
      emit,
    });
  } catch (err) {
    const friendly = toFriendlyOrchestratorError(err);
    await store.updateSession(session.id, { status: previousStatus });
    await store.appendAuditLog({
      sessionId: session.id,
      phase: currentPhase,
      toolName: "turn_error",
      summary: friendly.message,
      payload: {
        code: friendly.code,
        ...(friendly.httpStatus !== undefined
          ? { httpStatus: friendly.httpStatus }
          : {}),
        ...(friendly.attemptedModels?.length
          ? { attemptedModels: friendly.attemptedModels }
          : {}),
      },
      status: "error",
    });
    emit("error", { code: friendly.code, message: friendly.message });
    return (
      (await store.getSessionByIdForUser(session.id, session.userId)) ?? session
    );
  } finally {
    if (lease.acquired && lease.runId) {
      await store.releaseRunLease(session.id, lease.runId);
    }
  }
}

export async function runRejectProposal(params: {
  session: StoredSessionRecord;
  store: SessionStore;
}): Promise<
  | {
      ok: true;
      session: SessionView;
      proposal: ChangeProposalView;
      noticeText: string;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const activeProposal = await params.store.getActiveProposalForSession(
    params.session.id
  );

  if (!activeProposal || activeProposal.status !== "AWAIT_APPROVAL") {
    return {
      ok: false,
      statusCode: 409,
      error: "Tidak ada rencana yang sedang menunggu persetujuan pada sesi ini.",
    };
  }

  const rejectedProposal = await params.store.updateProposal(
    activeProposal.id,
    { status: "REJECTED" }
  );

  const noticeText =
    "Rencana konfigurasi ditolak oleh teknisi. Tidak ada perubahan yang diterapkan ke router.";

  await params.store.appendMessage({
    sessionId: params.session.id,
    proposalId: rejectedProposal.id,
    role: "system",
    kind: "system_notice",
    payload: { text: noticeText },
  });

  await params.store.appendAuditLog({
    sessionId: params.session.id,
    phase: "APPROVE",
    toolName: "reject_proposal",
    summary: noticeText,
    payload: {
      proposalId: rejectedProposal.id,
      version: rejectedProposal.version,
    },
    status: "ok",
  });

  const updatedSession = await params.store.updateSession(params.session.id, {
    status: "REJECTED",
    activeProposalId: null,
  });

  return {
    ok: true,
    session: toSessionView(updatedSession, { activeProposal: null }),
    proposal: toProposalView(rejectedProposal)!,
    noticeText,
  };
}

/**
 * Backward-compatible wrapper for clarify replies (delegates to unified runSessionTurn).
 */
export async function runClarifyReply(params: {
  session: StoredSessionRecord;
  profileLabel: string;
  profile?: RouterProfile;
  message: string;
  action?: "cancel_proposal";
  routerClient?: RouterClient;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  const fallbackProfile: RouterProfile = params.profile ?? {
    id: params.session.routerTarget,
    label: params.profileLabel,
    host: "",
    port: 443,
    username: "",
    password: "",
    tlsInsecure: true,
    wanInterface: "ether1",
    protectedInterfaces: ["ether1", "ether2", "lo"],
    hasWifi: false,
    isSandbox: true,
  };

  return runSessionTurn({
    session: params.session,
    profile: fallbackProfile,
    message: params.message,
    action: params.action,
    routerClient: params.routerClient,
    llmGateway: params.llmGateway,
    store: params.store,
    emit: params.emit,
  });
}

/**
 * Backward-compatible wrapper for follow-up turns (delegates to unified runSessionTurn).
 */
export async function runFollowUpTurn(params: {
  session: StoredSessionRecord;
  profile: RouterProfile;
  message: string;
  routerClient: RouterClient;
  llmGateway: LlmGateway;
  store: SessionStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  return runSessionTurn(params);
}
