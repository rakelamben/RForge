"use client";

import * as React from "react";
import { Dialog } from "radix-ui";
import {
  Check,
  CircleNotch,
  Copy,
  DownloadSimple,
  TerminalWindow,
  X,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import type { BootstrapScriptPayload } from "@/lib/router/bootstrap-script";
import { Button } from "@/components/ui/button";

export interface BootstrapScriptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BootstrapScriptModal({
  open,
  onOpenChange,
}: BootstrapScriptModalProps) {
  const [data, setData] = React.useState<BootstrapScriptPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [retryCount, setRetryCount] = React.useState(0);
  const [copied, setCopied] = React.useState(false);

  const loading = open && !data && !error;

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen && error) {
      setError(null);
      setRetryCount((n) => n + 1);
    }
    onOpenChange(nextOpen);
  }

  React.useEffect(() => {
    if (!open || data) return;

    const controller = new AbortController();
    fetch("/api/routers/bootstrap-script", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Gagal memuat skrip (HTTP ${res.status})`);
        }
        return (await res.json()) as BootstrapScriptPayload;
      })
      .then((json) => {
        setData(json);
        setError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : "Gagal memuat template script bootstrap."
        );
      });

    return () => controller.abort();
  }, [open, data, retryCount]);

  function handleRetry() {
    setError(null);
    setRetryCount((n) => n + 1);
  }

  async function handleCopy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.script);
      setCopied(true);
      toast.success("Script bootstrap disalin ke clipboard.");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Gagal menyalin ke clipboard.");
    }
  }

  function handleDownload() {
    if (!data) return;
    const blob = new Blob([data.script], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = data.filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Mengunduh ${data.filename}`);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-hairline bg-surface p-6 shadow-2xl outline-none">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <TerminalWindow
                weight="duotone"
                className="h-5 w-5 text-forge-primary"
                aria-hidden="true"
              />
              <div>
                <Dialog.Title className="text-base font-bold text-ink">
                  Script Bootstrap RouterOS v7
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-muted-ink">
                  Tempel skrip ini 1 kali di Terminal WinBox atau SSH untuk
                  mengaktifkan HTTPS REST API dan akun agen terbatas.
                </Dialog.Description>
              </div>
            </div>

            <Dialog.Close asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup modal script bootstrap"
                className="h-8 w-8"
              >
                <X weight="bold" className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          <div className="mt-4 flex-1 overflow-y-auto">
            {loading && (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-hairline bg-subtle py-12 text-xs text-muted-ink">
                <CircleNotch
                  weight="bold"
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>Memuat template script...</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border-l-4 border-forge-primary-depth bg-status-risk-bg p-4 text-xs text-status-risk"
              >
                <span>{error}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRetry}
                >
                  Coba Lagi
                </Button>
              </div>
            )}

            {data && !loading && (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-xl border border-hairline bg-subtle p-4">
                  <pre className="font-mono text-xs leading-relaxed text-ink">
                    <code>{data.script}</code>
                  </pre>
                </div>

                <ul className="space-y-1.5 text-xs leading-relaxed text-muted-ink">
                  {data.notes.map((note) => (
                    <li key={note} className="flex gap-2">
                      <span aria-hidden="true" className="text-ink">
                        &bull;
                      </span>
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-rail pt-4">
            <span className="font-mono text-xs text-muted-ink">
              {data?.filename ?? "rforge-bootstrap-v7.rsc"}
            </span>
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!data}
                onClick={handleDownload}
              >
                <DownloadSimple
                  weight="bold"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                <span>Unduh .rsc</span>
              </Button>
              <Button
                type="button"
                variant="forgeSecondary"
                size="sm"
                disabled={!data}
                onClick={handleCopy}
              >
                {copied ? (
                  <>
                    <Check
                      weight="bold"
                      className="h-3.5 w-3.5 text-status-pass"
                      aria-hidden="true"
                    />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy
                      weight="bold"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>Salin Script</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
