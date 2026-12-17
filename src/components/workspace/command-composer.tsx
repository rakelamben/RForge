"use client";

import * as React from "react";
import { DropdownMenu, Tooltip } from "radix-ui";
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  CaretDown,
  Check,
  CircleNotch,
  Plus,
  TerminalWindow,
  WifiSlash,
} from "@phosphor-icons/react";
import type { RouterTargetId } from "@/db/schema";
import type { PublicRouterInfo } from "@/lib/router/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface CommandComposerProps {
  routers: PublicRouterInfo[];
  selectedRouter: PublicRouterInfo | null;
  onSelectRouter: (id: RouterTargetId) => void;
  routerLocked?: boolean;
  isCheckingRouters: boolean;
  isStreaming?: boolean;
  streamingLabel?: string;
  onRefreshRouters: () => void;
  onOpenBootstrap: () => void;
  onResetSandbox: () => void;
  isResettingSandbox?: boolean;
  brief: string;
  onBriefChange: (value: string) => void;
  onSubmit: (e?: React.FormEvent) => void;
  placeholder?: string;
  submitLabel?: string;
  submitVariant?: "forgePrimary" | "forgeSecondary";
  revisionCounterLabel?: string;
  revisionLimitNote?: string;
  modelDisplayLabel: string;
  fallbackTriggered?: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

