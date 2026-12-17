"use client";

import * as React from "react";
import {
  CheckCircle,
  CircleNotch,
  Prohibit,
  ShieldWarning,
  Warning,
  XCircle,
} from "@phosphor-icons/react";
import type { AgentSessionStatus } from "@/db/schema";
import type {
  ApplyStepProgress,
  RollbackReport,
  RollbackStepResult,
  VerificationReport,
} from "@/lib/agent/schemas";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type { ApplyStepProgress };

export interface ConfigTestPanelProps {
  status: AgentSessionStatus | null;
  phaseMessage: string | null;
  appliedSteps: ApplyStepProgress[];
  rollbackSteps: RollbackStepResult[];
  verification: VerificationReport | null;
  rollback: RollbackReport | null;
  isRetesting?: boolean;
  isRollingBack?: boolean;
  onRetest?: () => void;
  onManualRollback?: () => void;
}

/**
 * Tab 2: Config Test per Frame 4 design & docs/05-ui-design-system.md §5.3 #7:
 * - Zero internal jargon (no UAT PASS, Rank 100->10, *12/*13, ses-84a2)
 * - Plain Indonesian connection checks + active settings summary
 * - Footer: Secondary 3D "Uji Ulang" (44px) + ghost "Batalkan Konfigurasi (Rollback)"
 */
