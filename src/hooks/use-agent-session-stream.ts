"use client";

import * as React from "react";
import type { AgentSessionStatus, RouterTargetId } from "@/db/schema";
import type {
  AnswerOutput,
  AppliedResourceRecord,
  ApplyStepProgress,
  ChangeProposalView,
  ClarifyOutput,
  PlanOutput,
  RollbackReport,
  RollbackStepResult,
  SessionView,
  SseEventPayloadMap,
  ToolCallLog,
  ValidationResult,
  VerificationReport,
} from "@/lib/agent/schemas";
import { extractSseMessages } from "@/lib/agent/sse";

export interface ActiveToolProgress {
  toolName: string;
  label: string;
  status: "running" | "ok" | "warning" | "error";
  summary?: string;
  durationMs?: number;
  warnings?: string[];
}

export interface CompletedProposalSnapshot {
  proposalId: string;
  status: "DONE" | "DONE_WITH_WARNING";
  plan: PlanOutput | null;
  validation: ValidationResult | null;
  verification: VerificationReport | null;
  appliedAt: string;
}

export type FeedEntry =
  | { id: string; kind: "user"; text: string }
  | {
      id: string;
      kind: "tools";
      tools: ActiveToolProgress[];
      isRunning: boolean;
      phaseMessage: string;
      validationNote?: string;
    }
  | { id: string; kind: "system_notice"; text: string }
  | { id: string; kind: "answer"; answer: AnswerOutput }
  | { id: string; kind: "clarify"; clarify: ClarifyOutput }
  | {
      id: string;
      kind: "plan";
      proposal: ChangeProposalView;
      plan: PlanOutput;
      validation: ValidationResult;
      routerFindings: string[];
      highRiskSummary?: string;
      isRevision?: boolean;
    }
  | {
      id: string;
      kind: "apply_result";
      proposalId?: string;
      status: AgentSessionStatus;
      summaryText: string;
      appliedSteps: ApplyStepProgress[];
      verification: VerificationReport | null;
      rollback: RollbackReport | null;
    };

export interface AgentStreamState {
  sessionId: string | null;
  sessionTitle: string | null;
  status: AgentSessionStatus | null;
  previousStatusBeforeRequest: AgentSessionStatus | null;
  isReadOnlyAnswer: boolean;
  isStreaming: boolean;
  pendingMutationAction: "retest" | "rollback" | null;
  phaseMessage: string | null;
  modelUsed: string | null;
  fallbackTriggered: boolean;
  revisionCount: number;
  activeProposal: ChangeProposalView | null;
  activePlan: PlanOutput | null;
  activeValidation: ValidationResult | null;
  appliedSteps: ApplyStepProgress[];
  rollbackSteps: RollbackStepResult[];
  activeVerification: VerificationReport | null;
  activeRollback: RollbackReport | null;
  completedProposals: CompletedProposalSnapshot[];
  approvalInlineError: string | null;
  feed: FeedEntry[];
  error: { code: string; message: string } | null;
  lastFailedAction:
    | { kind: "start"; routerTarget: RouterTargetId; brief: string }
    | { kind: "reply"; message: string }
    | { kind: "reject" }
    | { kind: "retest" }
    | { kind: "rollback" }
    | null;
}

const INITIAL_STATE: AgentStreamState = {
  sessionId: null,
  sessionTitle: null,
  status: null,
  previousStatusBeforeRequest: null,
  isReadOnlyAnswer: false,
  isStreaming: false,
  pendingMutationAction: null,
  phaseMessage: null,
  modelUsed: null,
  fallbackTriggered: false,
  revisionCount: 0,
  activeProposal: null,
  activePlan: null,
  activeValidation: null,
  appliedSteps: [],
  rollbackSteps: [],
  activeVerification: null,
  activeRollback: null,
  completedProposals: [],
  approvalInlineError: null,
  feed: [],
  error: null,
  lastFailedAction: null,
};

type SseAction =
  | {
      type: "SSE_EVENT";
      event: "session_created";
      payload: SseEventPayloadMap["session_created"];
    }
  | {
      type: "SSE_EVENT";
      event: "phase_changed";
      payload: SseEventPayloadMap["phase_changed"];
    }
  | {
      type: "SSE_EVENT";
      event: "tool_call_started";
      payload: SseEventPayloadMap["tool_call_started"];
    }
  | {
      type: "SSE_EVENT";
      event: "tool_call_done";
      payload: ToolCallLog;
    }
  | {
      type: "SSE_EVENT";
      event: "self_correction";
      payload: SseEventPayloadMap["self_correction"];
    }
  | {
      type: "SSE_EVENT";
      event: "system_notice";
      payload: SseEventPayloadMap["system_notice"];
    }
  | {
      type: "SSE_EVENT";
      event: "answer_ready";
      payload: SseEventPayloadMap["answer_ready"];
    }
  | {
      type: "SSE_EVENT";
      event: "clarify_needed";
      payload: SseEventPayloadMap["clarify_needed"];
    }
  | {
      type: "SSE_EVENT";
      event: "plan_ready";
      payload: SseEventPayloadMap["plan_ready"];
    }
  | {
      type: "SSE_EVENT";
      event: "step_applied";
      payload: SseEventPayloadMap["step_applied"];
    }
  | {
      type: "SSE_EVENT";
      event: "rollback_started";
      payload: SseEventPayloadMap["rollback_started"];
    }
  | {
      type: "SSE_EVENT";
      event: "rollback_step";
      payload: SseEventPayloadMap["rollback_step"];
    }
  | {
      type: "SSE_EVENT";
      event: "session_finished";
      payload: SseEventPayloadMap["session_finished"];
      receivedAt?: string;
      fallbackId?: string;
    };

