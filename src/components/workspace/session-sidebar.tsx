"use client";

import * as React from "react";
import { Plus, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/workspace/sign-out-button";
import { ThemeSwitcherPill } from "@/components/workspace/theme-switcher-pill";

export interface SessionSidebarProps {
  open: boolean;
  userName: string;
  onNewSession: () => void;
  onCloseMobile: () => void;
}

function getUserInitials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "RF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function SessionSidebar({
  open,
  userName,
  onNewSession,
  onCloseMobile,
}: SessionSidebarProps) {
  if (!open) return null;

  const initials = getUserInitials(userName);

  const sidebarContent = (
    <aside
      aria-label="Riwayat sesi"
      className="flex h-full w-[252px] shrink-0 flex-col justify-between border-r border-rail bg-surface"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex items-center gap-2 px-4 pt-4 pb-3">
          <Button
            type="button"
            variant="forgeSecondary"
            onClick={() => {
              onNewSession();
              onCloseMobile();
            }}
            className="h-[38px] flex-1 rounded-[9px] text-[13px]"
          >
            <Plus weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sesi Baru</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onCloseMobile}
            aria-label="Tutup sidebar"
            className="h-8 w-8 lg:hidden"
          >
            <X weight="bold" className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-col gap-2 px-4 py-2">
          <p className="text-xs font-medium text-muted-ink">Riwayat sesi</p>
          <div className="rounded-[9px] border border-rail bg-input-bg px-3 py-3.5">
            <p className="text-[12.5px] font-semibold text-muted-ink">
              Belum ada sesi
            </p>
            <p className="mt-1 text-xs leading-[1.48] text-faint-ink">
              Tulis brief atau pilih preset untuk memulai sesi pertama.
            </p>
          </div>
        </div>
      </div>

      {/* Footer: Sun/Moon Pill + Direct Username + Icon-Only SignOut */}
      <div className="flex flex-col gap-3.5 px-4 pt-3 pb-4">
        <ThemeSwitcherPill />
        <div className="h-px w-full bg-rail" />
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              aria-hidden="true"
              className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-hairline bg-subtle text-xs font-bold text-ink"
            >
              {initials}
            </div>
            <span className="truncate text-[13px] font-semibold text-ink">
              {userName}
            </span>
          </div>
          <SignOutButton />
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop in-flow collapsible sidebar */}
      <div className="hidden h-full lg:flex">{sidebarContent}</div>

      {/* Mobile (<1024px) overlay drawer so 390px canvas is never squeezed */}
      <div className="fixed inset-0 z-40 flex lg:hidden">
        <button
          type="button"
          aria-label="Tutup overlay sidebar"
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
        />
        <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
      </div>
    </>
  );
}
