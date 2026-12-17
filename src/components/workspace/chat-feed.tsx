"use client";

import * as React from "react";
import {
  CheckCircle,
  Info,
  ShieldWarning,
  Warning,
} from "@phosphor-icons/react";
import type { AgentSessionStatus } from "@/db/schema";
import type { FeedEntry } from "@/hooks/use-agent-session-stream";
import {
  MAX_CANONICAL_REVISIONS,
  type AnswerFinding,
} from "@/lib/agent/schemas";
import { InlineApprovalGate } from "@/components/workspace/inline-approval-gate";
import { ToolCallSummary } from "@/components/workspace/tool-call-summary";
import { cn } from "@/lib/utils";

export interface ChatFeedProps {
  entries: FeedEntry[];
  sessionStatus?: AgentSessionStatus | null;
  isAwaitingClarify?: boolean;
  isAwaitingApproval?: boolean;
  isStreaming?: boolean;
  approvalInlineError?: string | null;
  onQuickAnswer?: (answerText: string) => void;
  onCancelClarify?: () => void;
  onApprovePlan?: (options: {
    secondConfirm: boolean;
    simulateFailureLastStep: boolean;
  }) => void;
  onRejectPlan?: () => void;
  onOpenArtifactPane?: () => void;
  onOpenBastTab?: (proposalId?: string) => void;
  openBastProposalId?: string | null;
  completedBastIds?: ReadonlySet<string>;
}

function FindingRow({ finding }: { finding: AnswerFinding }) {
  const meta =
    finding.severity === "critical"
      ? {
          icon: ShieldWarning,
          label: "Kritis",
          cls: "border-forge-primary-depth bg-status-risk-bg text-status-risk",
        }
      : finding.severity === "warning"
        ? {
            icon: Warning,
            label: "Peringatan",
            cls: "border-status-warn bg-status-warn-bg text-status-warn",
          }
        : {
            icon: Info,
            label: "Info",
            cls: "border-hairline bg-subtle text-muted-ink",
          };

  const Icon = meta.icon;

  return (
    <div className={cn("rounded-lg border-l-4 px-3.5 py-2.5 text-sm", meta.cls)}>
      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
        <Icon weight="bold" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{meta.label}</span>
        <span aria-hidden="true">&middot;</span>
        <span className="normal-case font-semibold text-ink">
          {finding.title}
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink">{finding.detail}</p>
    </div>
  );
}

/**
 * Chronological workspace feed per docs/05-ui-design-system.md §5.3 #2:
 * - User messages: right-aligned soft bubble (max-w 78%, rounded 16px)
 * - Tool summaries: 1-line borderless collapsible
 * - AI prose: rendered directly on canvas without card box
 */
