"use client";

import * as React from "react";
import { Dialog, DropdownMenu } from "radix-ui";
import {
  DotsThreeVertical,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  Warning,
  X,
} from "@phosphor-icons/react";
import type {
  SessionListItem,
  SidebarOperationalGroup,
} from "@/lib/agent/schemas";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/workspace/sign-out-button";
import { ThemeSwitcherPill } from "@/components/workspace/theme-switcher-pill";
import { cn } from "@/lib/utils";

export interface SessionSidebarProps {
  open: boolean;
  userName: string;
  sessions?: SessionListItem[];
  activeSessionId?: string | null;
  isLoadingSessions?: boolean;
  sessionsError?: string | null;
  searchOpen?: boolean;
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
  onCloseSearch?: () => void;
  onSelectSession?: (session: SessionListItem) => void;
  onRenameSession?: (sessionId: string, nextTitle: string) => Promise<boolean>;
  onDeleteSession?: (sessionId: string) => Promise<boolean>;
  onRetryLoadSessions?: () => void;
  onNewSession: () => void;
  onCloseMobile: () => void;
}

const SIDEBAR_GROUPS: Array<{
  key: SidebarOperationalGroup;
  label: string;
}> = [
  { key: "running", label: "Berjalan" },
  { key: "needs_action", label: "Perlu tindakan" },
  { key: "history", label: "Riwayat" },
];

function getUserInitials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "RF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

interface SidebarColumnProps {
  userName: string;
  initials: string;
  sessions: SessionListItem[];
  filteredSessions: SessionListItem[];
  activeSessionId: string | null;
  isLoadingSessions: boolean;
  sessionsError: string | null;
  searchOpen: boolean;
  searchQuery: string;
  onSearchQueryChange?: (value: string) => void;
  onCloseSearch?: () => void;
  onSelectSession?: (session: SessionListItem) => void;
  onRequestRename: (session: SessionListItem) => void;
  onRequestDelete: (session: SessionListItem) => void;
  onRetryLoadSessions?: () => void;
  onNewSession: () => void;
  onCloseMobile?: () => void;
  variant: "desktop" | "mobile";
}

