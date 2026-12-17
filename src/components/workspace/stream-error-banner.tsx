"use client";

import * as React from "react";
import { ArrowClockwise, ShieldWarning } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export interface StreamErrorBannerProps {
  message: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * Shared error alert banner complying with docs/05-ui-design-system.md §3.3 & §9:
 * 4px left border #911100 + ShieldWarning icon cue + text + retry button.
 */
export function StreamErrorBanner({
  message,
  onRetry,
  className = "",
}: StreamErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`flex items-center justify-between gap-3 rounded-xl border-l-4 border-forge-primary-depth bg-status-risk-bg px-4 py-3 text-xs text-status-risk ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <ShieldWarning
          weight="bold"
          className="mt-0.5 h-4 w-4 shrink-0"
          aria-hidden="true"
        />
        <span className="leading-relaxed">{message}</span>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <ArrowClockwise
            weight="bold"
            className="h-3.5 w-3.5"
            aria-hidden="true"
          />
          <span>Coba Lagi</span>
        </Button>
      )}
    </div>
  );
}
