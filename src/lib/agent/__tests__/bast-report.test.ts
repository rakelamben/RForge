import { describe, expect, it } from "vitest";
import {
  buildBastMarkdown,
  buildBastReportData,
} from "@/lib/agent/bast-report";
import type {
  PlanOutput,
  ValidationResult,
  VerificationReport,
} from "@/lib/agent/schemas";

const SAMPLE_PLAN: PlanOutput = {
  type: "plan",
  summary: "Setup jaringan kos 12 kamar pada ether3 dengan isolasi tamu.",
  assumptions: ["Gateway .1, DHCP .10-.250"],
  unsupportedNotes: [],
  steps: [
    {
      stepId: "s1",
      intent: "create_bridge",
      humanSummary: "Buat bridge br-penghuni pada ether3",
      params: { name: "br-penghuni", ports: ["ether3"] },
    },
    {
      stepId: "s2",
      intent: "add_ip_address",
      humanSummary: "Atur IP 192.168.10.1/24 pada br-penghuni",
      params: { interface: "br-penghuni", addressCidr: "192.168.10.1/24" },
    },
    {
      stepId: "s3",
      intent: "setup_dhcp_server",
      humanSummary: "Aktifkan DHCP server penghuni",
      params: {
        interface: "br-penghuni",
        networkCidr: "192.168.10.0/24",
        gatewayIp: "192.168.10.1",
        poolRange: "192.168.10.10-192.168.10.250",
        dnsServers: ["1.1.1.1", "8.8.8.8"],
      },
    },
    {
      stepId: "s4",
      intent: "add_nat_masquerade",
      humanSummary: "Aktifkan NAT masquerade pada ether1",
      params: { outInterface: "ether1" },
    },
    {
      stepId: "s5",
      intent: "set_dns_servers",
      humanSummary: "Atur DNS 1.1.1.1 dan 8.8.8.8",
      params: { servers: ["1.1.1.1", "8.8.8.8"], allowRemoteRequests: true },
    },
    {
      stepId: "s6",
      intent: "add_simple_queue",
      humanSummary: "Batasi bandwidth penghuni 10M/5M",
      params: {
        name: "q-penghuni",
        targetCidr: "192.168.10.0/24",
        maxLimitUpload: "5M",
        maxLimitDownload: "10M",
      },
    },
    {
      stepId: "s7",
      intent: "isolate_subnet",
      humanSummary: "Isolasi tamu dari penghuni",
      params: {
        sourceSubnet: "192.168.20.0/24",
        blockedTargetSubnets: ["192.168.10.0/24"],
      },
    },
    {
      stepId: "s8",
      intent: "block_mgmt_from_subnet",
      humanSummary: "Blokir manajemen dari tamu",
      params: {
        sourceSubnet: "192.168.20.0/24",
        ports: [8291, 443, 22],
      },
    },
    {
      stepId: "s9",
      intent: "configure_wifi",
      humanSummary: "Konfigurasi WiFi Kos-Utama",
      params: {
        masterSsid: "Kos-Utama",
        passphrase: "password1234",
        bridge: "br-penghuni",
      },
    },
  ],
};

const SAMPLE_VALIDATION: ValidationResult = {
  valid: true,
  errors: [],
  warnings: [],
  highestRisk: "high",
  requiresSecondConfirm: true,
  highRiskStepCount: 2,
  activeStepCount: 8,
  skippedStepCount: 1,
  stepPreviews: [
    {
      stepId: "s9",
      humanSummary: "Konfigurasi WiFi Kos-Utama",
      actionKind: "skip",
      risk: "normal",
      willSkip: true,
      skipReason: "Perangkat CHR tidak memiliki radio WiFi",
      routerOsMenu: "/interface/wifi",
      routerOsSubtext: "/interface/wifi · dilewati",
      restCalls: [],
      rollbackNote: "Tidak diterapkan.",
    },
  ],
};