export function ChatFeed({
  entries,
  sessionStatus = null,
  isAwaitingClarify = false,
  isAwaitingApproval = false,
  isStreaming = false,
  approvalInlineError = null,
  onQuickAnswer,
  onCancelClarify,
  onApprovePlan,
  onRejectPlan,
  onOpenArtifactPane,
  onOpenBastTab,
  openBastProposalId = null,
  completedBastIds,
}: ChatFeedProps) {
  let lastClarifyIndex = -1;
  let lastPlanIndex = -1;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (lastClarifyIndex === -1 && entries[i].kind === "clarify") {
      lastClarifyIndex = i;
    }
    if (lastPlanIndex === -1 && entries[i].kind === "plan") {
      lastPlanIndex = i;
    }
    if (lastClarifyIndex !== -1 && lastPlanIndex !== -1) break;
  }

  return (
    <div className="flex w-full flex-col gap-5">
      {entries.map((entry, entryIndex) => {
        if (entry.kind === "user") {
          return (
            <div key={entry.id} className="flex justify-end">
              <div className="max-w-[78%] rounded-[16px] bg-subtle px-4 py-2.5 text-sm leading-relaxed text-ink">
                <p className="whitespace-pre-wrap">{entry.text}</p>
              </div>
            </div>
          );
        }

        if (entry.kind === "tools") {
          return (
            <ToolCallSummary
              key={entry.id}
              tools={entry.tools}
              isRunning={entry.isRunning}
              phaseMessage={entry.phaseMessage}
              validationNote={entry.validationNote}
            />
          );
        }

        if (entry.kind === "system_notice") {
          return (
            <div
              key={entry.id}
              className="flex items-center gap-3 text-xs text-muted-ink"
            >
              <span className="h-px flex-1 bg-rail" aria-hidden="true" />
              <span>{entry.text}</span>
              <span className="h-px flex-1 bg-rail" aria-hidden="true" />
            </div>
          );
        }

        if (entry.kind === "answer") {
          const { answer } = entry;
          return (
            <div
              key={entry.id}
              className="space-y-3.5 text-sm leading-relaxed text-ink"
            >
              <p className="whitespace-pre-wrap">{answer.summary}</p>

              {answer.findings.length > 0 && (
                <div className="space-y-2">
                  {answer.findings.map((finding, idx) => (
                    <FindingRow
                      key={`${finding.title}-${idx}`}
                      finding={finding}
                    />
                  ))}
                </div>
              )}

              {answer.recommendations.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-muted-ink">
                    Rekomendasi:
                  </p>
                  <ul className="space-y-1 text-sm text-ink">
                    {answer.recommendations.map((rec, idx) => (
                      <li key={idx} className="flex gap-2">
                        <span aria-hidden="true" className="text-muted-ink">
                          &bull;
                        </span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        }

        if (entry.kind === "plan") {
          const {
            proposal,
            plan,
            validation,
            routerFindings,
            highRiskSummary,
            isRevision,
          } = entry;
          const showApprovalCard =
            isAwaitingApproval &&
            entryIndex === lastPlanIndex &&
            Boolean(onApprovePlan) &&
            Boolean(onRejectPlan);

          return (
            <div
              key={entry.id}
              className="space-y-4 text-sm leading-relaxed text-ink"
            >
              {/* Unboxed AI Narrative directly on canvas per Frame 3 */}
              <div className="space-y-2.5">
                <p className="whitespace-pre-wrap text-ink">
                  {isRevision
                    ? `Rencana diperbarui (Revisi ${proposal.revisionCount}/${MAX_CANONICAL_REVISIONS}): ${plan.summary}`
                    : plan.summary}{" "}
                  <span className="text-muted-ink">
                    ({validation.activeStepCount} perubahan aktif
                    {validation.skippedStepCount > 0
                      ? `, ${validation.skippedStepCount} dilewati`
                      : ""}
                    ).
                  </span>
                </p>

                <ul className="space-y-1.5 text-[13.5px] leading-relaxed">
                  {routerFindings.length > 0 && (
                    <li className="flex gap-2 text-muted-ink">
                      <span aria-hidden="true">&bull;</span>
                      <span>
                        <strong className="font-medium text-ink">
                          Temuan router:
                        </strong>{" "}
                        {routerFindings.join(" ")}
                      </span>
                    </li>
                  )}

                  {plan.assumptions.length > 0 && (
                    <li className="flex gap-2 text-muted-ink">
                      <span aria-hidden="true">&bull;</span>
                      <span>
                        <strong className="font-medium text-ink">
                          Asumsi default:
                        </strong>{" "}
                        {plan.assumptions.join("; ")}.
                      </span>
                    </li>
                  )}

                  {plan.unsupportedNotes.length > 0 && (
                    <li className="flex gap-2 text-muted-ink">
                      <span aria-hidden="true">&bull;</span>
                      <span>
                        <strong className="font-medium text-ink">
                          Di luar cakupan v1:
                        </strong>{" "}
                        {plan.unsupportedNotes.join("; ")}.
                      </span>
                    </li>
                  )}

                  {highRiskSummary && (
                    <li className="flex gap-2 font-medium text-status-risk">
                      <span aria-hidden="true">&bull;</span>
                      <span>{highRiskSummary}</span>
                    </li>
                  )}
                </ul>

                {showApprovalCard && onOpenArtifactPane && (
                  <button
                    type="button"
                    onClick={onOpenArtifactPane}
                    className="inline-flex cursor-pointer text-xs font-medium text-muted-ink underline decoration-hairline underline-offset-4 transition-colors hover:text-ink xl:hidden"
                  >
                    Buka rincian Plan &amp; Diff
                  </button>
                )}
              </div>

              {showApprovalCard && onApprovePlan && onRejectPlan && (
                <InlineApprovalGate
                  proposalVersion={proposal.version}
                  requiresSecondConfirm={validation.requiresSecondConfirm}
                  highRiskStepCount={validation.highRiskStepCount}
                  isBusy={isStreaming}
                  inlineError={approvalInlineError}
                  onApprove={onApprovePlan}
                  onReject={onRejectPlan}
                />
              )}
            </div>
          );
        }

        if (entry.kind === "apply_result") {
          const { status, summaryText, verification, rollback, proposalId } =
            entry;
          const isSuccess =
            status === "DONE" || status === "DONE_WITH_WARNING";
          const isRolledBack = status === "ROLLED_BACK";
          const isFailed = status === "FAILED";
          const isCompletedInStore = completedBastIds && proposalId
            ? completedBastIds.has(proposalId)
            : sessionStatus !== "ROLLED_BACK" && sessionStatus !== "FAILED";
          const showBastCard =
            isSuccess && isCompletedInStore && Boolean(onOpenBastTab);
          const isThisBastOpen =
            Boolean(openBastProposalId) &&
            (!proposalId || proposalId === openBastProposalId);

          return (
            <div
              key={entry.id}
              className="space-y-3.5 text-sm leading-relaxed text-ink"
            >
              {/* 1-line status summary matching Frame 4 */}
              <div className="inline-flex items-center gap-2 font-mono text-xs text-muted-ink">
                {isRolledBack || isFailed ? (
                  <>
                    <ShieldWarning
                      weight="bold"
                      className="h-3.5 w-3.5 shrink-0 text-status-risk"
                      aria-hidden="true"
                    />
                    <span className="sr-only">
                      {isFailed ? "Gagal" : "Di-rollback"}
                    </span>
                  </>
                ) : status === "DONE_WITH_WARNING" ? (
                  <>
                    <Warning
                      weight="bold"
                      className="h-3.5 w-3.5 shrink-0 text-status-warn"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Peringatan</span>
                  </>
                ) : (
                  <>
                    <CheckCircle
                      weight="bold"
                      className="h-3.5 w-3.5 shrink-0 text-status-pass"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Berhasil</span>
                  </>
                )}
                <span>
                  {isFailed
                    ? `Eksekusi gagal · ${rollback?.steps.length ?? 0} langkah pemulihan tercatat`
                    : isRolledBack
                      ? `Auto-Rollback selesai · ${rollback?.steps.length ?? 0} langkah pemulihan`
                      : `Menerapkan pengaturan & uji koneksi · ${verification?.appliedCount ?? 0} pengaturan · ${verification?.passedCount ?? 0}/${verification?.totalCount ?? 4} uji berhasil`}
                </span>
              </div>

              <p className="whitespace-pre-wrap text-ink">{summaryText}</p>

              {/* Clean 1-line Handover BAST shortcut card per Frame 4 & docs/05 §5.3 #7 (zero secondary jargon) */}
              {showBastCard && onOpenBastTab && (
                <div className="flex items-center justify-between gap-4 rounded-[12px] border border-hairline bg-surface px-4 py-2.5 shadow-[0_1px_2px_rgba(13,13,13,0.03)]">
                  <span className="text-sm font-semibold text-ink">
                    Laporan Konfigurasi (BAST)
                  </span>
                  <button
                    type="button"
                    aria-pressed={isThisBastOpen}
                    onClick={() => onOpenBastTab(proposalId)}
                    className={cn(
                      "inline-flex min-h-11 cursor-pointer items-center rounded-[8px] border border-hairline px-4 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50",
                      isThisBastOpen
                        ? "bg-canvas text-muted-ink hover:text-ink"
                        : "bg-subtle text-ink hover:bg-canvas"
                    )}
                  >
                    {isThisBastOpen ? "Sedang dibuka" : "Lihat"}
                  </button>
                </div>
              )}
            </div>
          );
        }

        const { clarify } = entry;
        const showQuickDefault =
          isAwaitingClarify &&
          entryIndex === lastClarifyIndex &&
          Boolean(onQuickAnswer);

        return (
          <div
            key={entry.id}
            className="space-y-3.5 text-sm leading-relaxed text-ink"
          >
            <p className="whitespace-pre-wrap text-ink">
              {clarify.contextSummary}
            </p>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-muted-ink">
                Sebelum rencana disusun, mohon konfirmasi hal berikut:
              </p>
              <ol className="space-y-2.5">
                {clarify.questions.map((q, idx) => (
                  <li key={q.id} className="space-y-1">
                    <p className="text-sm font-medium text-ink">
                      {idx + 1}. {q.question}
                    </p>
                    <p className="pl-4 text-xs leading-relaxed text-muted-ink">
                      Rekomendasi default:{" "}
                      <span className="font-medium text-ink">
                        {q.recommendedDefault}
                      </span>
                    </p>
                  </li>
                ))}
              </ol>

              {showQuickDefault && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {onQuickAnswer && (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() =>
                        onQuickAnswer(
                          clarify.questions
                            .map(
                              (q) => `${q.question}: ${q.recommendedDefault}`
                            )
                            .join("; ")
                        )
                      }
                      className="cursor-pointer rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Gunakan semua rekomendasi default
                    </button>
                  )}
                  {onCancelClarify && (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={onCancelClarify}
                      className="cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium text-muted-ink transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Batal
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