export function CommandComposer({
  routers,
  selectedRouter,
  onSelectRouter,
  routerLocked = false,
  isCheckingRouters,
  isStreaming = false,
  streamingLabel = "Memproses...",
  onRefreshRouters,
  onOpenBootstrap,
  onResetSandbox,
  isResettingSandbox = false,
  brief,
  onBriefChange,
  onSubmit,
  placeholder = "Tulis kebutuhan jaringan atau tanyakan status router... Contoh: Buat 2 subnet untuk kos (penghuni & tamu limit 5M), isolasi tamu dari LAN.",
  submitLabel = "Kirim",
  submitVariant = "forgePrimary",
  revisionCounterLabel,
  revisionLimitNote,
  modelDisplayLabel,
  fallbackTriggered = false,
  textareaRef,
}: CommandComposerProps) {
  const routerSelectDisabled = isCheckingRouters || routerLocked || isStreaming;
  const canSend = Boolean(
    brief.trim() && selectedRouter?.online && !isCheckingRouters && !isStreaming
  );

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSubmit();
      }
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="w-full max-w-[688px] overflow-hidden rounded-[14px] border border-hairline bg-surface shadow-[0_10px_28px_rgba(13,13,13,0.08),0_1px_2px_rgba(13,13,13,0.05)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
    >
      {/* Context Ribbon */}
      <div className="flex min-h-[40px] flex-wrap items-center justify-between gap-2 border-b border-rail bg-subtle px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          {/* Router Selector Pill (ONLY pill in Context Ribbon) */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild disabled={routerSelectDisabled}>
              <button
                type="button"
                disabled={routerSelectDisabled}
                aria-busy={isCheckingRouters}
                aria-label="Pilih target router MikroTik"
                className="inline-flex h-[28px] cursor-pointer items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas disabled:cursor-wait disabled:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
              >
                {isCheckingRouters ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-[7px] w-[7px] shrink-0 animate-pulse rounded-full bg-status-warn motion-reduce:animate-none"
                    />
                    <span className="animate-pulse font-mono text-xs font-medium text-muted-ink motion-reduce:animate-none">
                      Checking...
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-[7px] w-[7px] shrink-0 rounded-full",
                        selectedRouter?.online
                          ? "bg-status-pass"
                          : "bg-status-skip"
                      )}
                    />
                    <span className="max-w-[165px] truncate">
                      {selectedRouter?.label ?? "Pilih Router"}
                    </span>
                    {selectedRouter?.online && selectedRouter.version && (
                      <span className="font-mono text-xs font-normal text-muted-ink">
                        v{selectedRouter.version}
                      </span>
                    )}
                    {selectedRouter && !selectedRouter.online && (
                      <span className="font-mono text-xs font-normal text-status-skip">
                        Offline
                      </span>
                    )}
                  </>
                )}
                <CaretDown
                  weight="bold"
                  className="h-3 w-3 text-muted-ink"
                  aria-hidden="true"
                />
              </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="start"
                sideOffset={6}
                className="z-50 min-w-[270px] rounded-xl border border-hairline bg-surface p-1.5 shadow-xl"
              >
                <DropdownMenu.Label className="px-2.5 py-1.5 text-xs font-medium text-muted-ink">
                  Target Router (Server Registry)
                </DropdownMenu.Label>
                {routers.map((router) => {
                  const isSelected = router.id === selectedRouter?.id;
                  return (
                    <DropdownMenu.Item
                      key={router.id}
                      onSelect={() => onSelectRouter(router.id)}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-ink outline-none focus:bg-subtle"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "h-2 w-2 shrink-0 rounded-full",
                            router.online
                              ? "bg-status-pass"
                              : "bg-status-skip"
                          )}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">
                            {router.label}
                          </p>
                          <p className="flex items-center gap-1.5 font-mono text-xs text-muted-ink">
                            <span>
                              {router.online
                                ? `Online${router.version ? ` · v${router.version}` : ""}`
                                : "Offline"}
                            </span>
                            {!router.hasWifi && (
                              <span className="inline-flex items-center gap-0.5 text-muted-ink">
                                &middot;
                                <WifiSlash
                                  weight="bold"
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                No WiFi
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      {isSelected && (
                        <Check
                          weight="bold"
                          className="h-3.5 w-3.5 shrink-0 text-forge-primary"
                          aria-hidden="true"
                        />
                      )}
                    </DropdownMenu.Item>
                  );
                })}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>

          {/* Refresh Icon-Only Button */}
          <button
            type="button"
            onClick={onRefreshRouters}
            disabled={isCheckingRouters || isStreaming}
            aria-label="Segarkan status router"
            title="Cek ulang status router"
            className="flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-[6px] text-muted-ink transition-colors hover:bg-surface hover:text-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
          >
            <ArrowsClockwise
              weight="bold"
              className={cn(
                "h-3.5 w-3.5",
                isCheckingRouters && "animate-spin motion-reduce:animate-none"
              )}
              aria-hidden="true"
            />
          </button>

          {revisionCounterLabel && (
            <>
              <span aria-hidden="true" className="h-[13px] w-px bg-hairline" />
              <span className="font-mono text-xs font-medium text-muted-ink tabular-nums">
                {revisionCounterLabel}
              </span>
            </>
          )}
        </div>

        {/* Borderless Ghost Links: Script Bootstrap | Reset Sandbox */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenBootstrap}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-xs font-medium text-muted-ink transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
          >
            <TerminalWindow
              weight="bold"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            />
            <span>Script Bootstrap</span>
          </button>

          <span aria-hidden="true" className="h-[13px] w-px bg-hairline" />

          <button
            type="button"
            onClick={onResetSandbox}
            disabled={isStreaming || isResettingSandbox}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-xs font-medium text-muted-ink transition-colors motion-reduce:transition-none hover:text-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
          >
            <ArrowCounterClockwise
              weight="bold"
              className={cn(
                "h-3.5 w-3.5",
                isResettingSandbox && "animate-spin motion-reduce:animate-none"
              )}
              aria-hidden="true"
            />
            <span>{isResettingSandbox ? "Mereset..." : "Reset Sandbox"}</span>
          </button>
        </div>
      </div>

      {/* Offline Warning Banner */}
      {!isCheckingRouters && selectedRouter && !selectedRouter.online && (
        <div
          role="status"
          className="border-b border-rail bg-status-warn-bg px-4 py-2 text-xs text-status-warn"
        >
          Router{" "}
          <strong className="font-semibold">{selectedRouter.label}</strong>{" "}
          tidak terjangkau. Pastikan VM/VPS aktif lalu klik segarkan, atau pilih
          Sandbox Simulasi (Mock).
        </div>
      )}

      {/* Revision Limit Notice (keeps input open for ask_about_plan / cancel) */}
      {revisionLimitNote && (
        <div
          role="status"
          className="border-b border-rail bg-subtle px-4 py-2 text-xs text-muted-ink"
        >
          {revisionLimitNote}
        </div>
      )}

      {/* Textarea & Bottom Composer Toolbar */}
      <div className="flex flex-col gap-4 px-[18px] pt-4 pb-3.5">
        <textarea
          ref={textareaRef}
          rows={3}
          value={brief}
          disabled={isStreaming}
          onChange={(e) => onBriefChange(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Tulis kebutuhan jaringan atau tanyakan status router"
          placeholder={placeholder}
          className="w-full resize-none bg-transparent text-[14.5px] leading-[1.55] text-ink placeholder:text-muted-ink/75 outline-none disabled:opacity-60"
        />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {/* Muted + Button Reserved for Future Media Upload */}
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <span
                  tabIndex={0}
                  className="inline-flex rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
                >
                  <button
                    type="button"
                    disabled
                    aria-label="Lampiran media belum didukung di v1"
                    className="flex h-[32px] w-[32px] cursor-not-allowed items-center justify-center rounded-[8px] border border-rail bg-input-bg text-faint-ink"
                  >
                    <Plus
                      weight="bold"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                  </button>
                </span>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={6}
                  className="z-50 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink shadow-md"
                >
                  Lampiran media belum didukung di v1
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>

            {/* Read-Only Model Badge (+ fallback indicator if active) */}
            <span className="inline-flex items-center gap-1.5 px-1 font-mono text-xs font-medium text-muted-ink">
              <span>{modelDisplayLabel}</span>
              {fallbackTriggered && (
                <span className="rounded bg-status-warn-bg px-1.5 py-0.5 text-xs font-medium text-status-warn">
                  Fallback
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-ink sm:inline">
              Enter untuk kirim
            </span>
            {/* Compact 36px CTA: Secondary during AWAIT_APPROVAL so Approve & Apply stays the sole Primary #FF1E01 CTA */}
            <Button
              type="submit"
              variant={submitVariant}
              disabled={!canSend}
              className="h-9 rounded-[9px] px-5 text-[13.5px]"
            >
              {isStreaming ? (
                <>
                  <CircleNotch
                    weight="bold"
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <span>{streamingLabel}</span>
                </>
              ) : (
                submitLabel
              )}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
