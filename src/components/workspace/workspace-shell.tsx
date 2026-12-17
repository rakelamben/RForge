"use client";

import * as React from "react";
import Image from "next/image";
import { Tooltip } from "radix-ui";
import { MagnifyingGlass, SidebarSimple } from "@phosphor-icons/react";
import { toast } from "sonner";
import type { RouterTargetId } from "@/db/schema";
import {
  deriveSidebarGroup,
  isSessionDeletionBlocked,
  isValidUuid,
  MAX_CANONICAL_REVISIONS,
  type SessionListItem,
} from "@/lib/agent/schemas";
import { buildBastReportData } from "@/lib/agent/bast-report";
import type { PublicRouterInfo } from "@/lib/router/types";
import { useAgentSessionStream } from "@/hooks/use-agent-session-stream";
import { Button } from "@/components/ui/button";
import { SessionSidebar } from "@/components/workspace/session-sidebar";
import { CommandComposer } from "@/components/workspace/command-composer";
import {
  ArtifactPane,
  type ArtifactTabDefinition,
} from "@/components/workspace/artifact-pane";
import { PlanDiffPanel } from "@/components/workspace/plan-diff-panel";
import { ConfigTestPanel } from "@/components/workspace/config-test-panel";
import {
  HandoverBastPanel,
  HandoverBastPrintSheet,
} from "@/components/workspace/handover-bast-panel";
import { BootstrapScriptModal } from "@/components/workspace/bootstrap-script-modal";
import { StatusChip } from "@/components/workspace/status-chip";
import { ChatFeed } from "@/components/workspace/chat-feed";
import { StreamErrorBanner } from "@/components/workspace/stream-error-banner";
import { cn } from "@/lib/utils";

export interface WorkspaceShellProps {
  user: {
    id: string;
    name: string;
    email: string;
  };
  initialRouters: PublicRouterInfo[];
  initialSessions?: SessionListItem[];
  initialSessionsError?: string | null;
  initialProbeOnMount?: boolean;
  enableLiveSessionSync?: boolean;
  modelDisplayLabel: string;
}

const PRESET_BRIEFS = [
  {
    label: "Setup Kos 12 Kamar (2 Subnet + Isolasi)",
    prompt:
      "Setup jaringan kos 12 kamar di ether3: subnet penghuni dan subnet tamu terpisah dengan limit tamu 5M/5M, isolasi tamu dari LAN penghuni, dan blokir akses port manajemen dari subnet tamu.",
  },
  {
    label: "Audit Status & Firewall Router",
    prompt:
      "Audit kesehatan router ini sekarang: cek port interface kosong, tipe IP WAN (publik/CGNAT/Double NAT), layanan rawan seperti telnet/ftp, dan aturan firewall aktif.",
  },
  {
    label: "Limit Bandwidth Tamu 10M / 5M",
    prompt:
      "Buat segmen jaringan tamu terpisah dengan DHCP aktif, batas bandwidth download 10M dan upload 5M, serta isolasi dari jaringan utama.",
  },
] as const;

function pickPreferredRouterId(routers: PublicRouterInfo[]): RouterTargetId {
  const firstOnline = routers.find((r) => r.online);
  return firstOnline?.id ?? routers[0]?.id ?? "mock";
}

function formatModelName(raw: string | null, fallback: string): string {
  if (!raw) return fallback;
  return raw
    .split("-")
    .map((part) =>
      /^[a-z]/.test(part) ? part[0].toUpperCase() + part.slice(1) : part
    )
    .join(" ");
}