type Action =
  | { type: "RESET" }
  | { type: "HYDRATE_SESSION"; state: AgentStreamState }
  | { type: "RENAME_ACTIVE_SESSION"; title: string }
  | {
      type: "START_REQUEST";
      userText?: string;
      includeToolsPlaceholder: boolean;
    }
  | { type: "START_APPROVE" }
  | {
      type: "START_MUTATION_ACTION";
      action: "retest" | "rollback";
      phaseMessage: string;
    }
  | { type: "START_REJECT" }
  | SseAction
  | {
      type: "APPROVE_INLINE_ERROR";
      code: string;
      message: string;
      stale?: boolean;
    }
  | {
      type: "RETEST_COMPLETED";
      session: SessionView;
      proposal?: ChangeProposalView | null;
      verification: VerificationReport;
    }
  | {
      type: "MANUAL_ROLLBACK_COMPLETED";
      session: SessionView;
      proposal?: ChangeProposalView | null;
      rollback: RollbackReport;
      summaryText: string;
    }
  | {
      type: "PROPOSAL_REJECTED";
      session: SessionView;
      noticeText: string;
    }
  | {
      type: "STREAM_ERROR";
      code: string;
      message: string;
      failedAction: NonNullable<AgentStreamState["lastFailedAction"]>;
      rollbackOptimisticTurn: boolean;
    }
  | { type: "STREAM_END" };

function nextId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function updateLatestToolsEntry(
  feed: FeedEntry[],
  updater: (
    entry: Extract<FeedEntry, { kind: "tools" }>
  ) => Extract<FeedEntry, { kind: "tools" }>
): FeedEntry[] {
  const copy = [...feed];
  for (let i = copy.length - 1; i >= 0; i--) {
    if (copy[i].kind === "tools") {
      copy[i] = updater(copy[i] as Extract<FeedEntry, { kind: "tools" }>);
      return copy;
    }
  }
  return copy;
}

function finalizePendingToolsEntries(feed: FeedEntry[]): FeedEntry[] {
  const result: FeedEntry[] = [];
  for (let i = 0; i < feed.length; i++) {
    const entry = feed[i];
    if (entry.kind === "tools" && entry.isRunning) {
      // Prune empty tools placeholder when 0 RouterOS tools ran (e.g. deterministic greeting/cancel)
      if (entry.tools.length === 0) {
        continue;
      }
      result.push({ ...entry, isRunning: false });
      continue;
    }
    result.push(entry);
  }
  return result;
}

function ensureLatestRunningToolsEntry(
  feed: FeedEntry[],
  updater: (
    entry: Extract<FeedEntry, { kind: "tools" }>
  ) => Extract<FeedEntry, { kind: "tools" }>
): FeedEntry[] {
  const copy = [...feed];
  for (let i = copy.length - 1; i >= 0; i--) {
    if (copy[i].kind === "tools" && (copy[i] as Extract<FeedEntry, { kind: "tools" }>).isRunning) {
      copy[i] = updater(copy[i] as Extract<FeedEntry, { kind: "tools" }>);
      return copy;
    }
    if (copy[i].kind === "user" || copy[i].kind === "answer" || copy[i].kind === "clarify") {
      break;
    }
  }
  const fresh: Extract<FeedEntry, { kind: "tools" }> = updater({
    id: nextId("tools"),
    kind: "tools",
    tools: [],
    isRunning: true,
    phaseMessage: "Memeriksa router...",
  });
  copy.push(fresh);
  return copy;
}

function applyTerminalSessionUpdate(
  state: AgentStreamState,
  session: SessionView,
  isReadOnlyAnswer: boolean,
  newEntry: FeedEntry
): AgentStreamState {
  const finishedFeed = finalizePendingToolsEntries(state.feed);
  return {
    ...state,
    sessionId: session.id,
    sessionTitle: session.title,
    status: session.status,
    previousStatusBeforeRequest: null,
    isReadOnlyAnswer:
      isReadOnlyAnswer &&
      session.status === "DONE" &&
      !session.activeProposal &&
      state.completedProposals.length === 0,
    isStreaming: false,
    phaseMessage: null,
    modelUsed: session.modelUsed ?? state.modelUsed,
    fallbackTriggered: session.fallbackTriggered ?? false,
    revisionCount: session.revisionCount ?? state.revisionCount,
    activeProposal:
      session.activeProposal !== undefined
        ? session.activeProposal
        : state.activeProposal,
    error: null,
    lastFailedAction: null,
    feed: [...finishedFeed, newEntry],
  };
}

