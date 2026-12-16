"use client";

import * as React from "react";
import { Dialog } from "radix-ui";
import { TerminalWindow, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export function RouterSetupGuideTrigger() {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="cursor-pointer text-xs font-medium text-ink underline-offset-4 transition-colors hover:text-forge-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 rounded-sm"
        >
          Panduan Setup RouterOS
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-hairline bg-surface p-6 shadow-2xl outline-none">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <TerminalWindow
                weight="duotone"
                className="h-5 w-5 text-forge-primary"
                aria-hidden="true"
              />
              <Dialog.Title className="text-base font-bold text-ink">
                Panduan Setup MikroTik RouterOS v7.1+
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup dialog"
                className="h-8 w-8"
              >
                <X weight="bold" className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          <Dialog.Description className="mt-2 text-xs leading-relaxed text-muted-ink">
            RForge terhubung melalui REST API HTTPS bawaan RouterOS v7. Siapkan
            perangkat 1 kali saja sebelum dipakai di Workspace:
          </Dialog.Description>

          <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-ink">
            <li>
              <strong className="font-semibold">1. Aktifkan HTTPS REST API:</strong>{" "}
              Buat sertifikat SSL lokal lalu aktifkan layanan{" "}
              <code className="rounded bg-subtle px-1.5 py-0.5 font-mono">
                www-ssl
              </code>{" "}
              di port 443.
            </li>
            <li>
              <strong className="font-semibold">2. Buat akun khusus agen:</strong>{" "}
              Tambahkan grup dengan izin terbatas (
              <code className="rounded bg-subtle px-1.5 py-0.5 font-mono">
                read,write,api,rest-api,test
              </code>
              ) tanpa hak hapus user/reset pabrik.
            </li>
            <li>
              <strong className="font-semibold">3. Salin skrip 1-klik:</strong>{" "}
              Setelah login ke Workspace, klik{" "}
              <span className="font-semibold">Script Bootstrap</span> untuk
              menyalin skrip{" "}
              <code className="rounded bg-subtle px-1.5 py-0.5 font-mono">
                .rsc
              </code>{" "}
              siap tempel ke Terminal WinBox/SSH.
            </li>
          </ol>

          <div className="mt-5 flex justify-end">
            <Dialog.Close asChild>
              <Button type="button" variant="forgeSecondary" size="sm">
                Tutup
              </Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