export function ConfigTestPanel({
  status,
  phaseMessage,
  appliedSteps,
  rollbackSteps,
  verification,
  rollback,
  isRetesting = false,
  isRollingBack = false,
  onRetest,
  onManualRollback,
}: ConfigTestPanelProps) {
  const isInProgress =
    status === "APPLYING" ||
    status === "VERIFYING" ||
    status === "ROLLING_BACK";

  const isAnyActionBusy = isRetesting || isRollingBack;

  const canRetestOrRollback =
    !isAnyActionBusy &&
    !isInProgress &&
    (status === "DONE" || status === "DONE_WITH_WARNING");

  // === State A: Live APPLY / VERIFY / ROLLING_BACK progress ===
  if (isInProgress) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 border-b border-rail bg-surface px-4 py-2.5 text-xs font-medium text-ink">
          <CircleNotch
            weight="bold"
            className="h-3.5 w-3.5 shrink-0 animate-spin text-forge-primary motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>{phaseMessage ?? "Memproses perubahan pada router..."}</span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-rail px-4 py-2">
          {appliedSteps.map((step) => (
            <div
              key={`${step.stepId}-${step.index}-${step.status}`}
              className="flex items-start gap-2.5 py-2.5 text-xs"
            >
              {step.status === "applied" ? (
                <>
                  <CheckCircle
                    weight="bold"
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-pass"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Diterapkan</span>
                </>
              ) : step.status === "skipped" ? (
                <>
                  <Prohibit
                    weight="bold"
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-skip"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Dilewati</span>
                </>
              ) : (
                <>
                  <XCircle
                    weight="bold"
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-risk"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Gagal</span>
                </>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">{step.label}</p>
                <p className="mt-0.5 text-muted-ink">{step.detail}</p>
              </div>
            </div>
          ))}

          {rollbackSteps.length > 0 && (
            <div className="space-y-2 py-3">
              <p className="text-xs font-semibold text-status-risk">
                Membatalkan perubahan secara otomatis
              </p>
              {rollbackSteps.map((step, idx) => (
                <div
                  key={`${step.label}-${idx}`}
                  className="flex items-start gap-2 text-xs"
                >
                  {step.status === "ok" ? (
                    <>
                      <CheckCircle
                        weight="bold"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-pass"
                        aria-hidden="true"
                      />
                      <span className="sr-only">Berhasil</span>
                    </>
                  ) : (
                    <>
                      <Warning
                        weight="bold"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-risk"
                        aria-hidden="true"
                      />
                      <span className="sr-only">Gagal</span>
                    </>
                  )}
                  <span className="text-ink">{step.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // === State B: Rolled Back or Partial Rollback Failure ===
  if (
    status === "ROLLED_BACK" ||
    (status === "FAILED" && Boolean(rollback)) ||
    (Boolean(rollback) && !verification)
  ) {
    const isPartialFailure = status === "FAILED" || rollback?.completed === false;
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-rail border-l-4 border-l-forge-primary-depth bg-status-risk-bg px-4 py-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-status-risk">
            <ShieldWarning
              weight="bold"
              className="h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>
              {isPartialFailure
                ? rollback?.triggeredBy === "manual"
                  ? "Pembatalan tidak selesai sepenuhnya — periksa router secara langsung"
                  : "Auto-Rollback tidak selesai sepenuhnya — periksa router secara langsung"
                : rollback?.triggeredBy === "manual"
                  ? "Konfigurasi dibatalkan (Rollback Manual)"
                  : "Auto-Rollback selesai — router kembali ke kondisi semula"}
            </span>
          </div>
          {rollback?.reason && (
            <p className="mt-1 leading-relaxed text-ink">{rollback.reason}</p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="border-b border-rail px-4 py-2.5 text-xs font-medium text-muted-ink">
            Ringkasan pemulihan ({rollback?.steps.length ?? 0} langkah)
          </div>
          <div className="divide-y divide-rail">
            {(rollback?.steps ?? []).map((step, idx) => (
              <div
                key={`${step.label}-${idx}`}
                className="flex items-start gap-2.5 px-4 py-2.5 text-xs"
              >
                {step.status === "ok" ? (
                  <>
                    <CheckCircle
                      weight="bold"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-pass"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Berhasil</span>
                  </>
                ) : (
                  <>
                    <Warning
                      weight="bold"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-risk"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Gagal</span>
                  </>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-ink">{step.label}</p>
                  {step.detail && (
                    <p className="mt-0.5 text-status-risk">{step.detail}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // === State C: Verified (`DONE`) or Warning (`DONE_WITH_WARNING`) ===
  if (!verification) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <p className="text-sm font-semibold text-ink">Hasil Pengujian</p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-ink">
          Hasil penerapan konfigurasi dan 4 pengujian koneksi otomatis akan
          tampil di sini setelah Anda menyetujui rencana.
        </p>
      </div>
    );
  }

  const isHardFailRetest = verification.overall === "hard_fail";
  const isWarning = status === "DONE_WITH_WARNING" && !isHardFailRetest;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Compact Counter Header matching Frame 4 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rail bg-surface px-4 py-2.5 text-xs tabular-nums">
        <span className="font-mono text-muted-ink">
          {verification.appliedCount} diterapkan
          {verification.skippedCount > 0
            ? ` · ${verification.skippedCount} dilewati`
            : ""}
        </span>
        <span
          className={cn(
            "font-semibold",
            isHardFailRetest
              ? "text-status-risk"
              : isWarning
                ? "text-status-warn"
                : "text-ink"
          )}
        >
          {verification.passedCount} dari {verification.totalCount} pengujian
          berhasil
        </span>
      </div>

      {/* Accurate status banner with non-color icon + bold prefix cue */}
      {isHardFailRetest && (
        <div
          role="alert"
          className="flex shrink-0 items-start gap-2 border-b border-rail border-l-4 border-l-forge-primary-depth bg-status-risk-bg px-4 py-2.5 text-xs text-status-risk"
        >
          <ShieldWarning
            weight="bold"
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <strong className="font-semibold">Perhatian:</strong> Sebagian
            pengaturan lokal pada router tidak valid atau tidak ditemukan saat
            pengujian ulang. Periksa detail di bawah atau klik{" "}
            <strong className="font-semibold">
              Batalkan Konfigurasi (Rollback)
            </strong>
            .
          </p>
        </div>
      )}

      {isWarning && (
        <div
          role="status"
          className="flex shrink-0 items-start gap-2 border-b border-rail bg-status-warn-bg px-4 py-2.5 text-xs text-status-warn"
        >
          <Warning
            weight="bold"
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <strong className="font-semibold">Peringatan:</strong> Pengaturan
            lokal di router aktif dan valid, namun pengujian koneksi eksternal
            mengalami kendala. Gunakan{" "}
            <strong className="font-semibold">Uji Ulang</strong> setelah
            memeriksa jalur ISP/modem, atau batalkan konfigurasi bila
            diperlukan.
          </p>
        </div>
      )}

      {/* Scrollable Body: 4 Automated Checks + Active Settings Summary */}
      <div className="flex-1 overflow-y-auto">
        <div className="border-b border-rail bg-canvas/50 px-4 py-2 text-xs font-medium text-muted-ink">
          Hasil pengujian koneksi otomatis
        </div>
        <div className="divide-y divide-rail">
          {verification.checks.map((check) => (
            <div
              key={check.id}
              className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                {check.status === "pass" ? (
                  <>
                    <CheckCircle
                      weight="bold"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-pass"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Berhasil</span>
                  </>
                ) : check.status === "warning" ? (
                  <>
                    <Warning
                      weight="bold"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-warn"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Peringatan</span>
                  </>
                ) : (
                  <>
                    <XCircle
                      weight="bold"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-risk"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Gagal</span>
                  </>
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{check.title}</p>
                  <p className="mt-0.5 leading-relaxed text-muted-ink">
                    {check.detail}
                  </p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs text-muted-ink tabular-nums">
                {check.durationMs}ms
              </span>
            </div>
          ))}
        </div>

        {verification.activeSettingsSummary.length > 0 && (
          <>
            <div className="border-y border-rail bg-canvas/50 px-4 py-2 text-xs font-medium text-muted-ink">
              Ringkasan pengaturan aktif (
              {verification.activeSettingsSummary.length})
            </div>
            <div className="divide-y divide-rail">
              {verification.activeSettingsSummary.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs"
                >
                  <span className="font-medium text-ink">{item.label}</span>
                  <span className="truncate font-mono text-xs text-muted-ink tabular-nums">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Frame 4 Footer: Secondary 3D "Uji Ulang" (44px) + Ghost "Batalkan Konfigurasi (Rollback)" (min 44px) */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-rail bg-surface px-4 py-3">
        <Button
          type="button"
          variant="forgeSecondary"
          disabled={!canRetestOrRollback}
          onClick={onRetest}
          className="h-11 rounded-[9px] px-5 text-sm"
        >
          {isRetesting ? (
            <>
              <CircleNotch
                weight="bold"
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>Menguji...</span>
            </>
          ) : (
            "Uji Ulang"
          )}
        </Button>

        <button
          type="button"
          disabled={!canRetestOrRollback}
          onClick={onManualRollback}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium text-muted-ink transition-colors motion-reduce:transition-none hover:text-status-risk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isRollingBack ? (
            <>
              <CircleNotch
                weight="bold"
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>Membatalkan...</span>
            </>
          ) : (
            "Batalkan Konfigurasi (Rollback)"
          )}
        </button>
      </div>
    </div>
  );
}
