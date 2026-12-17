"use client";

import * as React from "react";
import { X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ArtifactTabDefinition {
  id: string;
  label: string;
  disabled?: boolean;
  content: React.ReactNode;
}

export interface ArtifactPaneProps {
  open: boolean;
  onClose: () => void;
  tabs?: ArtifactTabDefinition[];
  activeTabId?: string;
  onSelectTab?: (tabId: string) => void;
  footerLeft?: string;
  footerRight?: string;
}

export function ArtifactPane({
  open,
  onClose,
  tabs = [],
  activeTabId,
  onSelectTab,
  footerLeft,
  footerRight,
}: ArtifactPaneProps) {
  if (!open) return null;

  const resolvedTab =
    tabs.find((t) => t.id === activeTabId) ??
    tabs.find((t) => !t.disabled) ??
    tabs[0] ??
    null;

  const content = (
    <aside
      aria-label="Panel artifact konfigurasi"
      className="flex h-full w-full max-w-[460px] flex-col border-l border-rail bg-surface xl:w-[500px] xl:max-w-none"
    >
      {/* Mobile/Tablet Close Header */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-rail px-4 xl:hidden">
        <span className="text-xs font-semibold text-ink">Panel Artifact</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Tutup panel artifact"
          className="h-7 w-7"
        >
          <X weight="bold" className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {/* Dynamic Scalable Tab Bar */}
      {tabs.length > 0 && (
        <div
          role="tablist"
          aria-label="Tab artifact"
          className="flex h-11 shrink-0 items-end gap-5 border-b border-rail bg-surface px-4"
        >
          {tabs.map((tab) => {
            const isActive = resolvedTab?.id === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                disabled={tab.disabled}
                onClick={() => onSelectTab?.(tab.id)}
                className={cn(
                  "relative h-full cursor-pointer px-0.5 text-[13px] font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 disabled:cursor-not-allowed disabled:text-faint-ink",
                  isActive
                    ? "font-semibold text-ink"
                    : "text-muted-ink hover:text-ink"
                )}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 left-0 h-[2px] bg-ink"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Tab Content or Empty Placeholder */}
      {resolvedTab ? (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          {resolvedTab.content}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
          <p className="text-sm font-semibold text-ink">Panel Artifact</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-ink">
            Rencana perubahan (Plan &amp; Diff), hasil pengujian konfigurasi,
            dan Laporan BAST akan muncul otomatis di sini saat agen menyusun
            konfigurasi.
          </p>
        </div>
      )}

      {/* Clean Footer Bar (zero internal session IDs or Rank jargon) */}
      {(footerLeft || footerRight) && (
        <div className="flex h-10 shrink-0 items-center justify-between border-t border-rail bg-surface px-4 font-mono text-xs text-muted-ink">
          <span className="truncate">{footerLeft}</span>
          {footerRight && <span className="shrink-0">{footerRight}</span>}
        </div>
      )}
    </aside>
  );

  return (
    <>
      {/* Desktop (>=1280px) in-flow side pane */}
      <div className="hidden h-full shrink-0 xl:flex">{content}</div>

      {/* Tablet/Mobile (<1280px) overlay drawer so toggle always works */}
      <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
        <button
          type="button"
          aria-label="Tutup overlay artifact"
          onClick={onClose}
          className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
        />
        <div className="relative z-10 flex h-full w-full max-w-[460px] justify-end shadow-2xl">
          {content}
        </div>
      </div>
    </>
  );
}