function rollbackPendingTurn(feed: FeedEntry[]): FeedEntry[] {
  let trimmed = [...feed];
  if (trimmed.length > 0 && trimmed[trimmed.length - 1].kind === "tools") {
    trimmed = trimmed.slice(0, -1);
  }
  if (trimmed.length > 0 && trimmed[trimmed.length - 1].kind === "user") {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed;
}

interface HydratedSessionMessage {
  id: string;
  role: string;
  kind: string;
  payload: Record<string, unknown>;
  proposalId: string | null;
  createdAt: string;
}

interface HydratedProposalView extends ChangeProposalView {
  createdAt?: string;
  updatedAt?: string;
}

interface HydratedSessionResponse {
  session: SessionView & {
    messages: HydratedSessionMessage[];
  };
  proposals: HydratedProposalView[];
}

function buildAppliedStepsFromResources(
  resources: AppliedResourceRecord[],
  expectedTotal?: number
): ApplyStepProgress[] {
  const total = Math.max(resources.length, expectedTotal ?? resources.length);
  return resources.map((r, idx) => ({
    stepId: r.stepId,
    index: idx + 1,
    total,
    status: "applied",
    label: r.label,
    detail: r.label,
  }));
}

function defaultPhaseMessageForStatus(
  status: AgentSessionStatus
): string | null {
  if (status === "APPLYING") return "Menerapkan konfigurasi ke router...";
  if (status === "VERIFYING")
    return "Memverifikasi pengaturan & koneksi internet...";
  if (status === "ROLLING_BACK")
    return "Membatalkan perubahan secara terurut...";
  if (status === "INSPECTING") return "Memeriksa router...";
  if (status === "PLANNING") return "Menyusun rencana...";
  if (status === "VALIDATING") return "Memvalidasi rencana...";
  return null;
}

function buildHydratedState(
  payload: HydratedSessionResponse
): AgentStreamState {
  const { session, proposals } = payload;
  const feed: FeedEntry[] = [];
  let latestRollback: RollbackReport | null = null;
  let latestRollbackProposalId: string | null = null;

  for (const msg of session.messages) {
    const p = msg.payload ?? {};
    if (msg.kind === "user") {
      feed.push({
        id: msg.id,
        kind: "user",
        text: typeof p.text === "string" ? p.text : "",
      });
    } else if (msg.kind === "tools") {
      const tools = Array.isArray(p.tools)
        ? (p.tools as ActiveToolProgress[])
        : [];
      if (tools.length > 0) {
        feed.push({
          id: msg.id,
          kind: "tools",
          tools,
          isRunning: false,
          phaseMessage: "Pemeriksaan router selesai",
        });
      }
    } else if (msg.kind === "answer" && p.answer) {
      feed.push({
        id: msg.id,
        kind: "answer",
        answer: p.answer as AnswerOutput,
      });
    } else if (msg.kind === "clarify" && p.clarify) {
      feed.push({
        id: msg.id,
        kind: "clarify",
        clarify: p.clarify as ClarifyOutput,
      });
    } else if (
      msg.kind === "plan_summary" &&
      p.proposal &&
      p.plan &&
      p.validation
    ) {
      feed.push({
        id: msg.id,
        kind: "plan",
        proposal: p.proposal as ChangeProposalView,
        plan: p.plan as PlanOutput,
        validation: p.validation as ValidationResult,
        routerFindings: Array.isArray(p.routerFindings)
          ? (p.routerFindings as string[])
          : [],
        highRiskSummary:
          typeof p.highRiskSummary === "string" ? p.highRiskSummary : undefined,
        isRevision: Boolean(p.isRevision),
      });
    } else if (msg.kind === "system_notice") {
      const text = typeof p.text === "string" ? p.text : "";
      const verification = p.verification as VerificationReport | undefined;
      const rollback = p.rollback as RollbackReport | undefined;

      if (rollback) {
        latestRollback = rollback;
        latestRollbackProposalId = msg.proposalId;
      }

      if (verification) {
        feed.push({
          id: msg.id,
          kind: "apply_result",
          proposalId: msg.proposalId ?? undefined,
          status:
            verification.overall === "pass" ? "DONE" : "DONE_WITH_WARNING",
          summaryText: text,
          appliedSteps: [],
          verification,
          rollback: null,
        });
      } else if (rollback && rollback.triggeredBy !== "manual") {
        feed.push({
          id: msg.id,
          kind: "apply_result",
          proposalId: msg.proposalId ?? undefined,
          status: rollback.completed ? "ROLLED_BACK" : "FAILED",
          summaryText: text,
          appliedSteps: [],
          verification: null,
          rollback,
        });
      } else if (text) {
        feed.push({
          id: msg.id,
          kind: "system_notice",
          text,
        });
      }
    }
  }

  const latestProposal =
    session.activeProposal ??
    (proposals.length > 0 ? proposals[proposals.length - 1] : null);

  const showProposalArtifacts = Boolean(
    latestProposal &&
      session.status !== "REJECTED" &&
      session.status !== "CANCELLED" &&
      session.status !== "STALE"
  );

  const isRolledBackOrFailed =
    session.status === "ROLLED_BACK" || session.status === "FAILED";

  const activeVerification =
    showProposalArtifacts && !isRolledBackOrFailed
      ? latestProposal?.verification ?? null
      : null;

  const activeRollback =
    isRolledBackOrFailed &&
    latestRollback &&
    (!latestProposal ||
      !latestRollbackProposalId ||
      latestRollbackProposalId === latestProposal.id)
      ? latestRollback
      : null;

  const appliedSteps =
    showProposalArtifacts && latestProposal?.appliedResources?.length
      ? buildAppliedStepsFromResources(
          latestProposal.appliedResources,
          latestProposal.validation?.activeStepCount
        )
      : [];

  const completedProposals: CompletedProposalSnapshot[] = proposals
    .filter(
      (
        p
      ): p is HydratedProposalView & { status: "DONE" | "DONE_WITH_WARNING" } =>
        p.status === "DONE" || p.status === "DONE_WITH_WARNING"
    )
    .map((p) => ({
      proposalId: p.id,
      status: p.status,
      plan: p.plan ?? null,
      validation: p.validation ?? null,
      verification: p.verification ?? null,
      appliedAt:
        p.verification?.checkedAt ??
        p.updatedAt ??
        p.createdAt ??
        new Date().toISOString(),
    }));

  const isReadOnlyAnswer =
    session.status === "DONE" &&
    !session.activeProposal &&
    !activeVerification &&
    completedProposals.length === 0 &&
    feed.some((entry) => entry.kind === "answer");

  return {
    ...INITIAL_STATE,
    sessionId: session.id,
    sessionTitle: session.title,
    status: session.status,
    isReadOnlyAnswer,
    isStreaming: false,
    pendingMutationAction: null,
    phaseMessage: defaultPhaseMessageForStatus(session.status),
    modelUsed: session.modelUsed ?? null,
    fallbackTriggered: session.fallbackTriggered ?? false,
    revisionCount:
      latestProposal?.revisionCount ?? session.revisionCount ?? 0,
    activeProposal: showProposalArtifacts ? latestProposal : null,
    activePlan: showProposalArtifacts ? latestProposal?.plan ?? null : null,
    activeValidation: showProposalArtifacts
      ? latestProposal?.validation ?? null
      : null,
    appliedSteps,
    rollbackSteps: activeRollback?.steps ?? [],
    activeVerification,
    activeRollback,
    completedProposals,
    feed,
  };
}

function resolveTargetProposalId(
  state: AgentStreamState,
  explicitProposalId?: string | null
): string | undefined {
  return (
    explicitProposalId ??
    state.activeProposal?.id ??
    state.completedProposals[state.completedProposals.length - 1]?.proposalId
  );
}

function reducer(state: AgentStreamState, action: Action): AgentStreamState {
  switch (action.type) {
    case "RESET":
      return INITIAL_STATE;

    case "HYDRATE_SESSION":
      return action.state;

    case "RENAME_ACTIVE_SESSION":
      return {
        ...state,
        sessionTitle: action.title,
      };

    case "START_REQUEST": {
      const nextFeed: FeedEntry[] = [...state.feed];
      if (action.userText) {
        nextFeed.push({
          id: nextId("usr"),
          kind: "user",
          text: action.userText,
        });
      }
      if (action.includeToolsPlaceholder) {
        nextFeed.push({
          id: nextId("tools"),
          kind: "tools",
          tools: [],
          isRunning: true,
          phaseMessage: "Memeriksa router...",
        });
      }
      return {
        ...state,
        previousStatusBeforeRequest: state.status,
        isStreaming: true,
        status: action.includeToolsPlaceholder ? "INSPECTING" : "PLANNING",
        phaseMessage: action.includeToolsPlaceholder
          ? "Memeriksa router..."
          : "Memproses pesan...",
        error: null,
        lastFailedAction: null,
        feed: nextFeed,
      };
    }

    case "START_APPROVE":
      return {
        ...state,
        previousStatusBeforeRequest: state.status,
        isStreaming: true,
        status: "APPLYING",
        phaseMessage: "Menerapkan konfigurasi ke router...",
        appliedSteps: [],
        rollbackSteps: [],
        activeVerification: null,
        activeRollback: null,
        approvalInlineError: null,
        error: null,
        lastFailedAction: null,
      };

    case "START_MUTATION_ACTION":
      return {
        ...state,
        previousStatusBeforeRequest: state.status,
        isStreaming: true,
        pendingMutationAction: action.action,
        phaseMessage: action.phaseMessage,
        error: null,
      };

    case "START_REJECT":
      return {
        ...state,
        previousStatusBeforeRequest: state.status,
        isStreaming: true,
        phaseMessage: "Menolak rencana...",
        approvalInlineError: null,
        error: null,
        lastFailedAction: null,
      };

    case "SSE_EVENT": {
      switch (action.event) {
        case "session_created":
          return {
            ...state,
            sessionId: action.payload.sessionId,
            sessionTitle: action.payload.title,
            status: action.payload.status,
          };

        case "phase_changed":
          return {
            ...state,
            status: action.payload.phase,
            phaseMessage: action.payload.message,
            feed: updateLatestToolsEntry(state.feed, (entry) => ({
              ...entry,
              phaseMessage: action.payload.message,
            })),
          };

        case "tool_call_started":
          return {
            ...state,
            feed: ensureLatestRunningToolsEntry(state.feed, (entry) => ({
              ...entry,
              isRunning: true,
              tools: [
                ...entry.tools,
                {
                  toolName: action.payload.toolName,
                  label: action.payload.label,
                  status: "running",
                },
              ],
            })),
          };

        case "tool_call_done":
          return {
            ...state,
            feed: ensureLatestRunningToolsEntry(state.feed, (entry) => {
              const idx = entry.tools.findIndex(
                (t) =>
                  t.toolName === action.payload.toolName &&
                  t.status === "running"
              );
              const completed: ActiveToolProgress = {
                toolName: action.payload.toolName,
                label: action.payload.label,
                status: action.payload.status,
                summary: action.payload.summary,
                durationMs: action.payload.durationMs,
                warnings: action.payload.warnings,
              };
              const tools = [...entry.tools];
              if (idx >= 0) {
                tools[idx] = completed;
              } else {
                tools.push(completed);
              }
              return { ...entry, tools };
            }),
          };

        case "self_correction":
          return {
            ...state,
            status: "VALIDATING",
            phaseMessage: `Memperbaiki konflik rencana otomatis (${action.payload.attempt}/${action.payload.maxAttempts})...`,
            feed: updateLatestToolsEntry(state.feed, (entry) => ({
              ...entry,
              phaseMessage: `Perbaikan otomatis ${action.payload.attempt}/${action.payload.maxAttempts}...`,
            })),
          };

        case "system_notice":
          return {
            ...state,
            feed: [
              ...finalizePendingToolsEntries(state.feed),
              {
                id: nextId("sys"),
                kind: "system_notice",
                text: action.payload.text,
              },
            ],
          };

        case "answer_ready": {
          const next = applyTerminalSessionUpdate(
            state,
            action.payload.session,
            true,
            {
              id: nextId("ans"),
              kind: "answer",
              answer: action.payload.answer,
            }
          );
          // Clear draft plan artifacts when proposal was cancelled/absent,
          // while preserving verified config artifacts on read-only follow-up questions
          if (!action.payload.session.activeProposal && !state.activeVerification) {
            return {
              ...next,
              activeProposal: null,
              activePlan: null,
              activeValidation: null,
            };
          }
          return next;
        }

        case "clarify_needed":
          return applyTerminalSessionUpdate(
            state,
            action.payload.session,
            false,
            {
              id: nextId("clr"),
              kind: "clarify",
              clarify: action.payload.clarify,
            }
          );

        case "plan_ready": {
          const annotatedFeed = updateLatestToolsEntry(state.feed, (entry) => ({
            ...entry,
            validationNote: "0 konflik",
          }));
          const next = applyTerminalSessionUpdate(
            { ...state, feed: annotatedFeed },
            action.payload.session,
            false,
            {
              id: nextId("pln"),
              kind: "plan",
              proposal: action.payload.proposal,
              plan: action.payload.plan,
              validation: action.payload.validation,
              routerFindings: action.payload.routerFindings,
              highRiskSummary: action.payload.highRiskSummary,
              isRevision: action.payload.isRevision,
            }
          );
          return {
            ...next,
            revisionCount: action.payload.proposal.revisionCount,
            activeProposal: action.payload.proposal,
            activePlan: action.payload.plan,
            activeValidation: action.payload.validation,
            // Clear any previous proposal's apply/verify/rollback data so Right Pane switches cleanly to Plan & Diff
            appliedSteps: [],
            rollbackSteps: [],
            activeVerification: null,
            activeRollback: null,
            approvalInlineError: null,
          };
        }

        case "step_applied":
          return {
            ...state,
            appliedSteps: [...state.appliedSteps, action.payload],
          };

        case "rollback_started":
          return {
            ...state,
            status: "ROLLING_BACK",
            phaseMessage: "Membatalkan perubahan secara terurut...",
            rollbackSteps: [],
          };

        case "rollback_step":
          return {
            ...state,
            rollbackSteps: [...state.rollbackSteps, action.payload],
          };

        case "session_finished": {
          const { status, session, proposal, verification, rollback, summaryText } =
            action.payload;
          const resolvedProposalId =
            proposal?.id ??
            state.activeProposal?.id ??
            action.fallbackId ??
            `bast-${state.completedProposals.length + 1}`;
          let nextCompleted = state.completedProposals;
          if (status === "DONE" || status === "DONE_WITH_WARNING") {
            const snapshot: CompletedProposalSnapshot = {
              proposalId: resolvedProposalId,
              status,
              plan: proposal?.plan ?? state.activePlan,
              validation: proposal?.validation ?? state.activeValidation,
              verification: verification ?? null,
              appliedAt:
                verification?.checkedAt ?? action.receivedAt ?? "",
            };
            const existingIdx = nextCompleted.findIndex(
              (c) => c.proposalId === snapshot.proposalId
            );
            nextCompleted =
              existingIdx >= 0
                ? nextCompleted.map((c, idx) =>
                    idx === existingIdx ? snapshot : c
                  )
                : [...nextCompleted, snapshot];
          }
          return {
            ...state,
            status,
            previousStatusBeforeRequest: null,
            // Keep StatusChip visible as "Terverifikasi" for verified config applies!
            isReadOnlyAnswer: false,
            isStreaming: false,
            pendingMutationAction: null,
            phaseMessage: null,
            activeProposal: proposal ?? null,
            activeVerification: verification ?? null,
            activeRollback: rollback ?? null,
            completedProposals: nextCompleted,
            approvalInlineError: null,
            error: null,
            lastFailedAction: null,
            feed: [
              ...finalizePendingToolsEntries(state.feed),
              {
                id: nextId("apply"),
                kind: "apply_result",
                proposalId: resolvedProposalId,
                status,
                summaryText,
                appliedSteps: state.appliedSteps,
                verification: verification ?? null,
                rollback: rollback ?? null,
              },
            ],
            sessionTitle: session.title ?? state.sessionTitle,
          };
        }
      }
    }

    case "APPROVE_INLINE_ERROR":
      return {
        ...state,
        isStreaming: false,
        phaseMessage: null,
        status: action.stale
          ? "STALE"
          : state.previousStatusBeforeRequest ?? "AWAIT_APPROVAL",
        previousStatusBeforeRequest: null,
        approvalInlineError: action.message,
        ...(action.stale
          ? {
              activeProposal: null,
              feed: [
                ...state.feed,
                {
                  id: nextId("sys"),
                  kind: "system_notice",
                  text: action.message,
                },
              ],
            }
          : {}),
      };

    case "RETEST_COMPLETED": {
      const targetProposalId = resolveTargetProposalId(
        state,
        action.proposal?.id
      );
      const nextStatus: "DONE" | "DONE_WITH_WARNING" =
        action.proposal?.status === "DONE" ||
        action.proposal?.status === "DONE_WITH_WARNING"
          ? action.proposal.status
          : action.verification.overall === "pass"
            ? "DONE"
            : "DONE_WITH_WARNING";
      const nextCompleted = targetProposalId
        ? state.completedProposals.map((item) =>
            item.proposalId === targetProposalId
              ? {
                  ...item,
                  status: nextStatus,
                  verification: action.verification,
                }
              : item
          )
        : state.completedProposals;
      return {
        ...state,
        status: action.session.status,
        previousStatusBeforeRequest: null,
        isReadOnlyAnswer: false,
        isStreaming: false,
        pendingMutationAction: null,
        phaseMessage: null,
        activeVerification: action.verification,
        completedProposals: nextCompleted,
        error: null,
      };
    }

    case "MANUAL_ROLLBACK_COMPLETED": {
      const rolledId = resolveTargetProposalId(state, action.proposal?.id);
      const nextCompleted = rolledId
        ? state.completedProposals.filter((c) => c.proposalId !== rolledId)
        : state.completedProposals;
      return {
        ...state,
        status: action.session.status,
        previousStatusBeforeRequest: null,
        isReadOnlyAnswer: false,
        isStreaming: false,
        pendingMutationAction: null,
        phaseMessage: null,
        activeProposal: null,
        activeVerification: null,
        activeRollback: action.rollback,
        completedProposals: nextCompleted,
        error: null,
        feed: [
          ...state.feed,
          {
            id: nextId("sys"),
            kind: "system_notice",
            text: action.summaryText,
          },
        ],
      };
    }

    case "PROPOSAL_REJECTED":
      return {
        ...state,
        status: action.session.status,
        previousStatusBeforeRequest: null,
        activeProposal: null,
        activePlan: null,
        activeValidation: null,
        isStreaming: false,
        phaseMessage: null,
        error: null,
        lastFailedAction: null,
        feed: [
          ...finalizePendingToolsEntries(state.feed),
          {
            id: nextId("sys"),
            kind: "system_notice",
            text: action.noticeText,
          },
        ],
      };

    case "STREAM_ERROR": {
      const nextFeed = action.rollbackOptimisticTurn
        ? rollbackPendingTurn(state.feed)
        : finalizePendingToolsEntries(state.feed);

      const isTerminalValidationFailure = action.code === "VALIDATION_FAILED";

      // Restore exact pre-request status cleanly (preserving AWAIT_APPROVAL on reject failure,
      // and syncing FAILED when backend transitions a post-clarify proposal to FAILED)
      const recoveredStatus: AgentSessionStatus | null =
        isTerminalValidationFailure
          ? "FAILED"
          : action.failedAction.kind === "reject"
            ? state.previousStatusBeforeRequest ?? "AWAIT_APPROVAL"
            : action.failedAction.kind === "retest" ||
                action.failedAction.kind === "rollback"
              ? state.previousStatusBeforeRequest ?? "DONE"
              : action.failedAction.kind === "reply"
                ? state.previousStatusBeforeRequest ?? "AWAIT_CLARIFY"
                : state.previousStatusBeforeRequest ??
                  (nextFeed.length > 0 && state.sessionId ? "FAILED" : null);

      return {
        ...state,
        sessionId: nextFeed.length === 0 ? null : state.sessionId,
        sessionTitle: nextFeed.length === 0 ? null : state.sessionTitle,
        isStreaming: false,
        pendingMutationAction: null,
        phaseMessage: null,
        status: recoveredStatus,
        previousStatusBeforeRequest: null,
        activeProposal: isTerminalValidationFailure
          ? null
          : state.activeProposal,
        activePlan: isTerminalValidationFailure ? null : state.activePlan,
        activeValidation: isTerminalValidationFailure
          ? null
          : state.activeValidation,
        error: { code: action.code, message: action.message },
        lastFailedAction: isTerminalValidationFailure
          ? null
          : action.failedAction,
        feed: nextFeed,
      };
    }

    case "STREAM_END":
      return {
        ...state,
        isStreaming: false,
        pendingMutationAction: null,
        phaseMessage: null,
        feed: finalizePendingToolsEntries(state.feed),
      };

    default:
      return state;
  }
}

async function readSseResponse(
  res: Response,
  onMessage: (msg: { event: string; data: unknown }) => void
): Promise<boolean> {
  const reader = res.body?.getReader();
  if (!reader) return false;

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { messages, remaining } = extractSseMessages(buffer);
    buffer = remaining;

    for (const msg of messages) {
      onMessage(msg);
    }
  }
  return true;
}

