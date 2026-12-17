"use client";

import * as React from "react";
import { Collapsible } from "radix-ui";
import {
  CaretDown,
  PencilSimple,
  Plus,
  Prohibit,
  ShieldWarning,
} from "@phosphor-icons/react";
import type { ValidatedStepPreview, ValidationResult } from "@/lib/agent/schemas";
import { cn } from "@/lib/utils";

export interface PlanDiffPanelProps {
  validation: ValidationResult;
}

function StepDiffRow({
  step,
  defaultOpen,
}: {
  step: ValidatedStepPreview;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const isHighRisk = !step.willSkip && step.risk === "high";

  return (
    <Collapsible.Root
      open={open}
      onOpenChange={setOpen}
      className={cn(
        "transition-colors motion-reduce:transition-none",
        isHighRisk && "border-l-4 border-forge-primary-depth",
        isHighRisk && open && "bg-status-risk-bg/35"
      )}
    >
      <Collapsible.Trigger asChild>
        <button
          type="button"
          className={cn(
            "flex w-full cursor-pointer items-start gap-2.5 px-4 py-3 text-left transition-colors motion-reduce:transition-none hover:bg-subtle/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forge-primary/50",
            step.willSkip && "opacity-80"
          )}
        >
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
            {isHighRisk ? (
              <ShieldWarning
                weight="bold"
                className="h-4 w-4 text-status-risk"
                aria-hidden="true"
              />
            ) : step.actionKind === "add" ? (
              <Plus
                weight="bold"
                className="h-3.5 w-3.5 text-status-pass"
                aria-hidden="true"
              />
            ) : step.actionKind === "modify" ? (
              <PencilSimple
                weight="bold"
                className="h-3.5 w-3.5 text-status-warn"
                aria-hidden="true"
              />
            ) : (
              <Prohibit
                weight="bold"
                className="h-3.5 w-3.5 text-status-skip"
                aria-hidden="true"
              />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "text-[13px] font-semibold leading-snug",
                  step.willSkip ? "text-status-skip" : "text-ink"
                )}
              >
                {step.humanSummary}
              </span>

              {isHighRisk && (
                <span className="inline-flex items-center gap-1 rounded-[4px] bg-forge-primary-depth px-1.5 py-0.5 font-mono text-xs font-bold tracking-wide text-white">
                  HIGH RISK
                </span>
              )}

              {step.willSkip && (
                <span className="ml-auto font-mono text-xs font-medium text-status-skip">
                  DILEWATI
                </span>
              )}
            </div>

            <p
              className={cn(
                "mt-0.5 truncate font-mono text-xs",
                isHighRisk
                  ? "text-status-risk"
                  : step.willSkip
                    ? "text-status-skip"
                    : "text-muted-ink"
              )}
            >
              {step.routerOsSubtext}
            </p>
          </div>

          <CaretDown
            weight="bold"
            className={cn(
              "mt-1 h-3.5 w-3.5 shrink-0 text-muted-ink transition-transform motion-reduce:transition-none",
              open && "rotate-180 text-ink"
            )}
            aria-hidden="true"
          />
        </button>
      </Collapsible.Trigger>

      <Collapsible.Content className="px-4 pb-3.5 pl-10">
        <div className="space-y-2.5 rounded-[10px] border border-hairline bg-canvas p-3 text-xs">
          {step.beforeAfter && step.beforeAfter.length > 0 && (
            <div className="space-y-1 border-b border-rail pb-2.5">
              <p className="font-sans text-xs font-semibold text-muted-ink">
                Perubahan (Sebelum → Sesudah)
              </p>
              {step.beforeAfter.map((diff) => (
                <div
                  key={diff.field}
                  className="flex flex-wrap items-center gap-1.5 font-mono text-xs"
                >
                  <span className="text-muted-ink">{diff.field}:</span>
                  <span className="text-status-skip line-through">
                    {diff.before}
                  </span>
                  <span aria-hidden="true" className="text-muted-ink">
                    →
                  </span>
                  <span className="font-semibold text-ink">{diff.after}</span>
                </div>
              ))}
            </div>
          )}

          {step.restCalls.length > 0 ? (
            <div className="space-y-2.5">
              {step.restCalls.map((call, idx) => (
                <div key={`${call.endpoint}-${idx}`} className="space-y-1">
                  <p className="font-mono text-xs font-semibold text-ink">
                    {call.method} {call.endpoint}
                  </p>
                  <div className="space-y-0.5 pl-2 font-mono text-xs leading-relaxed text-muted-ink">
                    {Object.entries(call.payload).map(([k, v]) => (
                      <p key={k} className="break-all">
                        <span className="text-muted-ink">{k}:</span>{" "}
                        <span className="text-ink">{v}</span>
                      </p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-ink">
              {step.skipReason ??
                "Langkah ini dilewati secara otomatis tanpa panggilan REST ke router."}
            </p>
          )}

          <p className="border-t border-rail pt-2 text-xs text-muted-ink">
            {step.rollbackNote}
          </p>
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

/**
 * Tab 1: Plan & Diff per Frame 3 design & docs/05-ui-design-system.md §3.3, §4.1 & §5.3 #3:
 * - Single compact counter bar (hides zero counters, no yellow WAN banner, no empty (0) dropdowns)
 * - Unified Structured Diff List with 1px dividers & native RouterOS v7 menu paths
 * - HIGH RISK rows carry 4px solid #911100 left border + ShieldWarning + HIGH RISK label
 * - All UI text >= 12px (text-xs) with WCAG 2.2 AA contrast
 */
export function PlanDiffPanel({ validation }: PlanDiffPanelProps) {
  const addCount = validation.stepPreviews.filter(
    (s) => !s.willSkip && s.actionKind === "add"
  ).length;
  const modifyCount = validation.stepPreviews.filter(
    (s) => !s.willSkip && s.actionKind === "modify"
  ).length;
  const skipCount = validation.skippedStepCount;
  const highRiskCount = validation.highRiskStepCount;

  const firstHighRiskId = validation.stepPreviews.find(
    (s) => !s.willSkip && s.risk === "high"
  )?.stepId;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Compact 1-Line Counter Bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-rail bg-surface px-4 py-2.5 font-mono text-xs tabular-nums">
        {addCount > 0 && (
          <span className="font-semibold text-status-pass">
            +{addCount} baru
          </span>
        )}
        {modifyCount > 0 && (
          <span className="font-semibold text-status-warn">
            ~{modifyCount} ubah
          </span>
        )}
        {skipCount > 0 && (
          <span className="text-status-skip">{skipCount} dilewati</span>
        )}
        {highRiskCount > 0 && (
          <span className="font-bold text-status-risk">
            {highRiskCount} high risk
          </span>
        )}
      </div>

      {/* Unified Structured Diff List */}
      <div className="flex-1 overflow-y-auto divide-y divide-rail">
        {validation.stepPreviews.map((step) => (
          <StepDiffRow
            key={step.stepId}
            step={step}
            defaultOpen={step.stepId === firstHighRiskId}
          />
        ))}
      </div>
    </div>
  );
}
