"use client";

import * as React from "react";
import { Collapsible } from "radix-ui";
import {
  CaretRight,
  CheckCircle,
  CircleNotch,
  MagnifyingGlass,
  Network,
  Pulse,
  ShieldCheck,
  Warning,
} from "@phosphor-icons/react";
import type { ActiveToolProgress } from "@/hooks/use-agent-session-stream";
import { cn } from "@/lib/utils";

export interface ToolCallSummaryProps {
  tools: ActiveToolProgress[];
  isRunning: boolean;
  phaseMessage: string;
  validationNote?: string;
}

function renderToolIcon(toolName: string) {
  switch (toolName) {
    case "get_topology":
      return (
        <Network weight="bold" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      );
    case "get_security_and_qos":
      return (
        <ShieldCheck
          weight="bold"
          className="h-3.5 w-3.5 shrink-0"
          aria-hidden="true"
        />
      );
    case "run_ping_check":
      return (
        <Pulse weight="bold" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      );
    default:
      return (
        <MagnifyingGlass
          weight="bold"
          className="h-3.5 w-3.5 shrink-0"
          aria-hidden="true"
        />
      );
  }
}

/**
 * 1-line borderless collapsible summary per docs/05-ui-design-system.md §5.3 #2 & §6 #2.
 */
export function ToolCallSummary({
  tools,
  isRunning,
  phaseMessage,
  validationNote,
}: ToolCallSummaryProps) {
  const [open, setOpen] = React.useState(false);

  const totalMs = tools.reduce((sum, t) => sum + (t.durationMs ?? 0), 0);
  const warningCount = tools.reduce(
    (sum, t) => sum + (t.warnings?.length ?? 0),
    0
  );
  const hasError = tools.some((t) => t.status === "error");
  const runningTool = tools.find((t) => t.status === "running");

  const summaryLabel = isRunning
    ? runningTool
      ? `${runningTool.label}...`
      : phaseMessage || "Memeriksa router..."
    : `${validationNote ? "Memeriksa router & validasi" : "Memeriksa router"} · ${tools.length} tool${validationNote ? ` · ${validationNote}` : ""}${warningCount > 0 ? ` · ${warningCount} catatan` : ""}${totalMs > 0 ? ` · ${totalMs}ms` : ""}`;

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="w-full">
      <Collapsible.Trigger asChild>
        <button
          type="button"
          className="group inline-flex cursor-pointer items-center gap-2 rounded-md py-1 text-left text-xs font-medium text-muted-ink transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
        >
          {isRunning ? (
            <CircleNotch
              weight="bold"
              className="h-3.5 w-3.5 shrink-0 animate-spin text-forge-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : hasError ? (
            <Warning
              weight="bold"
              className="h-3.5 w-3.5 shrink-0 text-status-risk"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle
              weight="bold"
              className="h-3.5 w-3.5 shrink-0 text-status-pass"
              aria-hidden="true"
            />
          )}

          <span className="font-mono text-xs">{summaryLabel}</span>

          {tools.length > 0 && (
            <CaretRight
              weight="bold"
              className={cn(
                "h-3 w-3 shrink-0 text-faint-ink transition-transform motion-reduce:transition-none",
                open && "rotate-90"
              )}
              aria-hidden="true"
            />
          )}
        </button>
      </Collapsible.Trigger>

      {tools.length > 0 && (
        <Collapsible.Content className="mt-1.5 ml-1.5 border-l border-rail pl-3.5">
          <ul className="space-y-2 py-1">
            {tools.map((tool, index) => (
              <li
                key={`${tool.toolName}-${index}`}
                className="flex flex-col gap-0.5 text-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 text-ink">
                    <span className="text-muted-ink">
                      {renderToolIcon(tool.toolName)}
                    </span>
                    <span className="font-medium">{tool.label}</span>
                  </div>
                  {tool.durationMs !== undefined && (
                    <span className="font-mono text-xs text-muted-ink">
                      {tool.durationMs}ms
                    </span>
                  )}
                </div>
                {tool.summary && (
                  <p className="pl-5 text-xs text-muted-ink">{tool.summary}</p>
                )}
                {tool.warnings &&
                  tool.warnings.map((w) => (
                    <p
                      key={w}
                      className="pl-5 text-xs font-medium text-status-warn"
                    >
                      Catatan: {w}
                    </p>
                  ))}
              </li>
            ))}
          </ul>
        </Collapsible.Content>
      )}
    </Collapsible.Root>
  );
}
