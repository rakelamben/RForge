"use client";

import * as React from "react";
import Image from "next/image";
import { Tooltip } from "radix-ui";
import { SidebarSimple } from "@phosphor-icons/react";
import { toast } from "sonner";
import type { RouterTargetId } from "@/db/schema";
import type { PublicRouterInfo } from "@/lib/router/types";
import { Button } from "@/components/ui/button";
import { SessionSidebar } from "@/components/workspace/session-sidebar";
import { CommandComposer } from "@/components/workspace/command-composer";
import { ArtifactPane } from "@/components/workspace/artifact-pane";
import { BootstrapScriptModal } from "@/components/workspace/bootstrap-script-modal";
import { cn } from "@/lib/utils";

export interface WorkspaceShellProps {
  user: {
    id: string;
    name: string;
    email: string;
  };
  initialRouters: PublicRouterInfo[];
  initialProbeOnMount?: boolean;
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

export function WorkspaceShell({
  user,
  initialRouters,
  initialProbeOnMount = false,
  modelDisplayLabel,
}: WorkspaceShellProps) {
  const [routers, setRouters] =
    React.useState<PublicRouterInfo[]>(initialRouters);
  const [selectedRouterId, setSelectedRouterId] =
    React.useState<RouterTargetId>(() => pickPreferredRouterId(initialRouters));
  const [isCheckingRouters, setIsCheckingRouters] =
    React.useState(initialProbeOnMount);

  const [leftSidebarOpen, setLeftSidebarOpen] = React.useState(true);
  const [rightArtifactOpen, setRightArtifactOpen] = React.useState(false);
  const [bootstrapOpen, setBootstrapOpen] = React.useState(false);

  const [brief, setBrief] = React.useState("");
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const selectedRouter =
    routers.find((r) => r.id === selectedRouterId) ?? routers[0] ?? null;

  // Non-blocking initial router probe so /workspace renders < 400ms (Doherty threshold)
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
    setBrief("");
    textareaRef.current?.focus();
  }

  function handleResetSandboxClick() {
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
    toast.info(
      `Target ${selectedRouter.label} siap. Eksekusi Reset Sandbox otomatis akan aktif bersama mesin Rollback.`
    );
  }

  function handleSendBrief(e?: React.FormEvent) {
    e?.preventDefault();
    if (!brief.trim()) return;
    if (!selectedRouter?.online) {
      toast.error(
        "Router terpilih sedang offline. Pilih router lain atau aktifkan VM/VPS."
      );
      return;
    }
    toast.info(
      `Brief siap dikirim ke ${selectedRouter.label}. Streaming inspeksi agen akan dihubungkan pada tahap berikutnya.`
    );
  }

  return (
    <Tooltip.Provider delayDuration={200}>
      <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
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

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setLeftSidebarOpen((v) => !v)}
              aria-label={
                leftSidebarOpen ? "Tutup sidebar sesi" : "Buka sidebar sesi"
              }
              title={leftSidebarOpen ? "Tutup sidebar" : "Buka sidebar"}
              className="h-7 w-7 rounded-[6px] text-muted-ink"
            >
              <SidebarSimple
                weight="bold"
                className="h-4 w-4"
                aria-hidden="true"
              />
            </Button>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-between gap-4 px-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-mono text-xs font-medium text-muted-ink">
                {selectedRouter?.label ?? "Router"}
              </span>
              <span
                aria-hidden="true"
                className="font-mono text-xs text-faint-ink"
              >
                /
              </span>
              <span className="truncate text-[13px] font-semibold text-ink">
                Sesi Baru
              </span>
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
            onNewSession={handleResetNewSession}
            onCloseMobile={() => setLeftSidebarOpen(false)}
          />

          {/* Main Center Canvas */}
          <main className="relative flex min-w-0 flex-1 flex-col overflow-y-auto">
            <div
              aria-hidden="true"
              className="landing-glow-warm pointer-events-none absolute top-[18%] left-1/2 h-[420px] w-[640px] -translate-x-1/2 rounded-full"
            />

            <div className="relative z-10 mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center border-x border-rail/80 px-4 py-10">
              <div className="flex flex-col items-center gap-[22px]">
                {/* Greeting Block */}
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

                {/* 3 Full-Pill Preset Chips */}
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

                {/* Unified Command Composer + Context Ribbon */}
                <CommandComposer
                  routers={routers}
                  selectedRouter={selectedRouter}
                  onSelectRouter={setSelectedRouterId}
                  isCheckingRouters={isCheckingRouters}
                  onRefreshRouters={refreshRouters}
                  onOpenBootstrap={() => setBootstrapOpen(true)}
                  onResetSandbox={handleResetSandboxClick}
                  brief={brief}
                  onBriefChange={setBrief}
                  onSubmit={handleSendBrief}
                  modelDisplayLabel={modelDisplayLabel}
                  textareaRef={textareaRef}
                />
              </div>
            </div>

            {/* Clean Bottom Architectural Rail with Crosshairs */}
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
                <p className="text-xs text-faint-ink">
                  Inspeksi baca-saja otomatis &middot; Persetujuan sebelum
                  perubahan &middot; Auto-rollback aktif
                </p>
              </div>
            </div>
          </main>

          <ArtifactPane
            open={rightArtifactOpen}
            onClose={() => setRightArtifactOpen(false)}
          />
        </div>

        <BootstrapScriptModal
          open={bootstrapOpen}
          onOpenChange={setBootstrapOpen}
        />
      </div>
    </Tooltip.Provider>
  );
}
