"use client";

import * as React from "react";
import type { AgentSessionStatus, RouterTargetId } from "@/db/schema";
import type {
  AnswerOutput,
  ChangeProposalView,
  ClarifyOutput,
  PlanOutput,
  SessionView,
  SseEventPayloadMap,
  ToolCallLog,
  ValidationResult,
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
    };

export interface AgentStreamState {
  sessionId: string | null;
  sessionTitle: string | null;
  status: AgentSessionStatus | null;
  previousStatusBeforeRequest: AgentSessionStatus | null;
  isReadOnlyAnswer: boolean;
  isStreaming: boolean;
  phaseMessage: string | null;
  modelUsed: string | null;
  fallbackTriggered: boolean;
  revisionCount: number;
  activeProposal: ChangeProposalView | null;
  activePlan: PlanOutput | null;
  activeValidation: ValidationResult | null;
  feed: FeedEntry[];
  error: { code: string; message: string } | null;
  lastFailedAction:
    | { kind: "start"; routerTarget: RouterTargetId; brief: string }
    | { kind: "reply"; message: string }
    | { kind: "reject" }
    | null;
}

const INITIAL_STATE: AgentStreamState = {
  sessionId: null,
  sessionTitle: null,
  status: null,
  previousStatusBeforeRequest: null,
  isReadOnlyAnswer: false,
  isStreaming: false,
  phaseMessage: null,
  modelUsed: null,
  fallbackTriggered: false,
  revisionCount: 0,
  activeProposal: null,
  activePlan: null,
  activeValidation: null,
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
    };

type Action =
  | { type: "RESET" }
  | {
      type: "START_REQUEST";
      userText?: string;
      includeToolsPlaceholder: boolean;
    }
  | { type: "START_REJECT" }
  | SseAction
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
      isReadOnlyAnswer && session.status === "DONE" && !session.activeProposal,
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

function reducer(state: AgentStreamState, action: Action): AgentStreamState {
  switch (action.type) {
    case "RESET":
      return INITIAL_STATE;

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

    case "START_REJECT":
      return {
        ...state,
        previousStatusBeforeRequest: state.status,
        isStreaming: true,
        phaseMessage: "Menolak rencana...",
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
          if (!action.payload.session.activeProposal) {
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
          };
        }
      }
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
            : action.failedAction.kind === "reply"
              ? state.previousStatusBeforeRequest ?? "AWAIT_CLARIFY"
              : state.previousStatusBeforeRequest ??
                (nextFeed.length > 0 && state.sessionId ? "FAILED" : null);

      return {
        ...state,
        sessionId: nextFeed.length === 0 ? null : state.sessionId,
        sessionTitle: nextFeed.length === 0 ? null : state.sessionTitle,
        isStreaming: false,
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
        phaseMessage: null,
        feed: finalizePendingToolsEntries(state.feed),
      };

    default:
      return state;
  }
}

export function useAgentSessionStream() {
  const [state, dispatch] = React.useReducer(reducer, INITIAL_STATE);
  const abortRef = React.useRef<AbortController | null>(null);

  const resetSession = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: "RESET" });
  }, []);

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

        const reader = res.body?.getReader();
        if (!reader) {
          dispatch({
            type: "STREAM_ERROR",
            code: "EMPTY_STREAM",
            message: "Server tidak mengembalikan aliran respon.",
            failedAction,
            rollbackOptimisticTurn: true,
          });
          return false;
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { messages, remaining } = extractSseMessages(buffer);
          buffer = remaining;

          for (const msg of messages) {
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
              continue;
            }

            if (
              msg.event === "answer_ready" ||
              msg.event === "clarify_needed" ||
              msg.event === "plan_ready"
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
          }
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

  return {
    state,
    startSession,
    sendReply,
    cancelProposal,
    rejectProposal,
    resetSession,
  };
}
