"use client";

import * as React from "react";
import { DownloadSimple, Printer } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  buildBastMarkdown,
  type BastReportData,
} from "@/lib/agent/bast-report";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface HandoverBastPanelProps {
  reports: BastReportData[];
  activeReport: BastReportData | null;
  onSelectProposalId: (proposalId: string) => void;
  technicianName: string;
  onTechnicianNameChange: (value: string) => void;
}

/**
 * Tab 3: Flat Monochrome `Laporan BAST` UI (Frame 5 per docs/05-ui-design-system.md §5.3 #8):
 * - Flat report layout consistent with Tab 1 & Tab 2 (NOT a floating A4 paper card)
 * - Monochrome formal palette (zero red/green status colors)
 * - Manual `Nama Teknisi` input (44px, unique `useId()`, no receiver signature block)
 * - Secondary 3D `Export .md` and `Export PDF` (44px) so Composer `Kirim` stays the sole Primary #FF1E01 CTA
 */
export function HandoverBastPanel({
  reports,
  activeReport,
  onSelectProposalId,
  technicianName,
  onTechnicianNameChange,
}: HandoverBastPanelProps) {
  const techInputId = React.useId();

  if (!activeReport) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <p className="text-sm font-semibold text-ink">
          Laporan Konfigurasi (BAST)
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-ink">
          Laporan serah terima akan tersedia otomatis setelah konfigurasi
          diterapkan dan lolos verifikasi pada router.
        </p>
      </div>
    );
  }

  function handleExportMarkdown() {
    if (!activeReport) return;
    const seqCode = String(activeReport.sequenceNumber).padStart(3, "0");
    const markdown = buildBastMarkdown(activeReport, technicianName);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `BAST-RForge-${activeReport.isoDateCompact}-${seqCode}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Laporan Markdown (.md) berhasil diunduh.");
  }

  function handleExportPdf() {
    if (typeof window !== "undefined" && typeof window.print === "function") {
      window.print();
    }
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Multi-BAST Selector (shown ONLY when 2+ configs were applied in the same session — Opsi A) */}
      {reports.length >= 2 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rail bg-canvas/60 px-4 py-1.5 text-xs">
          <span className="font-medium text-muted-ink">Pilih laporan:</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {reports.map((rep) => {
              const isSelected = rep.proposalId === activeReport.proposalId;
              const seqCode = String(rep.sequenceNumber).padStart(3, "0");
              return (
                <button
                  key={rep.proposalId}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectProposalId(rep.proposalId)}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center rounded-md border px-3 font-mono text-xs transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50",
                    isSelected
                      ? "border-ink bg-ink text-canvas"
                      : "border-hairline bg-surface text-muted-ink hover:text-ink"
                  )}
                >
                  #{rep.sequenceNumber} &middot; {seqCode}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Flat Document Summary Header (Monochrome) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rail bg-surface px-4 py-2.5 text-xs">
        <span className="font-mono font-medium text-ink">
          {activeReport.documentNumber}
        </span>
        <span className="font-mono text-muted-ink">
          {activeReport.dateLabel}
        </span>
      </div>

      {/* Scrollable Flat Monochrome Report Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-rail">
        {/* Device Metadata & Manual Technician Name Input */}
        <section className="space-y-3 px-4 py-3.5 text-xs">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <div>
              <p className="text-muted-ink">Perangkat Router</p>
              <p className="mt-0.5 font-semibold text-ink">
                {activeReport.routerLabel}
              </p>
            </div>
            <div>
              <p className="text-muted-ink">Versi RouterOS</p>
              <p className="mt-0.5 font-mono font-medium text-ink">
                {activeReport.routerOsVersion}
              </p>
            </div>
            <div>
              <p className="text-muted-ink">Port WAN</p>
              <p className="mt-0.5 font-mono font-medium text-ink">
                {activeReport.wanInterface}
              </p>
            </div>
            <div>
              <p className="text-muted-ink">Ringkasan Penerapan</p>
              <p className="mt-0.5 font-mono font-medium text-ink tabular-nums">
                {activeReport.appliedCount} diterapkan
                {activeReport.skippedCount > 0
                  ? ` · ${activeReport.skippedCount} dilewati`
                  : ""}
              </p>
            </div>
          </div>

          <div className="pt-1">
            <label
              htmlFor={techInputId}
              className="block text-xs font-medium text-ink"
            >
              Nama Teknisi
            </label>
            <input
              id={techInputId}
              type="text"
              value={technicianName}
              onChange={(e) => onTechnicianNameChange(e.target.value)}
              placeholder="Tulis nama teknisi pelaksana untuk dicetak di laporan"
              className="mt-1.5 h-11 w-full rounded-[8px] border border-hairline bg-input-bg px-3 text-xs text-ink placeholder:text-faint-ink outline-none transition-colors motion-reduce:transition-none focus:border-ink focus:ring-2 focus:ring-forge-primary/30"
            />
          </div>
        </section>

        {/* Section 1: Ringkasan Jaringan & Alamat IP */}
        <section className="px-4 py-3.5 text-xs">
          <h3 className="font-semibold text-ink">
            1. Ringkasan Jaringan &amp; Alamat IP
          </h3>
          {activeReport.segments.length > 0 ? (
            <div className="mt-2.5 overflow-x-auto rounded-[8px] border border-rail">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-rail bg-subtle text-muted-ink">
                    <th className="px-2.5 py-2 font-semibold">Segmen</th>
                    <th className="px-2.5 py-2 font-semibold">Port / Bridge</th>
                    <th className="px-2.5 py-2 font-semibold">Gateway / IP</th>
                    <th className="px-2.5 py-2 font-semibold">DHCP / Limit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rail">
                  {activeReport.segments.map((seg, idx) => (
                    <tr key={`${seg.name}-${idx}`} className="bg-surface">
                      <td className="px-2.5 py-2 font-medium text-ink">
                        {seg.name}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-muted-ink">
                        {seg.interfaceOrBridge}
                      </td>
                      <td className="px-2.5 py-2 font-mono font-medium text-ink tabular-nums">
                        {seg.gatewayCidr}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-muted-ink tabular-nums">
                        {seg.dhcpAndQos}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 leading-relaxed text-muted-ink">
              Tidak ada penambahan segmen alamat IP baru pada perubahan ini.
            </p>
          )}
        </section>

        {/* Section 2: Pengaturan Keamanan & Pembatasan (Plain Indonesian) */}
        <section className="px-4 py-3.5 text-xs">
          <h3 className="font-semibold text-ink">
            2. Pengaturan Keamanan &amp; Pembatasan
          </h3>
          <ul className="mt-2 space-y-1.5 leading-relaxed text-ink">
            {activeReport.securityAndPolicies.map((policy, idx) => (
              <li key={idx} className="flex gap-2">
                <span aria-hidden="true" className="text-muted-ink">
                  &bull;
                </span>
                <span>{policy}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 3: Hasil Pengujian Koneksi (Monochrome Formal) */}
        <section className="px-4 py-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-ink">
              3. Hasil Pengujian Koneksi
            </h3>
            <span className="font-mono text-muted-ink tabular-nums">
              {activeReport.verificationSummaryLine}
            </span>
          </div>

          {activeReport.verificationRows.length > 0 && (
            <div className="mt-2.5 divide-y divide-rail rounded-[8px] border border-rail bg-surface">
              {activeReport.verificationRows.map((row, idx) => (
                <div
                  key={`${row.title}-${idx}`}
                  className="flex items-start justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{row.title}</p>
                    <p className="mt-0.5 leading-relaxed text-muted-ink">
                      {row.detail}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <p className="font-semibold text-ink">{row.resultLabel}</p>
                    <p className="text-muted-ink">{row.durationLabel}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 4: Panduan Pemulihan (Rollback) */}
        <section className="px-4 py-3.5 text-xs">
          <h3 className="font-semibold text-ink">
            4. Panduan Pemulihan (Rollback)
          </h3>
          <p className="mt-1.5 leading-relaxed text-muted-ink">
            {activeReport.recoveryGuidance}
          </p>
        </section>
      </div>

      {/* Footer: Dual Secondary 3D Buttons (44px) — Composer `Kirim` remains the sole Primary #FF1E01 CTA */}
      <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-rail bg-surface px-4 py-3">
        <Button
          type="button"
          variant="forgeSecondary"
          onClick={handleExportMarkdown}
          className="h-11 rounded-[9px] px-4 text-sm"
        >
          <DownloadSimple
            weight="bold"
            className="h-4 w-4"
            aria-hidden="true"
          />
          <span>Export .md</span>
        </Button>

        <Button
          type="button"
          variant="forgeSecondary"
          onClick={handleExportPdf}
          className="h-11 rounded-[9px] px-4 text-sm"
        >
          <Printer weight="bold" className="h-4 w-4" aria-hidden="true" />
          <span>Export PDF</span>
        </Button>
      </div>
    </div>
  );
}

export interface HandoverBastPrintSheetProps {
  report: BastReportData;
  technicianName: string;
}

/**
 * Formal A4 Print-Only Berita Acara (ICONNET style with RForge Orange #FF1E01 table headers).
 * Hidden on screen (`.print-only-bast`), revealed full-width on `@media print`.
 */
export function HandoverBastPrintSheet({
  report,
  technicianName,
}: HandoverBastPrintSheetProps) {
  const cleanTech = technicianName.trim() || "___________________________";

  return (
    <div
      data-slot="print-only-bast"
      className="print-only-bast bg-white text-[#0D0D0D]"
    >
      {/* 1. Formal Kop Dokumen: Logo RForge di kiri + Judul di tengah */}
      <div className="grid grid-cols-[120px_1fr_120px] items-center border-b-2 border-[#0D0D0D] pb-3">
        <div className="flex items-center gap-2">
          {/* Standard <img> ensures immediate print availability without lazy loading */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/rforge-logo.png"
            alt="Logo RForge"
            width={32}
            height={32}
            className="rounded-[6px]"
          />
          <div>
            <p className="text-sm font-bold tracking-tight text-[#0D0D0D]">
              RForge
            </p>
            <p className="text-[9.5px] text-[#515558]">RouterOS v7</p>
          </div>
        </div>

        <div className="text-center">
          <h1 className="text-[14.5px] font-bold tracking-wide text-[#0D0D0D]">
            BERITA ACARA KONFIGURASI &amp; AKTIVASI JARINGAN
          </h1>
          <p className="mt-0.5 text-[10.5px] text-[#515558]">
            Dokumen Serah Terima Pengaturan Router MikroTik RouterOS v7
          </p>
        </div>

        <div aria-hidden="true" />
      </div>

      {/* 2. Metadata 2 Kolom (label : nilai sejajar ala ICONNET) */}
      <div className="bast-section mt-4 grid grid-cols-2 gap-x-8 gap-y-1.5 border border-[#D8DBDA] p-3 text-[11px]">
        <div className="grid grid-cols-[120px_10px_1fr]">
          <span className="font-semibold">No. Dokumen</span>
          <span>:</span>
          <span className="font-mono">{report.documentNumber}</span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr]">
          <span className="font-semibold">Tanggal Konfigurasi</span>
          <span>:</span>
          <span>{report.dateLabel}</span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr]">
          <span className="font-semibold">Perangkat Router</span>
          <span>:</span>
          <span>{report.routerLabel}</span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr]">
          <span className="font-semibold">Port WAN</span>
          <span>:</span>
          <span className="font-mono">{report.wanInterface}</span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr]">
          <span className="font-semibold">Versi RouterOS</span>
          <span>:</span>
          <span className="font-mono">{report.routerOsVersion}</span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr]">
          <span className="font-semibold">Nama Teknisi</span>
          <span>:</span>
          <span className="font-semibold">{cleanTech}</span>
        </div>
      </div>

      {/* 3. Tabel 1 — Ringkasan Jaringan & Alamat IP (Header Solid Orange #FF1E01) */}
      <div className="bast-section mt-4">
        <h2 className="mb-1.5 text-[11.5px] font-bold text-[#0D0D0D]">
          1. Ringkasan Jaringan &amp; Alamat IP
        </h2>
        <table className="w-full border-collapse border border-[#0D0D0D] text-[10.5px]">
          <thead>
            <tr>
              <th className="bast-print-th w-9 border border-[#0D0D0D] px-2 py-1.5 text-center font-bold">
                No
              </th>
              <th className="bast-print-th border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Nama Jaringan
              </th>
              <th className="bast-print-th border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Port / Bridge
              </th>
              <th className="bast-print-th border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Gateway / Subnet
              </th>
              <th className="bast-print-th border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Rentang IP / Batas Kecepatan
              </th>
            </tr>
          </thead>
          <tbody>
            {report.segments.length > 0 ? (
              report.segments.map((seg, idx) => (
                <tr key={`${seg.name}-${idx}`}>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 font-medium">
                    {seg.name}
                  </td>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 font-mono">
                    {seg.interfaceOrBridge}
                  </td>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 font-mono">
                    {seg.gatewayCidr}
                  </td>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 font-mono">
                    {seg.dhcpAndQos}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={5}
                  className="border border-[#0D0D0D] px-2.5 py-2 text-[#515558]"
                >
                  Tidak ada penambahan segmen alamat IP baru pada perubahan ini.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 4. Tabel 2 — Pengaturan Keamanan & Pembatasan (Header Solid Orange #FF1E01) */}
      <div className="bast-section mt-4">
        <h2 className="mb-1.5 text-[11.5px] font-bold text-[#0D0D0D]">
          2. Pengaturan Keamanan &amp; Pembatasan
        </h2>
        <table className="w-full border-collapse border border-[#0D0D0D] text-[10.5px]">
          <thead>
            <tr>
              <th className="bast-print-th w-9 border border-[#0D0D0D] px-2 py-1.5 text-center font-bold">
                No
              </th>
              <th className="bast-print-th border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Kebijakan / Pengaturan Aktif
              </th>
            </tr>
          </thead>
          <tbody>
            {report.securityAndPolicies.map((policy, idx) => (
              <tr key={idx}>
                <td className="border border-[#0D0D0D] px-2 py-1.5 text-center font-mono">
                  {idx + 1}
                </td>
                <td className="border border-[#0D0D0D] px-2 py-1.5">
                  {policy}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 5. Tabel 3 — Hasil Pengujian Koneksi (Header Solid Orange #FF1E01) */}
      <div className="bast-section mt-4">
        <div className="mb-1.5 flex items-baseline justify-between">
          <h2 className="text-[11.5px] font-bold text-[#0D0D0D]">
            3. Hasil Pengujian Koneksi
          </h2>
          <span className="font-mono text-[10px] text-[#0D0D0D]">
            {report.verificationSummaryLine}
          </span>
        </div>
        <table className="w-full border-collapse border border-[#0D0D0D] text-[10.5px]">
          <thead>
            <tr>
              <th className="bast-print-th w-9 border border-[#0D0D0D] px-2 py-1.5 text-center font-bold">
                No
              </th>
              <th className="bast-print-th border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Item Pengujian
              </th>
              <th className="bast-print-th w-28 border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Hasil
              </th>
              <th className="bast-print-th border border-[#0D0D0D] px-2 py-1.5 text-left font-bold">
                Keterangan
              </th>
            </tr>
          </thead>
          <tbody>
            {report.verificationRows.length > 0 ? (
              report.verificationRows.map((row, idx) => (
                <tr key={`${row.title}-${idx}`}>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 font-medium">
                    {row.title}
                  </td>
                  <td className="border border-[#0D0D0D] px-2 py-1.5 font-mono font-semibold">
                    {row.resultLabel}
                  </td>
                  <td className="border border-[#0D0D0D] px-2 py-1.5">
                    {row.detail}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={4}
                  className="border border-[#0D0D0D] px-2.5 py-2 text-[#515558]"
                >
                  {report.verificationSummaryLine}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 6. Footer Formal (Hanya Nama Teknisi — tanpa kolom tanda tangan penerima) */}
      <div className="bast-section mt-5 flex items-end justify-between border-t border-[#D8DBDA] pt-3.5 text-[11px]">
        <div>
          <p className="text-[#515558]">Nama Teknisi Pelaksana:</p>
          <p className="mt-1.5 font-bold text-[#0D0D0D]">{cleanTech}</p>
        </div>
        <p className="font-mono text-[10px] text-[#515558]">
          Dokumen dihasilkan oleh RForge
        </p>
      </div>
    </div>
  );
}