export function useAgentSessionStream() {
  const [state, dispatch] = React.useReducer(reducer, INITIAL_STATE);
  const abortRef = React.useRef<AbortController | null>(null);

  const resetSession = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: "RESET" });
  }, []);

  const renameActiveSessionTitle = React.useCallback((title: string) => {
    dispatch({ type: "RENAME_ACTIVE_SESSION", title });
  }, []);

  const hydrateSession = React.useCallback(
    async (
      sessionId: string,
      signal?: AbortSignal
    ): Promise<RouterTargetId | null> => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}`, {
          method: "GET",
          signal,
        });
        if (!res.ok) return null;
        const payload = (await res.json()) as HydratedSessionResponse;
        if (signal?.aborted) return null;
        dispatch({
          type: "HYDRATE_SESSION",
          state: buildHydratedState(payload),
        });
        return payload.session.routerTarget;
      } catch {
        return null;
      }
    },
    []
  );

  const consumeStream = React.useCallback(
    async (
      url: string,
      body: Record<string, unknown>,
      failedAction: NonNullable<AgentStreamState["lastFailedAction"]>,
      onSuccess?: () => void
    ): Promise<boolean> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      let receivedTerminalSuccess = false;
      let receivedErrorEvent = false;

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          let message = `Gagal menghubungi server (HTTP ${res.status}).`;
          let code = `HTTP_${res.status}`;
          try {
            const errJson = (await res.json()) as {
              error?: string;
              code?: string;
            };
            if (errJson.error) message = errJson.error;
            if (errJson.code) code = errJson.code;
          } catch {
            // Keep default HTTP message
          }
          dispatch({
            type: "STREAM_ERROR",
            code,
            message,
            failedAction,
            rollbackOptimisticTurn: true,
          });
          return false;
        }

        const hasReader = await readSseResponse(res, (msg) => {
          if (msg.event === "error") {
            receivedErrorEvent = true;
            const errData = msg.data as SseEventPayloadMap["error"];
            // Forgiveness: roll back optimistic user bubble & keep Composer text intact
            dispatch({
              type: "STREAM_ERROR",
              code: errData.code,
              message: errData.message,
              failedAction,
              rollbackOptimisticTurn: true,
            });
            return;
          }

          if (
            msg.event === "answer_ready" ||
            msg.event === "clarify_needed" ||
            msg.event === "plan_ready" ||
            msg.event === "session_finished"
          ) {
            receivedTerminalSuccess = true;
            // Only clear Composer input AFTER a terminal success event arrives (Forgiveness!)
            onSuccess?.();
          }

          dispatch({
            type: "SSE_EVENT",
            event: msg.event,
            payload: msg.data,
          } as SseAction);
        });

        if (!hasReader) {
          dispatch({
            type: "STREAM_ERROR",
            code: "EMPTY_STREAM",
            message: "Server tidak mengembalikan aliran respon.",
            failedAction,
            rollbackOptimisticTurn: true,
          });
          return false;
        }

        if (!receivedErrorEvent && !receivedTerminalSuccess) {
          dispatch({
            type: "STREAM_ERROR",
            code: "INCOMPLETE_STREAM",
            message:
              "Aliran respon terputus sebelum selesai. Input Anda tetap aman — silakan coba lagi.",
            failedAction,
            rollbackOptimisticTurn: true,
          });
          return false;
        }

        dispatch({ type: "STREAM_END" });
        return receivedTerminalSuccess && !receivedErrorEvent;
      } catch {
        if (controller.signal.aborted) return false;
        dispatch({
          type: "STREAM_ERROR",
          code: "NETWORK_ERROR",
          message:
            "Koneksi ke server terputus. Input Anda tetap tersimpan — coba lagi.",
          failedAction,
          rollbackOptimisticTurn: true,
        });
        return false;
      }
    },
    []
  );

  const startSession = React.useCallback(
    async (
      routerTarget: RouterTargetId,
      brief: string,
      onSuccess?: () => void
    ): Promise<boolean> => {
      dispatch({
        type: "START_REQUEST",
        userText: brief,
        includeToolsPlaceholder: true,
      });
      return consumeStream(
        "/api/sessions",
        { routerTarget, brief },
        { kind: "start", routerTarget, brief },
        onSuccess
      );
    },
    [consumeStream]
  );

  const sendReply = React.useCallback(
    async (
      message: string,
      onSuccess?: () => void,
      options?: { action?: "cancel_proposal" }
    ): Promise<boolean> => {
      if (!state.sessionId) return false;
      const isCancel = options?.action === "cancel_proposal";
      dispatch({
        type: "START_REQUEST",
        userText: isCancel ? undefined : message,
        includeToolsPlaceholder: false,
      });
      return consumeStream(
        `/api/sessions/${state.sessionId}/reply`,
        {
          message,
          ...(isCancel ? { action: "cancel_proposal" } : {}),
        },
        { kind: "reply", message },
        onSuccess
      );
    },
    [consumeStream, state.sessionId]
  );

  const cancelProposal = React.useCallback(async (): Promise<boolean> => {
    return sendReply("Batalkan rencana", undefined, {
      action: "cancel_proposal",
    });
  }, [sendReply]);

  const rejectProposal = React.useCallback(async (): Promise<boolean> => {
    if (!state.sessionId || state.isStreaming) return false;
    dispatch({ type: "START_REJECT" });
    try {
      const res = await fetch(`/api/sessions/${state.sessionId}/reject`, {
        method: "POST",
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        dispatch({
          type: "STREAM_ERROR",
          code: `HTTP_${res.status}`,
          message: errJson.error ?? "Gagal menolak rencana konfigurasi.",
          failedAction: { kind: "reject" },
          rollbackOptimisticTurn: false,
        });
        return false;
      }
      const payload = (await res.json()) as {
        session: SessionView;
        noticeText: string;
      };
      dispatch({
        type: "PROPOSAL_REJECTED",
        session: payload.session,
        noticeText: payload.noticeText,
      });
      return true;
    } catch {
      dispatch({
        type: "STREAM_ERROR",
        code: "NETWORK_ERROR",
        message: "Koneksi ke server terputus saat menolak rencana.",
        failedAction: { kind: "reject" },
        rollbackOptimisticTurn: false,
      });
      return false;
    }
  }, [state.isStreaming, state.sessionId]);

  const approvePlan = React.useCallback(
    async (options: {
      secondConfirm: boolean;
      simulateFailureLastStep: boolean;
    }): Promise<boolean> => {
      if (!state.sessionId || state.isStreaming) return false;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      dispatch({ type: "START_APPROVE" });

      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `apply-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      try {
        const res = await fetch(`/api/sessions/${state.sessionId}/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            secondConfirm: options.secondConfirm,
            simulateFailureLastStep: options.simulateFailureLastStep,
            expectedVersion: state.activeProposal?.version,
            idempotencyKey,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as {
            code?: string;
            error?: string;
          };
          dispatch({
            type: "APPROVE_INLINE_ERROR",
            code: errJson.code ?? `HTTP_${res.status}`,
            message:
              errJson.error ?? "Gagal memulai penerapan konfigurasi ke router.",
            stale: errJson.code === "ROUTER_STATE_DRIFT",
          });
          return false;
        }

        let finished = false;
        const hasReader = await readSseResponse(res, (msg) => {
          if (msg.event === "session_finished") {
            finished = true;
            dispatch({
              type: "SSE_EVENT",
              event: "session_finished",
              payload: msg.data as SseEventPayloadMap["session_finished"],
              receivedAt: new Date().toISOString(),
              fallbackId: nextId("bast"),
            });
            return;
          }
          if (msg.event === "error") {
            const errData = msg.data as SseEventPayloadMap["error"];
            dispatch({
              type: "APPROVE_INLINE_ERROR",
              code: errData.code,
              message: errData.message,
            });
            return;
          }
          dispatch({
            type: "SSE_EVENT",
            event: msg.event,
            payload: msg.data,
          } as SseAction);
        });

        if (!hasReader) {
          dispatch({
            type: "APPROVE_INLINE_ERROR",
            code: "EMPTY_STREAM",
            message: "Server tidak mengembalikan aliran progres eksekusi.",
          });
          return false;
        }

        if (!finished) {
          dispatch({ type: "STREAM_END" });
        }
        return finished;
      } catch {
        if (controller.signal.aborted) return false;
        dispatch({
          type: "APPROVE_INLINE_ERROR",
          code: "NETWORK_ERROR",
          message:
            "Koneksi terputus saat eksekusi. Server tetap menuntaskan proses secara aman — muat ulang untuk melihat status terbaru.",
        });
        return false;
      }
    },
    [state.activeProposal, state.isStreaming, state.sessionId]
  );

  const retestConfig = React.useCallback(async (): Promise<boolean> => {
    if (!state.sessionId || state.isStreaming) return false;
    dispatch({
      type: "START_MUTATION_ACTION",
      action: "retest",
      phaseMessage: "Menjalankan pengujian ulang koneksi...",
    });
    try {
      const res = await fetch(`/api/sessions/${state.sessionId}/retest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proposalId: state.activeProposal?.id,
        }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        dispatch({
          type: "STREAM_ERROR",
          code: `HTTP_${res.status}`,
          message: errJson.error ?? "Gagal menjalankan pengujian ulang.",
          failedAction: { kind: "retest" },
          rollbackOptimisticTurn: false,
        });
        return false;
      }
      const payload = (await res.json()) as {
        session: SessionView;
        proposal?: ChangeProposalView | null;
        verification: VerificationReport;
      };
      dispatch({
        type: "RETEST_COMPLETED",
        session: payload.session,
        proposal: payload.proposal ?? null,
        verification: payload.verification,
      });
      return true;
    } catch {
      dispatch({
        type: "STREAM_ERROR",
        code: "NETWORK_ERROR",
        message: "Koneksi terputus saat menjalankan pengujian ulang.",
        failedAction: { kind: "retest" },
        rollbackOptimisticTurn: false,
      });
      return false;
    }
  }, [state.activeProposal, state.isStreaming, state.sessionId]);

  const rollbackManual = React.useCallback(async (): Promise<boolean> => {
    if (!state.sessionId || state.isStreaming) return false;
    dispatch({
      type: "START_MUTATION_ACTION",
      action: "rollback",
      phaseMessage: "Membatalkan konfigurasi di router...",
    });
    try {
      const res = await fetch(`/api/sessions/${state.sessionId}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proposalId: state.activeProposal?.id,
        }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        dispatch({
          type: "STREAM_ERROR",
          code: `HTTP_${res.status}`,
          message: errJson.error ?? "Gagal menjalankan rollback manual.",
          failedAction: { kind: "rollback" },
          rollbackOptimisticTurn: false,
        });
        return false;
      }
      const payload = (await res.json()) as {
        session: SessionView;
        proposal?: ChangeProposalView | null;
        rollback: RollbackReport;
        summaryText: string;
      };
      dispatch({
        type: "MANUAL_ROLLBACK_COMPLETED",
        session: payload.session,
        proposal: payload.proposal ?? null,
        rollback: payload.rollback,
        summaryText: payload.summaryText,
      });
      return true;
    } catch {
      dispatch({
        type: "STREAM_ERROR",
        code: "NETWORK_ERROR",
        message: "Koneksi terputus saat membatalkan konfigurasi.",
        failedAction: { kind: "rollback" },
        rollbackOptimisticTurn: false,
      });
      return false;
    }
  }, [state.activeProposal, state.isStreaming, state.sessionId]);

  return {
    state,
    hydrateSession,
    renameActiveSessionTitle,
    startSession,
    sendReply,
    cancelProposal,
    rejectProposal,
    approvePlan,
    retestConfig,
    rollbackManual,
    resetSession,
  };
}
