"use client";

import * as React from "react";
import { CircleNotch, ShieldWarning } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export interface InlineApprovalGateProps {
  proposalVersion: number;
  requiresSecondConfirm: boolean;
  highRiskStepCount: number;
  isBusy?: boolean;
  inlineError?: string | null;
  onApprove: (options: {
    secondConfirm: boolean;
    simulateFailureLastStep: boolean;
  }) => void;
  onReject: () => void;
}

/**
 * Action-only HITL Approval Card per Frame 3 & docs/05-ui-design-system.md §5.3 #2:
 * - Zero header badges, zero nested explanation boxes (explanation lives in AI prose above)
 * - 1-line HIGH RISK checkbox (only when requiresSecondConfirm)
 * - Dashed border Mode Uji Demo checkbox
 * - Secondary 3D Tolak + single Primary 3D #FF1E01 Approve & Apply CTA
 */
export function InlineApprovalGate({
  proposalVersion,
  requiresSecondConfirm,
  highRiskStepCount,
  isBusy = false,
  inlineError = null,
  onApprove,
  onReject,
}: InlineApprovalGateProps) {
  // Store the confirmed proposal version so any Canonical Revision (version++) resets confirmation automatically without an effect
  const [confirmedVersion, setConfirmedVersion] = React.useState<number | null>(
    null
  );
  const [simulateFailureLastStep, setSimulateFailureLastStep] =
    React.useState(false);

  const secondConfirm = confirmedVersion === proposalVersion;
  const canApprove = !isBusy && (!requiresSecondConfirm || secondConfirm);

  return (
    <div
      data-slot="inline-approval-gate"
      className="space-y-3 rounded-[14px] border border-hairline bg-surface p-4 shadow-[0_1px_3px_rgba(13,13,13,0.04)]"
    >
      {requiresSecondConfirm && (
        <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold text-ink select-none">
          <input
            type="checkbox"
            checked={secondConfirm}
            disabled={isBusy}
            onChange={(e) =>
              setConfirmedVersion(e.target.checked ? proposalVersion : null)
            }
            className="h-4 w-4 shrink-0 cursor-pointer rounded border-hairline accent-ink"
          />
          <span>
            Saya memahami risiko {highRiskStepCount} langkah HIGH RISK di atas.
          </span>
        </label>
      )}

      <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-dashed border-hairline bg-canvas/70 px-3.5 py-2.5 text-xs text-muted-ink select-none">
        <input
          type="checkbox"
          checked={simulateFailureLastStep}
          disabled={isBusy}
          onChange={(e) => setSimulateFailureLastStep(e.target.checked)}
          className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-hairline accent-ink"
        />
        <span>
          Mode Uji Demo: simulasikan gagal di langkah terakhir untuk uji
          Auto-Rollback
        </span>
      </label>

      {inlineError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border-l-4 border-forge-primary-depth bg-status-risk-bg px-3 py-2.5 text-xs text-status-risk"
        >
          <ShieldWarning
            weight="bold"
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span className="leading-relaxed text-ink">{inlineError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Button
          type="button"
          variant="forgeSecondary"
          disabled={isBusy}
          onClick={onReject}
          className="h-11 rounded-[9px] px-5 text-sm"
        >
          Tolak
        </Button>

        <Button
          type="button"
          variant="forgePrimary"
          disabled={!canApprove}
          onClick={() =>
            onApprove({
              secondConfirm,
              simulateFailureLastStep,
            })
          }
          className="h-11 rounded-[9px] px-6 text-sm"
        >
          {isBusy ? (
            <>
              <CircleNotch
                weight="bold"
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>Memproses...</span>
            </>
          ) : (
            "Approve & Apply"
          )}
        </Button>
      </div>
    </div>
  );
}
