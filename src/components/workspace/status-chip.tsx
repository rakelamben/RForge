import * as React from "react";
import type { AgentSessionStatus } from "@/db/schema";
import { cn } from "@/lib/utils";

export interface StatusChipProps {
  status: AgentSessionStatus | null;
  isReadOnlyAnswer?: boolean;
}

const STATUS_META: Partial<
  Record<
    AgentSessionStatus,
    { label: string; tone: "neutral" | "amber" | "pass" | "risk"; pulse?: boolean }
  >
> = {
  INSPECTING: {
    label: "Memeriksa router...",
    tone: "neutral",
    pulse: true,
  },
  AWAIT_CLARIFY: {
    label: "Menunggu klarifikasi",
    tone: "amber",
  },
  PLANNING: {
    label: "Menyusun rencana...",
    tone: "neutral",
    pulse: true,
  },
  VALIDATING: {
    label: "Memvalidasi rencana...",
    tone: "neutral",
    pulse: true,
  },
  AWAIT_APPROVAL: {
    label: "Menunggu persetujuan",
    tone: "amber",
  },
  APPLYING: {
    label: "Menerapkan config...",
    tone: "neutral",
    pulse: true,
  },
  VERIFYING: {
    label: "Memverifikasi...",
    tone: "neutral",
    pulse: true,
  },
  ROLLING_BACK: {
    label: "Membatalkan config...",
    tone: "risk",
    pulse: true,
  },
  DONE: {
    label: "Terverifikasi",
    tone: "pass",
  },
  DONE_WITH_WARNING: {
    label: "Aktif · Peringatan",
    tone: "amber",
  },
  ROLLED_BACK: {
    label: "Di-rollback",
    tone: "risk",
  },
  REJECTED: {
    label: "Ditolak",
    tone: "neutral",
  },
  CANCELLED: {
    label: "Dibatalkan",
    tone: "neutral",
  },
  STALE: {
    label: "Perlu periksa ulang",
    tone: "amber",
  },
  FAILED: {
    label: "Gagal",
    tone: "risk",
  },
};

const TONE_CLASSES = {
  neutral: "border-hairline bg-subtle text-muted-ink",
  amber: "border-status-warn/30 bg-status-warn-bg text-status-warn",
  pass: "border-status-pass/30 bg-status-pass-bg text-status-pass",
  risk: "border-status-risk/30 bg-status-risk-bg text-status-risk",
} as const;

export function StatusChip({
  status,
  isReadOnlyAnswer = false,
}: StatusChipProps) {
  // Per docs/05-ui-design-system.md §5.3 #1: hidden for read-only answer sessions
  if (!status || (status === "DONE" && isReadOnlyAnswer)) {
    return null;
  }

  const meta = STATUS_META[status];
  if (!meta) return null;

  return (
    <span
      data-slot="status-chip"
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium",
        TONE_CLASSES[meta.tone]
      )}
    >
      {meta.pulse && (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none"
        />
      )}
      <span>{meta.label}</span>
    </span>
  );
}