export function WorkspaceShell({
  user,
  initialRouters,
  initialSessions = [],
  initialSessionsError = null,
  initialProbeOnMount = false,
  enableLiveSessionSync = initialProbeOnMount,
  modelDisplayLabel,
}: WorkspaceShellProps) {
  const [routers, setRouters] =
    React.useState<PublicRouterInfo[]>(initialRouters);
  const [sessions, setSessions] =
    React.useState<SessionListItem[]>(initialSessions);
  const [isLoadingSessions, setIsLoadingSessions] = React.useState(false);
  const [sessionsError, setSessionsError] = React.useState<string | null>(
    initialSessionsError
  );
  const [sidebarSearchOpen, setSidebarSearchOpen] = React.useState(false);
  const [sidebarSearchQuery, setSidebarSearchQuery] = React.useState("");
  const sessionSwitchAbortRef = React.useRef<AbortController | null>(null);

  const [selectedRouterId, setSelectedRouterId] =
    React.useState<RouterTargetId>(() => pickPreferredRouterId(initialRouters));
  const [isCheckingRouters, setIsCheckingRouters] =
    React.useState(initialProbeOnMount);

  const [leftSidebarOpen, setLeftSidebarOpen] = React.useState(true);
  const [artifactOverride, setArtifactOverride] = React.useState<{
    key: string | null;
    open?: boolean;
    tabId?: string;
  }>({ key: null });
  const [bootstrapOpen, setBootstrapOpen] = React.useState(false);

  const [brief, setBrief] = React.useState("");
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const feedEndRef = React.useRef<HTMLDivElement>(null);

  const {
    state: stream,
    hydrateSession,
    renameActiveSessionTitle,
    startSession,
    sendReply,
    cancelProposal,
    rejectProposal,
    approvePlan,
    retestConfig,
    rollbackManual,
    resetSession,
  } = useAgentSessionStream();

  const [isResettingSandbox, setIsResettingSandbox] = React.useState(false);
  const [technicianName, setTechnicianName] = React.useState("");
  const [bastSelectionOverride, setBastSelectionOverride] = React.useState<{
    latestId: string | null;
    selectedId: string | null;
  }>({ latestId: null, selectedId: null });

  const selectedRouter =
    routers.find((r) => r.id === selectedRouterId) ?? routers[0] ?? null;

  const bastReports = React.useMemo(
    () =>
      stream.completedProposals.map((item, idx) =>
        buildBastReportData({
          proposalId: item.proposalId,
          sequenceNumber: idx + 1,
          routerLabel: selectedRouter?.label ?? "Router MikroTik",
          routerOsVersion: selectedRouter?.version,
          configuredAt: item.appliedAt,
          status: item.status,
          plan: item.plan,
          validation: item.validation,
          verification: item.verification,
        })
      ),
    [selectedRouter, stream.completedProposals]
  );

  // Pure derived BAST selection: auto-advances when a new Proposal #2 completes in the same session!
  const latestBastProposalId =
    bastReports[bastReports.length - 1]?.proposalId ?? null;
  const effectiveSelectedBastId =
    bastSelectionOverride.latestId === latestBastProposalId &&
    bastSelectionOverride.selectedId
      ? bastSelectionOverride.selectedId
      : latestBastProposalId;
  const activeBastReport =
    bastReports.find((r) => r.proposalId === effectiveSelectedBastId) ??
    bastReports[bastReports.length - 1] ??
    null;

  function selectBastProposal(proposalId: string) {
    setBastSelectionOverride({
      latestId: latestBastProposalId,
      selectedId: proposalId,
    });
  }

  const completedBastIds = React.useMemo(
    () => new Set(stream.completedProposals.map((p) => p.proposalId)),
    [stream.completedProposals]
  );

  const hasBastReports = bastReports.length > 0;

  const hasConfigTestData = Boolean(
    stream.appliedSteps.length > 0 ||
      stream.activeVerification ||
      stream.activeRollback ||
      stream.status === "APPLYING" ||
      stream.status === "VERIFYING" ||
      stream.status === "ROLLING_BACK"
  );

  // Pure derived artifact panel state (auto-opens on plan_ready / APPLY / Config Test / BAST, closes on reject/reset)
  const artifactContextKey = hasConfigTestData
    ? `config:${stream.sessionId ?? "none"}`
    : stream.activeProposal && stream.activeValidation
      ? `plan:${stream.activeProposal.id}-v${stream.activeProposal.version}`
      : hasBastReports
        ? `bast:${stream.sessionId ?? "none"}`
        : null;

  const overrideMatches = artifactOverride.key === artifactContextKey;
  const rightArtifactOpen =
    overrideMatches && artifactOverride.open !== undefined
      ? artifactOverride.open
      : artifactContextKey !== null;
  const activeArtifactTab =
    overrideMatches && artifactOverride.tabId !== undefined
      ? artifactOverride.tabId
      : hasConfigTestData
        ? "config-test"
        : stream.activeValidation
          ? "plan-diff"
          : hasBastReports
            ? "handover-bast"
            : "plan-diff";

  function setRightArtifactOpen(next: boolean | ((prev: boolean) => boolean)) {
    const resolved = typeof next === "function" ? next(rightArtifactOpen) : next;
    setArtifactOverride((prev) => ({
      ...(prev.key === artifactContextKey ? prev : { key: artifactContextKey }),
      key: artifactContextKey,
      open: resolved,
    }));
  }

  function setActiveArtifactTab(tabId: string) {
    setArtifactOverride((prev) => ({
      ...(prev.key === artifactContextKey ? prev : { key: artifactContextKey }),
      key: artifactContextKey,
      open: true,
      tabId,
    }));
  }

  const hasConversation = stream.feed.length > 0;
  const activeModelLabel = formatModelName(
    stream.modelUsed,
    modelDisplayLabel
  );

  // Respect prefers-reduced-motion on auto-scroll
  React.useEffect(() => {
    if (
      !hasConversation ||
      typeof feedEndRef.current?.scrollIntoView !== "function"
    ) {
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    feedEndRef.current.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
    });
  }, [hasConversation, stream.feed.length, stream.isStreaming]);

  // Sync active sessionId into URL (?session=<uuid>) for seamless browser-refresh recovery
  React.useEffect(() => {
    if (typeof window === "undefined" || !stream.sessionId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("session") !== stream.sessionId) {
      url.searchParams.set("session", stream.sessionId);
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, [stream.sessionId]);

  // Recover persisted session state on mount when ?session=<uuid> is present
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const urlSessionId = new URLSearchParams(window.location.search).get("session");
    if (!urlSessionId || !isValidUuid(urlSessionId)) return;

    const controller = new AbortController();
    void hydrateSession(urlSessionId, controller.signal).then((routerTarget) => {
      if (routerTarget && !controller.signal.aborted) {
        setSelectedRouterId(routerTarget);
      }
    });

    return () => controller.abort();
  }, [hydrateSession]);

  // Poll GET /api/sessions/[id] every 1.5s when recovering mid-APPLY / VERIFY / ROLLING_BACK
  const isInFlightRecovery =
    Boolean(stream.sessionId) &&
    !stream.isStreaming &&
    (stream.status === "APPLYING" ||
      stream.status === "VERIFYING" ||
      stream.status === "ROLLING_BACK");

  React.useEffect(() => {
    if (!isInFlightRecovery || !stream.sessionId) return;
    const sessionId = stream.sessionId;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      void hydrateSession(sessionId, controller.signal);
    }, 1500);

    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [hydrateSession, isInFlightRecovery, stream.sessionId]);

  // Non-blocking initial router probe so /workspace paints instantly
  React.useEffect(() => {
    if (!initialProbeOnMount) return;

    const controller = new AbortController();
    fetch("/api/routers", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as { routers: PublicRouterInfo[] };
      })
      .then((payload) => {
        setRouters(payload.routers);
        setSelectedRouterId((prev) => {
          const prevStillOnline = payload.routers.find(
            (r) => r.id === prev && r.online
          );
          if (prevStillOnline) return prev;
          return pickPreferredRouterId(payload.routers);
        });
      })
      .catch(() => {
        // Keep fallback initialRouters silently on abort/network hiccup
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsCheckingRouters(false);
        }
      });

    return () => controller.abort();
  }, [initialProbeOnMount]);

  const fetchSessionsList = React.useCallback(
    async (signal?: AbortSignal): Promise<SessionListItem[] | null> => {
      const res = await fetch("/api/sessions", { method: "GET", signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const payload = (await res.json()) as { sessions: SessionListItem[] };
      return signal?.aborted ? null : payload.sessions;
    },
    []
  );

  const refreshSessions = React.useCallback(
    async (signal?: AbortSignal) => {
      setIsLoadingSessions(true);
      setSessionsError(null);
      try {
        const next = await fetchSessionsList(signal);
        if (next) {
          setSessions(next);
        }
      } catch {
        if (!signal?.aborted) {
          setSessionsError("Tidak dapat memuat daftar sesi saat ini.");
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoadingSessions(false);
        }
      }
    },
    [fetchSessionsList]
  );

  // Live-sync sidebar from server after stream settles (avoids racing ahead of optimistic APPLYING)
  React.useEffect(() => {
    if (
      !enableLiveSessionSync ||
      !stream.sessionId ||
      !stream.status ||
      stream.isStreaming
    ) {
      return;
    }
    const controller = new AbortController();
    fetchSessionsList(controller.signal)
      .then((next) => {
        if (next) {
          setSessions(next);
          setSessionsError(null);
        }
      })
      .catch(() => {
        // Keep current sidebar list quietly on transient abort/network hiccup
      });
    return () => controller.abort();
  }, [
    enableLiveSessionSync,
    fetchSessionsList,
    stream.isStreaming,
    stream.sessionId,
    stream.status,
  ]);

  // Pure derived overlay: active session immediately moves into `Berjalan` & disables `Hapus`
  // during APPLYING/VERIFYING/ROLLING_BACK/rollbackManual without waiting for a server round-trip!
  const displayedSessions = React.useMemo<SessionListItem[]>(() => {
    if (!stream.sessionId || !stream.status) return sessions;
    const isMutatingNow =
      isSessionDeletionBlocked({ status: stream.status }) ||
      stream.pendingMutationAction === "rollback";
    const isRunningNow =
      stream.isStreaming ||
      stream.pendingMutationAction !== null ||
      deriveSidebarGroup({ status: stream.status }) === "running";
    const liveGroup = isRunningNow
      ? "running"
      : deriveSidebarGroup({ status: stream.status });
    const liveCanDelete = !isMutatingNow;
    const liveHasActiveConfig =
      stream.completedProposals.length > 0 ||
      stream.status === "DONE" ||
      stream.status === "DONE_WITH_WARNING";

    const existingIdx = sessions.findIndex((s) => s.id === stream.sessionId);
    if (existingIdx >= 0) {
      return sessions.map((item, idx) =>
        idx === existingIdx
          ? {
              ...item,
              title: stream.sessionTitle ?? item.title,
              status: stream.status ?? item.status,
              group: liveGroup,
              canDelete: liveCanDelete,
              hasActiveConfig: liveHasActiveConfig,
            }
          : item
      );
    }

    const synthetic: SessionListItem = {
      id: stream.sessionId,
      title: stream.sessionTitle ?? "Sesi Baru",
      routerTarget: selectedRouter?.id ?? selectedRouterId,
      status: stream.status,
      group: liveGroup,
      canDelete: liveCanDelete,
      hasActiveConfig: liveHasActiveConfig,
      updatedAt: "",
    };
    return [synthetic, ...sessions];
  }, [
    selectedRouter?.id,
    selectedRouterId,
    sessions,
    stream.completedProposals.length,
    stream.isStreaming,
    stream.pendingMutationAction,
    stream.sessionId,
    stream.sessionTitle,
    stream.status,
  ]);

  async function handleSelectSidebarSession(item: SessionListItem) {
    if (stream.isStreaming) {
      toast.info("Tunggu proses yang sedang berjalan selesai terlebih dahulu.");
      return;
    }
    // Preserve unsaved composer/BAST draft when clicking the already-active session
    if (item.id === stream.sessionId) {
      return;
    }
    sessionSwitchAbortRef.current?.abort();
    const controller = new AbortController();
    sessionSwitchAbortRef.current = controller;

    const routerTarget = await hydrateSession(item.id, controller.signal);
    if (controller.signal.aborted) return;
    if (!routerTarget) {
      toast.error("Gagal memuat riwayat sesi. Coba lagi.");
      return;
    }
    setSelectedRouterId(routerTarget);
    setBrief("");
    setTechnicianName("");
    setBastSelectionOverride({ latestId: null, selectedId: null });
    setArtifactOverride({ key: null });
  }

  async function handleRenameSidebarSession(
    sessionId: string,
    nextTitle: string
  ): Promise<boolean> {
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: nextTitle }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        session?: SessionListItem;
        error?: string;
      };
      if (!res.ok || !payload.session) {
        toast.error(payload.error ?? "Gagal mengubah nama sesi.");
        return false;
      }
      const updated = payload.session;
      // Place renamed session at top to match server `updatedAt DESC` ordering
      setSessions((prev) => [
        updated,
        ...prev.filter((item) => item.id !== sessionId),
      ]);
      if (stream.sessionId === sessionId) {
        renameActiveSessionTitle(updated.title);
      }
      toast.success("Nama sesi diperbarui.");
      return true;
    } catch {
      toast.error("Koneksi terputus saat mengubah nama sesi.");
      return false;
    }
  }

  async function handleDeleteSidebarSession(
    sessionId: string
  ): Promise<boolean> {
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => ({}))) as {
        deleted?: boolean;
        error?: string;
      };
      if (!res.ok) {
        toast.error(payload.error ?? "Gagal menghapus riwayat sesi.");
        return false;
      }
      setSessions((prev) => prev.filter((item) => item.id !== sessionId));
      if (stream.sessionId === sessionId) {
        handleResetNewSession();
      }
      toast.success("Riwayat sesi dihapus.");
      return true;
    } catch {
      toast.error("Koneksi terputus saat menghapus riwayat sesi.");
      return false;
    }
  }

  function closeLeftSidebar() {
    setLeftSidebarOpen(false);
    setSidebarSearchOpen(false);
    setSidebarSearchQuery("");
  }

  function handleToggleLeftSidebar() {
    if (leftSidebarOpen) {
      closeLeftSidebar();
    } else {
      setLeftSidebarOpen(true);
    }
  }

  function handleToggleHeaderSearch() {
    if (!leftSidebarOpen) {
      setLeftSidebarOpen(true);
      setSidebarSearchOpen(true);
      return;
    }
    if (sidebarSearchOpen) {
      setSidebarSearchOpen(false);
      setSidebarSearchQuery("");
    } else {
      setSidebarSearchOpen(true);
    }
  }

  async function refreshRouters() {
    setIsCheckingRouters(true);
    try {
      const res = await fetch("/api/routers");
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const payload = (await res.json()) as { routers: PublicRouterInfo[] };
      setRouters(payload.routers);
      toast.success("Status router diperbarui.");
    } catch {
      toast.error("Gagal memeriksa status router. Coba lagi.");
    } finally {
      setIsCheckingRouters(false);
    }
  }

  function handleSelectPreset(prompt: string) {
    setBrief(prompt);
    textareaRef.current?.focus();
  }

  function handleResetNewSession() {
    resetSession();
    setBrief("");
    setTechnicianName("");
    setBastSelectionOverride({ latestId: null, selectedId: null });
    setArtifactOverride({ key: null, open: false });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("session")) {
        url.searchParams.delete("session");
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      }
    }
    textareaRef.current?.focus();
  }

  async function handleResetSandboxClick() {
    if (!selectedRouter?.isSandbox) {
      toast.info(
        "Reset Sandbox hanya tersedia untuk target sandbox (CHR/Mock)."
      );
      return;
    }
    if (!selectedRouter.online) {
      toast.error("Router sandbox sedang offline.");
      return;
    }
    if (isResettingSandbox || stream.isStreaming) return;

    setIsResettingSandbox(true);
    try {
      const res = await fetch("/api/sandbox/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routerTarget: selectedRouter.id }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
        partial?: boolean;
      };
      if (!res.ok) {
        toast.error(payload.error ?? "Gagal mereset sandbox.");
        return;
      }
      if (payload.partial) {
        toast.warning(
          payload.message ?? "Sebagian objek sandbox gagal dibersihkan."
        );
        return;
      }
      toast.success(payload.message ?? "Reset Sandbox berhasil.");
    } catch {
      toast.error("Koneksi terputus saat menjalankan Reset Sandbox.");
    } finally {
      setIsResettingSandbox(false);
    }
  }

  async function handleSendBrief(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = brief.trim();
    if (!trimmed || stream.isStreaming) return;
    if (!selectedRouter?.online) {
      toast.error(
        "Router terpilih sedang offline. Pilih router lain atau aktifkan VM/VPS."
      );
      return;
    }

    // Keep all follow-up prompts inside the SAME session; only "+ Sesi Baru" opens a new session
    if (stream.sessionId) {
      await sendReply(trimmed, () => setBrief(""));
    } else {
      await startSession(selectedRouter.id, trimmed, () => setBrief(""));
    }
  }

  async function handleRetryLastError() {
    const failed = stream.lastFailedAction;
    if (!failed || stream.isStreaming) return;
    if (failed.kind === "reject") {
      await handleRejectPlan();
    } else if (failed.kind === "retest") {
      await handleRetestConfig();
    } else if (failed.kind === "rollback") {
      await handleManualRollback();
    } else if (failed.kind === "reply") {
      await sendReply(failed.message, () => setBrief(""));
    } else {
      await startSession(failed.routerTarget, failed.brief, () => setBrief(""));
    }
  }

  function handleQuickClarifyAnswer(answerText: string) {
    setBrief(answerText);
    textareaRef.current?.focus();
  }

  async function handleApprovePlan(options: {
    secondConfirm: boolean;
    simulateFailureLastStep: boolean;
  }) {
    // Clear any manual panel override so derived state opens Config Test during APPLYING
    // and naturally returns to Plan & Diff if pre-apply returns 409 ROUTER_LOCKED / 400.
    setArtifactOverride({ key: null });
    await approvePlan(options);
  }

  async function handleRetestConfig() {
    const ok = await retestConfig();
    if (ok) {
      toast.success("Pengujian ulang selesai.");
    }
  }

  async function handleManualRollback() {
    const ok = await rollbackManual();
    if (ok) {
      toast.info("Konfigurasi berhasil dibatalkan (Rollback Manual).");
    }
  }

  async function handleRejectPlan() {
    const ok = await rejectProposal();
    if (ok) {
      toast.info("Rencana ditolak. Tidak ada perubahan yang diterapkan.");
    }
  }

  const isAwaitingApproval = stream.status === "AWAIT_APPROVAL";
  const revisionLimitReached =
    isAwaitingApproval && stream.revisionCount >= MAX_CANONICAL_REVISIONS;

  const composerPlaceholder =
    stream.status === "AWAIT_CLARIFY"
      ? "Tulis jawaban klarifikasi Anda di sini..."
      : isAwaitingApproval
        ? 'Tulis revisi rencana... (mis. "Ubah limit tamu ke 10M" atau "Hapus subnet tamu")'
        : 'Tanyakan status router atau tulis perubahan lanjutan... (mis. "Cek daftar perangkat aktif")';

  const artifactTabs: ArtifactTabDefinition[] =
    stream.activeValidation || hasConfigTestData || hasBastReports
      ? [
          {
            id: "plan-diff",
            label: "Plan & Diff",
            disabled: !stream.activeValidation,
            content: stream.activeValidation ? (
              <PlanDiffPanel validation={stream.activeValidation} />
            ) : null,
          },
          {
            id: "config-test",
            label: "Config Test",
            disabled: !hasConfigTestData,
            content: (
              <ConfigTestPanel
                status={stream.status}
                phaseMessage={stream.phaseMessage}
                appliedSteps={stream.appliedSteps}
                rollbackSteps={stream.rollbackSteps}
                verification={stream.activeVerification}
                rollback={stream.activeRollback}
                isRetesting={stream.pendingMutationAction === "retest"}
                isRollingBack={stream.pendingMutationAction === "rollback"}
                onRetest={() => {
                  void handleRetestConfig();
                }}
                onManualRollback={() => {
                  void handleManualRollback();
                }}
              />
            ),
          },
          {
            id: "handover-bast",
            label: "Laporan BAST",
            disabled: !hasBastReports,
            content: (
              <HandoverBastPanel
                reports={bastReports}
                activeReport={activeBastReport}
                onSelectProposalId={selectBastProposal}
                technicianName={technicianName}
                onTechnicianNameChange={setTechnicianName}
              />
            ),
          },
        ]
      : [];

  return (
    <Tooltip.Provider delayDuration={200}>
      <div className="no-print flex h-screen flex-col overflow-hidden bg-canvas text-ink">
        {/* Top Header Bar (48px exact per FigCraft Frame 2) */}
        <header className="flex h-12 shrink-0 items-center border-b border-rail bg-surface">
          <div
            className={cn(
              "flex h-full shrink-0 items-center justify-between border-r border-rail px-3 pl-4 transition-[width] duration-150 motion-reduce:transition-none",
              leftSidebarOpen ? "w-auto gap-3 lg:w-[252px]" : "w-auto gap-3"
            )}
          >
            <div className="flex items-center gap-[9px]">
              <Image
                src="/rforge-logo.png"
                alt="Logo RForge"
                width={22}
                height={22}
                priority
                className="rounded-[5px]"
              />
              <span className="text-[15px] font-bold tracking-[-0.02em] text-ink">
                RForge
              </span>
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleToggleLeftSidebar}
                aria-label={
                  leftSidebarOpen ? "Tutup sidebar sesi" : "Buka sidebar sesi"
                }
                title={leftSidebarOpen ? "Tutup sidebar" : "Buka sidebar"}
                className="h-9 w-9 rounded-[6px] text-muted-ink"
              >
                <SidebarSimple
                  weight="bold"
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleToggleHeaderSearch}
                aria-label="Cari sesi"
                aria-pressed={sidebarSearchOpen && leftSidebarOpen}
                title="Cari judul sesi"
                className={cn(
                  "h-9 w-9 rounded-[6px] text-muted-ink",
                  sidebarSearchOpen && leftSidebarOpen && "bg-subtle text-ink"
                )}
              >
                <MagnifyingGlass
                  weight="bold"
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              </Button>
            </div>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-between gap-4 px-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden truncate font-mono text-xs font-medium text-muted-ink sm:inline">
                {selectedRouter?.label ?? "Router"}
              </span>
              <span
                aria-hidden="true"
                className="hidden font-mono text-xs text-faint-ink sm:inline"
              >
                /
              </span>
              <span className="truncate text-[13px] font-semibold text-ink">
                {stream.sessionTitle ?? "Sesi Baru"}
              </span>
              <StatusChip
                status={stream.status}
                isReadOnlyAnswer={stream.isReadOnlyAnswer}
              />
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <span className="hidden h-6 items-center rounded-[6px] border border-nav-border bg-subtle px-[9px] font-mono text-xs font-medium text-muted-ink sm:inline-flex">
                RouterOS v7.1+
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setRightArtifactOpen((v) => !v)}
                aria-label={
                  rightArtifactOpen
                    ? "Tutup panel artifact"
                    : "Buka panel artifact"
                }
                title={
                  rightArtifactOpen ? "Tutup panel artifact" : "Panel artifact"
                }
                className={cn(
                  "h-7 w-7 rounded-[6px] border-rail bg-canvas text-muted-ink",
                  rightArtifactOpen && "bg-subtle text-ink"
                )}
              >
                <SidebarSimple
                  weight="bold"
                  className="h-4 w-4 -scale-x-100"
                  aria-hidden="true"
                />
              </Button>
            </div>
          </div>
        </header>

        {/* Main 3-Zone Workspace Body */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <SessionSidebar
            open={leftSidebarOpen}
            userName={user.name}
            sessions={displayedSessions}
            activeSessionId={stream.sessionId}
            isLoadingSessions={isLoadingSessions}
            sessionsError={sessionsError}
            searchOpen={sidebarSearchOpen}
            searchQuery={sidebarSearchQuery}
            onSearchQueryChange={setSidebarSearchQuery}
            onCloseSearch={() => setSidebarSearchOpen(false)}
            onSelectSession={(item) => {
              void handleSelectSidebarSession(item);
            }}
            onRenameSession={handleRenameSidebarSession}
            onDeleteSession={handleDeleteSidebarSession}
            onRetryLoadSessions={() => {
              void refreshSessions();
            }}
            onNewSession={handleResetNewSession}
            onCloseMobile={closeLeftSidebar}
          />

          {/* Main Center Canvas */}
          <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
            {!hasConversation ? (
              <div className="relative flex flex-1 flex-col overflow-y-auto">
                <div
                  aria-hidden="true"
                  className="landing-glow-warm pointer-events-none absolute top-[18%] left-1/2 h-[420px] w-[640px] -translate-x-1/2 rounded-full"
                />

                <div className="relative z-10 mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center border-x border-rail/80 px-4 py-10">
                  <div className="flex flex-col items-center gap-[22px]">
                    <div className="flex flex-col items-center gap-2.5 text-center">
                      <div className="rounded-[10px] shadow-[0_6px_16px_rgba(255,30,1,0.16)]">
                        <Image
                          src="/rforge-logo.png"
                          alt="Logo RForge"
                          width={44}
                          height={44}
                          className="rounded-[10px]"
                        />
                      </div>
                      <h1 className="text-[26px] font-bold tracking-[-0.028em] text-ink sm:text-[32px]">
                        Konfigurasi MikroTik apa hari ini?
                      </h1>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {PRESET_BRIEFS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => handleSelectPreset(preset.prompt)}
                          className="h-8 cursor-pointer rounded-full border border-hairline bg-surface px-3.5 text-xs font-medium text-ink shadow-[0_1px_2px_rgba(13,13,13,0.04)] transition-colors motion-reduce:transition-none hover:border-forge-gunmetal/60 hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {stream.error && (
                      <StreamErrorBanner
                        message={stream.error.message}
                        onRetry={
                          stream.lastFailedAction
                            ? handleRetryLastError
                            : undefined
                        }
                        className="w-full max-w-[688px]"
                      />
                    )}

                    <CommandComposer
                      routers={routers}
                      selectedRouter={selectedRouter}
                      onSelectRouter={setSelectedRouterId}
                      isCheckingRouters={isCheckingRouters}
                      isStreaming={stream.isStreaming}
                      streamingLabel="Memeriksa..."
                      onRefreshRouters={refreshRouters}
                      onOpenBootstrap={() => setBootstrapOpen(true)}
                      onResetSandbox={handleResetSandboxClick}
                      isResettingSandbox={isResettingSandbox}
                      brief={brief}
                      onBriefChange={setBrief}
                      onSubmit={handleSendBrief}
                      placeholder={composerPlaceholder}
                      modelDisplayLabel={activeModelLabel}
                      fallbackTriggered={stream.fallbackTriggered}
                      textareaRef={textareaRef}
                    />
                  </div>
                </div>

                <div className="relative z-10 h-[44px] shrink-0 border-t border-rail">
                  <div className="relative mx-auto flex h-full w-full max-w-[720px] items-center justify-center border-x border-rail/80 px-4">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-[10px] left-0 -translate-x-1/2 select-none font-mono text-[14px] leading-none text-faint-ink"
                    >
                      +
                    </span>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-[10px] left-full -translate-x-1/2 select-none font-mono text-[14px] leading-none text-faint-ink"
                    >
                      +
                    </span>
                    <p className="text-xs text-muted-ink">
                      Inspeksi read-only otomatis &middot; Persetujuan sebelum
                      perubahan &middot; Auto-rollback aktif
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex-1 overflow-y-auto px-4 py-6">
                  <div className="mx-auto flex w-full max-w-[688px] flex-col gap-5">
                    <ChatFeed
                      entries={stream.feed}
                      sessionStatus={stream.status}
                      isAwaitingClarify={stream.status === "AWAIT_CLARIFY"}
                      isAwaitingApproval={isAwaitingApproval}
                      isStreaming={stream.isStreaming}
                      approvalInlineError={stream.approvalInlineError}
                      onQuickAnswer={handleQuickClarifyAnswer}
                      onCancelClarify={() => {
                        void cancelProposal();
                      }}
                      onApprovePlan={(opts) => {
                        void handleApprovePlan(opts);
                      }}
                      onRejectPlan={() => {
                        void handleRejectPlan();
                      }}
                      onOpenArtifactPane={() => {
                        setRightArtifactOpen(true);
                        setActiveArtifactTab("plan-diff");
                      }}
                      onOpenBastTab={(proposalId) => {
                        if (proposalId) {
                          selectBastProposal(proposalId);
                        }
                        setRightArtifactOpen(true);
                        setActiveArtifactTab("handover-bast");
                      }}
                      openBastProposalId={
                        rightArtifactOpen &&
                        activeArtifactTab === "handover-bast"
                          ? activeBastReport?.proposalId ?? null
                          : null
                      }
                      completedBastIds={completedBastIds}
                    />

                    {stream.error && (
                      <StreamErrorBanner
                        message={stream.error.message}
                        onRetry={
                          stream.lastFailedAction
                            ? handleRetryLastError
                            : undefined
                        }
                      />
                    )}

                    <div ref={feedEndRef} />
                  </div>
                </div>

                <div className="shrink-0 border-t border-rail bg-canvas/95 px-4 py-3 backdrop-blur-xs">
                  <div className="mx-auto flex w-full max-w-[688px] justify-center">
                    <CommandComposer
                      routers={routers}
                      selectedRouter={selectedRouter}
                      onSelectRouter={setSelectedRouterId}
                      routerLocked={Boolean(stream.sessionId)}
                      isCheckingRouters={isCheckingRouters}
                      isStreaming={stream.isStreaming}
                      streamingLabel={
                        stream.status === "INSPECTING"
                          ? "Memeriksa..."
                          : stream.status === "VALIDATING"
                            ? "Memvalidasi..."
                            : stream.status === "APPLYING"
                              ? "Menerapkan..."
                              : stream.status === "VERIFYING"
                                ? "Memverifikasi..."
                                : stream.status === "ROLLING_BACK"
                                  ? "Rollback..."
                                  : "Menyusun..."
                      }
                      onRefreshRouters={refreshRouters}
                      onOpenBootstrap={() => setBootstrapOpen(true)}
                      onResetSandbox={handleResetSandboxClick}
                      isResettingSandbox={isResettingSandbox}
                      brief={brief}
                      onBriefChange={setBrief}
                      onSubmit={handleSendBrief}
                      placeholder={composerPlaceholder}
                      submitLabel={
                        stream.status === "AWAIT_CLARIFY"
                          ? "Jawab"
                          : isAwaitingApproval
                            ? "Revisi"
                            : "Kirim"
                      }
                      submitVariant={
                        isAwaitingApproval ? "forgeSecondary" : "forgePrimary"
                      }
                      revisionCounterLabel={
                        isAwaitingApproval
                          ? `Revisi ${stream.revisionCount}/${MAX_CANONICAL_REVISIONS}`
                          : undefined
                      }
                      revisionLimitNote={
                        revisionLimitReached
                          ? `Batas ${MAX_CANONICAL_REVISIONS}/${MAX_CANONICAL_REVISIONS} revisi tercapai — Anda tetap dapat menanyakan detail rencana, klik Approve, atau Tolak.`
                          : undefined
                      }
                      modelDisplayLabel={activeModelLabel}
                      fallbackTriggered={stream.fallbackTriggered}
                      textareaRef={textareaRef}
                    />
                  </div>
                </div>
              </div>
            )}
          </main>

          <ArtifactPane
            open={rightArtifactOpen}
            onClose={() => setRightArtifactOpen(false)}
            tabs={artifactTabs}
            activeTabId={activeArtifactTab}
            onSelectTab={setActiveArtifactTab}
            footerLeft={
              selectedRouter
                ? `${selectedRouter.label}${selectedRouter.version ? ` · RouterOS ${selectedRouter.version}` : ""}`
                : undefined
            }
            footerRight={
              stream.activeValidation || hasConfigTestData
                ? "Auto-rollback aktif"
                : undefined
            }
          />
        </div>

        <BootstrapScriptModal
          open={bootstrapOpen}
          onOpenChange={setBootstrapOpen}
        />
      </div>

      {activeBastReport && (
        <HandoverBastPrintSheet
          report={activeBastReport}
          technicianName={technicianName}
        />
      )}
    </Tooltip.Provider>
  );
}
