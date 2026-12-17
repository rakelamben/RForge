"use client";

import * as React from "react";
import { X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export interface ArtifactPaneProps {
  open: boolean;
  onClose: () => void;
}

export function ArtifactPane({ open, onClose }: ArtifactPaneProps) {
  if (!open) return null;

  const content = (
    <aside
      aria-label="Panel artifact konfigurasi"
      className="flex h-full w-full max-w-[460px] flex-col border-l border-rail bg-surface xl:w-[500px] xl:max-w-none"
    >
      <div className="flex h-11 items-center justify-between border-b border-rail px-4 xl:hidden">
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

      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <p className="text-sm font-semibold text-ink">Panel Artifact</p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-ink">
          Rencana perubahan (Plan &amp; Diff), hasil pengujian konfigurasi, dan
          Laporan BAST akan muncul otomatis di sini saat agen menyusun
          konfigurasi.
        </p>
      </div>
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