function SidebarColumn({
  userName,
  initials,
  sessions,
  filteredSessions,
  activeSessionId,
  isLoadingSessions,
  sessionsError,
  searchOpen,
  searchQuery,
  onSearchQueryChange,
  onCloseSearch,
  onSelectSession,
  onRequestRename,
  onRequestDelete,
  onRetryLoadSessions,
  onNewSession,
  onCloseMobile,
  variant,
}: SidebarColumnProps) {
  const searchInputId = React.useId();
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!searchOpen) return;
    const isDesktopViewport =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function"
        ? window.matchMedia("(min-width: 1024px)").matches
        : true;
    if (
      (variant === "desktop" && isDesktopViewport) ||
      (variant === "mobile" && !isDesktopViewport)
    ) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen, variant]);

  const grouped = SIDEBAR_GROUPS.map((g) => ({
    ...g,
    items: filteredSessions.filter((s) => s.group === g.key),
  })).filter((g) => g.items.length > 0);

  const hasQuery = searchQuery.trim().length > 0;

  return (
    <aside
      aria-label="Riwayat sesi"
      className="flex h-full w-[252px] shrink-0 flex-col justify-between border-r border-rail bg-surface"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Top New Session Button */}
        <div className="flex shrink-0 items-center gap-2 px-4 pt-4 pb-2.5">
          <Button
            type="button"
            variant="forgeSecondary"
            onClick={() => {
              onNewSession();
              onCloseMobile?.();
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

        {/* Instant Search Filter (toggled via Top Header Search icon) */}
        {(searchOpen || hasQuery) && onSearchQueryChange && (
          <div className="shrink-0 px-4 pb-2.5">
            <label htmlFor={searchInputId} className="sr-only">
              Cari judul sesi
            </label>
            <div className="relative flex items-center">
              <MagnifyingGlass
                weight="bold"
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-ink"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                id={searchInputId}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Cari judul sesi..."
                className="h-11 w-full rounded-[8px] border border-hairline bg-input-bg pr-10 pl-8 text-xs text-ink placeholder:text-faint-ink outline-none transition-colors motion-reduce:transition-none focus:border-ink focus:ring-2 focus:ring-forge-primary/30"
              />
              {(hasQuery || onCloseSearch) && (
                <button
                  type="button"
                  aria-label={
                    hasQuery
                      ? "Bersihkan pencarian sesi"
                      : "Tutup pencarian sesi"
                  }
                  onClick={() => {
                    if (hasQuery) {
                      onSearchQueryChange("");
                      searchInputRef.current?.focus();
                    } else {
                      onCloseSearch?.();
                    }
                  }}
                  className="absolute right-0.5 flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-muted-ink transition-colors motion-reduce:transition-none hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
                >
                  <X weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Session List */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-1.5">
          {isLoadingSessions && sessions.length === 0 ? (
            <div className="space-y-2 px-1 py-1" aria-busy="true">
              <p className="text-xs font-medium text-muted-ink">Riwayat sesi</p>
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-8 animate-pulse rounded-[7px] bg-subtle motion-reduce:animate-none"
                />
              ))}
            </div>
          ) : sessionsError && sessions.length === 0 ? (
            <div className="mx-1 rounded-[9px] border border-rail bg-input-bg px-3 py-3 text-xs">
              <p className="font-medium text-ink">Gagal memuat riwayat sesi</p>
              <p className="mt-1 leading-relaxed text-muted-ink">
                {sessionsError}
              </p>
              {onRetryLoadSessions && (
                <button
                  type="button"
                  onClick={onRetryLoadSessions}
                  className="mt-2.5 inline-flex min-h-11 cursor-pointer items-center rounded-md border border-hairline bg-surface px-3.5 text-xs font-medium text-ink transition-colors motion-reduce:transition-none hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
                >
                  Muat ulang
                </button>
              )}
            </div>
          ) : sessions.length === 0 ? (
            <div className="flex flex-col gap-2 px-1 py-1">
              <p className="text-xs font-medium text-muted-ink">Riwayat sesi</p>
              <div className="rounded-[9px] border border-rail bg-input-bg px-3 py-3.5">
                <p className="text-[12.5px] font-semibold text-muted-ink">
                  Belum ada sesi
                </p>
                <p className="mt-1 text-xs leading-[1.48] text-muted-ink">
                  Tulis brief atau pilih preset untuk memulai sesi pertama.
                </p>
              </div>
            </div>
          ) : grouped.length === 0 && hasQuery ? (
            <div className="mx-1 rounded-[9px] border border-rail bg-input-bg px-3 py-3 text-xs">
              <p className="font-medium text-muted-ink">
                Tidak ada sesi yang cocok dengan &ldquo;{searchQuery.trim()}
                &rdquo;.
              </p>
              {onSearchQueryChange && (
                <button
                  type="button"
                  onClick={() => onSearchQueryChange("")}
                  className="mt-1 inline-flex min-h-11 cursor-pointer items-center rounded-md px-1 text-xs font-medium text-ink underline decoration-hairline underline-offset-4 transition-colors motion-reduce:transition-none hover:text-forge-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
                >
                  Hapus filter pencarian
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4 py-1">
              {grouped.map((group) => (
                <div key={group.key} className="space-y-1">
                  <p className="px-2 text-xs font-medium text-muted-ink">
                    {group.label}
                  </p>
                  <ul className="space-y-0.5">
                    {group.items.map((item) => {
                      const isActive = item.id === activeSessionId;
                      return (
                        <li
                          key={item.id}
                          className={cn(
                            "group relative flex items-center rounded-[8px] transition-colors motion-reduce:transition-none",
                            isActive
                              ? "bg-subtle text-ink"
                              : "text-ink/90 hover:bg-subtle/75"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSession?.(item);
                              onCloseMobile?.();
                            }}
                            aria-current={isActive ? "page" : undefined}
                            title={item.title}
                            className={cn(
                              "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center rounded-[8px] py-2 pr-11 pl-2.5 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50",
                              isActive ? "font-semibold text-ink" : "font-normal"
                            )}
                          >
                            <span className="truncate">{item.title}</span>
                          </button>

                          <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                              <button
                                type="button"
                                aria-label={`Aksi untuk sesi ${item.title}`}
                                className={cn(
                                  "absolute right-0.5 flex h-11 w-10 cursor-pointer items-center justify-center rounded-[6px] text-muted-ink transition-opacity motion-reduce:transition-none hover:bg-surface hover:text-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 data-[state=open]:opacity-100",
                                  isActive
                                    ? "opacity-100"
                                    : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
                                )}
                              >
                                <DotsThreeVertical
                                  weight="bold"
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </button>
                            </DropdownMenu.Trigger>

                            <DropdownMenu.Portal>
                              <DropdownMenu.Content
                                align="end"
                                sideOffset={4}
                                className="z-50 min-w-[164px] rounded-xl border border-hairline bg-surface p-1 shadow-lg"
                              >
                                <DropdownMenu.Item
                                  onSelect={() => onRequestRename(item)}
                                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-medium text-ink outline-none focus:bg-subtle"
                                >
                                  <PencilSimple
                                    weight="bold"
                                    className="h-3.5 w-3.5 text-muted-ink"
                                    aria-hidden="true"
                                  />
                                  <span>Ubah nama</span>
                                </DropdownMenu.Item>

                                <DropdownMenu.Item
                                  disabled={!item.canDelete}
                                  onSelect={() => {
                                    if (item.canDelete) {
                                      onRequestDelete(item);
                                    }
                                  }}
                                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-medium text-status-risk outline-none focus:bg-status-risk-bg data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45"
                                >
                                  <Trash
                                    weight="bold"
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {item.canDelete
                                      ? "Hapus"
                                      : "Hapus (sedang berjalan)"}
                                  </span>
                                </DropdownMenu.Item>
                              </DropdownMenu.Content>
                            </DropdownMenu.Portal>
                          </DropdownMenu.Root>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer: Sun/Moon Pill + Direct Username + Icon-Only SignOut */}
      <div className="flex shrink-0 flex-col gap-3.5 px-4 pt-3 pb-4">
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
}

export function SessionSidebar({
  open,
  userName,
  sessions = [],
  activeSessionId = null,
  isLoadingSessions = false,
  sessionsError = null,
  searchOpen = false,
  searchQuery = "",
  onSearchQueryChange,
  onCloseSearch,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onRetryLoadSessions,
  onNewSession,
  onCloseMobile,
}: SessionSidebarProps) {
  const [renameTarget, setRenameTarget] =
    React.useState<SessionListItem | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [isSubmittingRename, setIsSubmittingRename] = React.useState(false);

  const [deleteTarget, setDeleteTarget] =
    React.useState<SessionListItem | null>(null);
  const [isSubmittingDelete, setIsSubmittingDelete] = React.useState(false);

  const renameInputId = React.useId();

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredSessions = React.useMemo(
    () =>
      normalizedQuery
        ? sessions.filter((s) =>
            s.title.toLowerCase().includes(normalizedQuery)
          )
        : sessions,
    [normalizedQuery, sessions]
  );

  function openRenameDialog(item: SessionListItem) {
    setRenameTarget(item);
    setRenameDraft(item.title);
  }

  async function handleConfirmRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !onRenameSession || isSubmittingRename) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    setIsSubmittingRename(true);
    try {
      const ok = await onRenameSession(renameTarget.id, trimmed);
      if (ok) {
        setRenameTarget(null);
      }
    } finally {
      setIsSubmittingRename(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !onDeleteSession || isSubmittingDelete) return;
    setIsSubmittingDelete(true);
    try {
      const ok = await onDeleteSession(deleteTarget.id);
      if (ok) {
        setDeleteTarget(null);
      }
    } finally {
      setIsSubmittingDelete(false);
    }
  }

  const initials = getUserInitials(userName);

  const sharedColumnProps = {
    userName,
    initials,
    sessions,
    filteredSessions,
    activeSessionId,
    isLoadingSessions,
    sessionsError,
    searchOpen,
    searchQuery,
    onSearchQueryChange,
    onCloseSearch,
    onSelectSession,
    onRequestRename: openRenameDialog,
    onRequestDelete: setDeleteTarget,
    onRetryLoadSessions,
    onNewSession,
    onCloseMobile,
  };

  const isDeleteActiveConfig = Boolean(
    deleteTarget?.hasActiveConfig ||
      deleteTarget?.status === "DONE" ||
      deleteTarget?.status === "DONE_WITH_WARNING"
  );

  return (
    <>
      {open && (
        <>
          {/* Desktop in-flow collapsible sidebar (stays open on session click) */}
          <div className="hidden h-full lg:flex">
            <SidebarColumn
              {...sharedColumnProps}
              onCloseMobile={undefined}
              variant="desktop"
            />
          </div>

          {/* Mobile (<1024px) overlay drawer so 390px canvas is never squeezed */}
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <button
              type="button"
              aria-label="Tutup overlay sidebar"
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            />
            <div className="relative z-10 h-full shadow-2xl">
              <SidebarColumn
                {...sharedColumnProps}
                onCloseMobile={onCloseMobile}
                variant="mobile"
              />
            </div>
          </div>
        </>
      )}

      {/* Rename Session Dialog (mounted once) */}
      <Dialog.Root
        open={Boolean(renameTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !isSubmittingRename) {
            setRenameTarget(null);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-hairline bg-surface p-5 shadow-2xl outline-none">
            <Dialog.Title className="text-base font-bold text-ink">
              Ubah nama sesi
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-xs text-muted-ink">
              Berikan nama singkat agar riwayat konfigurasi mudah ditemukan.
            </Dialog.Description>

            <form onSubmit={handleConfirmRename} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor={renameInputId}
                  className="block text-xs font-medium text-ink"
                >
                  Judul sesi
                </label>
                <input
                  id={renameInputId}
                  type="text"
                  maxLength={80}
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  autoFocus
                  className="mt-1.5 h-11 w-full rounded-[8px] border border-hairline bg-input-bg px-3 text-sm text-ink outline-none transition-colors motion-reduce:transition-none focus:border-ink focus:ring-2 focus:ring-forge-primary/30"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <Button
                  type="button"
                  variant="forgeSecondary"
                  disabled={isSubmittingRename}
                  onClick={() => setRenameTarget(null)}
                  className="h-11 rounded-[9px] px-4 text-sm"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="forgePrimary"
                  disabled={isSubmittingRename || !renameDraft.trim()}
                  className="h-11 rounded-[9px] px-5 text-sm"
                >
                  {isSubmittingRename ? "Menyimpan..." : "Simpan"}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Safe Delete Session Confirmation Dialog (mounted once) */}
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !isSubmittingDelete) {
            setDeleteTarget(null);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-hairline bg-surface p-5 shadow-2xl outline-none">
            <Dialog.Title className="text-base font-bold text-ink">
              Hapus riwayat sesi?
            </Dialog.Title>
            <Dialog.Description className="mt-1.5 text-xs leading-relaxed text-muted-ink">
              Riwayat percakapan{" "}
              <strong className="font-semibold text-ink">
                &ldquo;{deleteTarget?.title}&rdquo;
              </strong>{" "}
              akan dihapus secara permanen dari daftar sesi Anda.
            </Dialog.Description>

            {isDeleteActiveConfig && (
              <div
                role="note"
                className="mt-3.5 flex items-start gap-2 rounded-lg border-l-4 border-l-status-warn bg-status-warn-bg px-3 py-2.5 text-xs leading-relaxed text-status-warn"
              >
                <Warning
                  weight="bold"
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <p>
                  <strong className="font-semibold">Perhatian:</strong>{" "}
                  Menghapus riwayat sesi <strong>tidak menghapus</strong>{" "}
                  konfigurasi yang sudah aktif di router. Gunakan{" "}
                  <strong>Batalkan Konfigurasi (Rollback)</strong> pada tab
                  Config Test bila ingin mencabut pengaturan di router.
                </p>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="forgeSecondary"
                disabled={isSubmittingDelete}
                onClick={() => setDeleteTarget(null)}
                className="h-11 rounded-[9px] px-4 text-sm"
              >
                Batal
              </Button>
              <button
                type="button"
                disabled={isSubmittingDelete}
                onClick={() => {
                  void handleConfirmDelete();
                }}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-[9px] bg-forge-primary-depth px-5 text-sm font-semibold text-white transition-all motion-reduce:transition-none hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmittingDelete ? "Menghapus..." : "Hapus Riwayat"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