const SAMPLE_VERIFICATION: VerificationReport = {
  passedCount: 4,
  totalCount: 4,
  overall: "pass",
  appliedCount: 8,
  skippedCount: 1,
  checkedAt: "2026-12-17T10:00:00Z",
  checks: [
    {
      id: "readback",
      title: "Pengaturan tersimpan di router",
      detail: "Semua 8 perubahan ditemukan aktif.",
      status: "pass",
      durationMs: 42,
      severity: "hard",
    },
    {
      id: "dhcp",
      title: "Pembagian IP otomatis (DHCP)",
      detail: "Server DHCP aktif berjalan.",
      status: "pass",
      durationMs: 31,
      severity: "hard",
    },
    {
      id: "dns",
      title: "Layanan DNS internet",
      detail: "DNS 1.1.1.1, 8.8.8.8 aktif.",
      status: "pass",
      durationMs: 28,
      severity: "external",
    },
    {
      id: "ping",
      title: "Tes koneksi internet (Ping)",
      detail: "Ping ke 8.8.8.8 berhasil 3/3 paket (rata-rata 14ms).",
      status: "pass",
      durationMs: 120,
      severity: "external",
    },
  ],
  activeSettingsSummary: [],
};

describe("Ticket 06: Deterministic BAST Report & Markdown Generator", () => {
  it("maps intents into plain Indonesian without backend jargon, handles skipped CHR WiFi, and formats document metadata", () => {
    const report = buildBastReportData({
      proposalId: "prop-1",
      sequenceNumber: 2,
      routerLabel: "CHR Lokal VirtualBox",
      routerOsVersion: "7.25.3",
      status: "DONE",
      plan: SAMPLE_PLAN,
      validation: SAMPLE_VALIDATION,
      verification: SAMPLE_VERIFICATION,
    });

    expect(report.documentNumber).toBe("BAST/2026/12/002");
    expect(report.dateLabel).toBe("17 Des 2026");
    expect(report.isoDateCompact).toBe("20261217");
    expect(report.routerOsVersion).toBe("v7.25.3");
    expect(report.wanInterface).toBe("ether1");

    // Segment row merges bridge + IP + DHCP + Simple Queue cleanly with explicit direction labels
    expect(report.segments).toHaveLength(1);
    expect(report.segments[0]).toEqual({
      name: "Penghuni",
      interfaceOrBridge: "br-penghuni (ether3)",
      gatewayCidr: "192.168.10.1/24",
      dhcpAndQos: "DHCP .10–.250 · Unduh 10M / Unggah 5M",
    });

    // Plain Indonesian policies + skipped CHR WiFi note
    const allPolicies = report.securityAndPolicies.join(" ");
    expect(allPolicies).toContain(
      "Perangkat di jaringan 192.168.20.0/24 tidak bisa mengakses jaringan 192.168.10.0/24."
    );
    expect(allPolicies).toContain("WinBox, Web, SSH");
    expect(allPolicies).toContain("dilewati");
    expect(allPolicies).not.toContain("action=drop");
    expect(allPolicies).not.toContain("Rank 100");
    expect(allPolicies).not.toContain("UAT PASS");

    // Verification rows use formal monochrome Indonesian labels
    expect(report.verificationRows[0]?.resultLabel).toBe("Lulus");
    expect(report.verificationSummaryLine).toBe("4 dari 4 pengujian berhasil");
  });

  it("generates complete Markdown with technician name populated or empty, without receiver signature block or internal codes", () => {
    const report = buildBastReportData({
      proposalId: "prop-1",
      sequenceNumber: 1,
      routerLabel: "CHR Lokal VirtualBox",
      routerOsVersion: "7.25.3",
      status: "DONE_WITH_WARNING",
      plan: SAMPLE_PLAN,
      validation: SAMPLE_VALIDATION,
      verification: {
        ...SAMPLE_VERIFICATION,
        passedCount: 3,
        overall: "warning",
        checks: SAMPLE_VERIFICATION.checks.map((c) =>
          c.id === "ping" ? { ...c, status: "warning" as const } : c
        ),
      },
    });

    const mdWithTech = buildBastMarkdown(report, "  Budi Santoso  ");
    expect(mdWithTech).toContain(
      "# BERITA ACARA KONFIGURASI & AKTIVASI JARINGAN"
    );
    expect(mdWithTech).toContain("| No. Dokumen | BAST/2026/12/001 |");
    expect(mdWithTech).toContain("| Nama Teknisi | Budi Santoso |");
    expect(mdWithTech).toContain("**Nama Teknisi:** Budi Santoso");
    expect(mdWithTech).toContain("Perlu perhatian");
    expect(mdWithTech).toContain("192.168.10.1/24");
    expect(mdWithTech).not.toContain("Penerima / Pemilik Jaringan");
    expect(mdWithTech).not.toContain("Rank 100");
    expect(mdWithTech).not.toContain("UAT PASS");
    expect(mdWithTech).not.toContain("action=drop");

    const mdWithoutTech = buildBastMarkdown(report, "   ");
    expect(mdWithoutTech).toContain("| Nama Teknisi | - |");
    expect(mdWithoutTech).toContain("**Nama Teknisi:** -");
  });

  it("includes active WiFi SSIDs in segments and policies on physical hAP routers", () => {
    const hapPlan: PlanOutput = {
      type: "plan",
      summary: "Setup WiFi hAP",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        SAMPLE_PLAN.steps[0],
        SAMPLE_PLAN.steps[1],
        {
          stepId: "s-wifi",
          intent: "configure_wifi",
          humanSummary: "Atur WiFi Kos-Utama dan Kos-Tamu",
          params: {
            masterSsid: "Kos-Utama",
            guestSsid: "Kos-Tamu",
            passphrase: "password1234",
            bridge: "br-penghuni",
          },
        },
      ],
    };

    const report = buildBastReportData({
      proposalId: "prop-hap",
      routerLabel: "MikroTik hAP Fisik",
      routerOsVersion: "v7.25.3",
      status: "DONE",
      plan: hapPlan,
      validation: null,
      verification: SAMPLE_VERIFICATION,
    });

    expect(report.segments[0]?.interfaceOrBridge).toContain("Kos-Utama");
    expect(report.segments[0]?.interfaceOrBridge).toContain("Kos-Tamu");
    expect(report.securityAndPolicies.join(" ")).toContain(
      "Jaringan WiFi aktif dengan nama Kos-Utama dan jaringan tamu Kos-Tamu."
    );
  });

  it("matches /25 subnets without collision, matches /16 queues accurately, maps skipped/hard_fail checks, preserves skipped NAT WAN & default API ports", () => {
    const complexPlan: PlanOutput = {
      type: "plan",
      summary: "Setup 2 subnet /25 dan 1 subnet /16.",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "s-ip1",
          intent: "add_ip_address",
          humanSummary: "IP subnet A /25",
          params: { interface: "br-a", addressCidr: "192.168.10.1/25" },
        },
        {
          stepId: "s-ip2",
          intent: "add_ip_address",
          humanSummary: "IP subnet B /25",
          params: { interface: "br-b", addressCidr: "192.168.10.129/25" },
        },
        {
          stepId: "s-ip3",
          intent: "add_ip_address",
          humanSummary: "IP subnet C /16",
          params: { interface: "br-c", addressCidr: "10.10.1.1/16" },
        },
        {
          stepId: "s-q1",
          intent: "add_simple_queue",
          humanSummary: "Limit A",
          params: {
            name: "q-a",
            targetCidr: "192.168.10.0/25",
            maxLimitUpload: "2M",
            maxLimitDownload: "5M",
          },
        },
        {
          stepId: "s-q2",
          intent: "add_simple_queue",
          humanSummary: "Limit B",
          params: {
            name: "q-b",
            targetCidr: "192.168.10.128/25",
            maxLimitUpload: "4M",
            maxLimitDownload: "10M",
          },
        },
        {
          stepId: "s-q3",
          intent: "add_simple_queue",
          humanSummary: "Limit C",
          params: {
            name: "q-c",
            targetCidr: "10.10.0.0/16",
            maxLimitUpload: "10M",
            maxLimitDownload: "20M",
          },
        },
        {
          stepId: "s-nat-skip",
          intent: "add_nat_masquerade",
          humanSummary: "NAT masquerade pppoe-out1",
          params: { outInterface: "pppoe-out1" },
        },
        {
          stepId: "s-mgmt-default",
          intent: "block_mgmt_from_subnet",
          humanSummary: "Blokir manajemen default",
          params: { sourceSubnet: "192.168.10.128/25" },
        },
      ],
    };

    const report = buildBastReportData({
      proposalId: "prop-cidr",
      sequenceNumber: 2,
      routerLabel: "CHR VPS",
      status: "DONE_WITH_WARNING",
      plan: complexPlan,
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        highestRisk: "high",
        requiresSecondConfirm: true,
        highRiskStepCount: 1,
        activeStepCount: 7,
        skippedStepCount: 1,
        stepPreviews: [
          {
            stepId: "s-nat-skip",
            humanSummary: "NAT masquerade pppoe-out1",
            actionKind: "skip",
            risk: "normal",
            willSkip: true,
            skipReason: "NAT sudah aktif",
            routerOsMenu: "/ip/firewall/nat",
            routerOsSubtext: "/ip/firewall/nat · dilewati",
            restCalls: [],
            rollbackNote: "Tidak diterapkan.",
          },
        ],
      },
      verification: {
        ...SAMPLE_VERIFICATION,
        passedCount: 2,
        totalCount: 4,
        overall: "hard_fail",
        checks: [
          {
            id: "readback",
            title: "Pengaturan tersimpan di router",
            detail: "1 objek tidak ditemukan.",
            status: "fail",
            durationMs: 20,
            severity: "hard",
          },
          {
            id: "dhcp",
            title: "Pembagian IP otomatis (DHCP)",
            detail: "Tidak ada DHCP baru.",
            status: "skipped",
            durationMs: 5,
            severity: "hard",
          },
        ],
      },
    });

    // All 3 segments matched their exact CIDR queues with zero collisions & zero orphan queue rows
    expect(report.segments).toHaveLength(3);
    expect(report.segments[0]?.dhcpAndQos).toBe("Unduh 5M / Unggah 2M");
    expect(report.segments[1]?.dhcpAndQos).toBe("Unduh 10M / Unggah 4M");
    expect(report.segments[2]?.dhcpAndQos).toBe("Unduh 20M / Unggah 10M");

    // WAN preserved from skipped NAT step
    expect(report.wanInterface).toBe("pppoe-out1");

    // Default block_mgmt_from_subnet ports include API (8728/8729) matching compiler.ts
    expect(report.securityAndPolicies.join(" ")).toContain(
      "WinBox, Web, SSH, API"
    );

    // Verification statuses: "skipped" -> "Dilewati" (NOT "Gagal"), and hard_fail summary is accurate
    expect(report.verificationRows[0]?.resultLabel).toBe("Gagal");
    expect(report.verificationRows[1]?.resultLabel).toBe("Dilewati");
    expect(report.verificationSummaryLine).toContain(
      "kegagalan pengaturan lokal router"
    );
    expect(report.verificationSummaryLine).not.toContain("koneksi eksternal");

    // Markdown sanitizes embedded newlines in technician name
    const md = buildBastMarkdown(report, "Raka\nPratama");
    expect(md).toContain("**Nama Teknisi:** Raka Pratama");
  });
});
