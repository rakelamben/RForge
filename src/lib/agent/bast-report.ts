import {
  DEFAULT_MGMT_PORTS,
  type PlanOutput,
  type ValidationResult,
  type VerificationCheckItem,
  type VerificationReport,
} from "@/lib/agent/schemas";

type PlanStepItem = PlanOutput["steps"][number];

export interface BastNetworkSegmentRow {
  name: string;
  interfaceOrBridge: string;
  gatewayCidr: string;
  dhcpAndQos: string;
}

export interface BastVerificationRow {
  title: string;
  resultLabel: string;
  detail: string;
  durationLabel: string;
}

export interface BastReportData {
  proposalId: string;
  sequenceNumber: number;
  documentNumber: string;
  dateLabel: string;
  isoDateCompact: string;
  routerLabel: string;
  routerOsVersion: string;
  wanInterface: string;
  summaryText: string;
  appliedCount: number;
  skippedCount: number;
  segments: BastNetworkSegmentRow[];
  securityAndPolicies: string[];
  verificationRows: BastVerificationRow[];
  verificationSummaryLine: string;
  recoveryGuidance: string;
}

export interface BuildBastReportInput {
  proposalId: string;
  sequenceNumber?: number;
  routerLabel: string;
  routerOsVersion?: string;
  wanInterface?: string;
  configuredAt?: string | Date;
  status: "DONE" | "DONE_WITH_WARNING";
  plan: PlanOutput | null;
  validation: ValidationResult | null;
  verification: VerificationReport | null;
}

const ID_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const VERIFICATION_STATUS_LABELS: Record<
  VerificationCheckItem["status"],
  string
> = {
  pass: "Lulus",
  warning: "Perlu perhatian",
  fail: "Gagal",
  skipped: "Dilewati",
};

function parseDateSafe(input?: string | Date): Date {
  if (input instanceof Date && !Number.isNaN(input.getTime())) return input;
  if (typeof input === "string") {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad3(n: number): string {
  return String(n).padStart(3, "0");
}

function formatIndonesianDate(d: Date): string {
  return `${d.getDate()} ${ID_MONTHS[d.getMonth()] ?? "Jan"} ${d.getFullYear()}`;
}

function formatCompactDate(d: Date): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

function formatDocumentNumber(d: Date, sequenceNumber: number): string {
  const seq = Math.max(1, Math.floor(sequenceNumber));
  return `BAST/${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad3(seq)}`;
}

function humanizeSegmentName(ifaceOrBridge: string): string {
  const cleaned = ifaceOrBridge
    .replace(/^(br|bridge|vlan|lan|wlan|wifi)[-_]?/i, "")
    .trim();
  if (!cleaned) return ifaceOrBridge;
  return cleaned
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Normalizes any IPv4 CIDR (e.g. `192.168.10.1/25` or `10.10.1.1/16`) to its canonical
 * 32-bit masked network address (`192.168.10.0/25`, `10.10.0.0/16`) so `/25`–`/30`
 * subnets never collide and `/16`–`/23` subnets match their queue targets accurately.
 */
function normalizeIpv4NetworkKey(cidr: string): string | null {
  const [rawIp, rawPrefix] = cidr.trim().split("/");
  if (!rawIp) return null;
  const octets = rawIp.split(".").map((o) => Number(o));
  if (
    octets.length !== 4 ||
    octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)
  ) {
    return null;
  }
  const prefixLen = rawPrefix !== undefined ? Number(rawPrefix) : 32;
  if (!Number.isInteger(prefixLen) || prefixLen < 0 || prefixLen > 32) {
    return null;
  }

  const ipInt =
    (((octets[0] << 24) >>> 0) |
      (octets[1] << 16) |
      (octets[2] << 8) |
      octets[3]) >>>
    0;
  const mask =
    prefixLen === 0 ? 0 : ((0xffffffff << (32 - prefixLen)) >>> 0);
  const netInt = (ipInt & mask) >>> 0;

  const n0 = (netInt >>> 24) & 255;
  const n1 = (netInt >>> 16) & 255;
  const n2 = (netInt >>> 8) & 255;
  const n3 = netInt & 255;
  return `${n0}.${n1}.${n2}.${n3}/${prefixLen}`;
}

function formatPoolShort(poolRange: string): string {
  const [start, end] = poolRange.split("-").map((s) => s.trim());
  if (!start || !end) return `DHCP ${poolRange}`;
  const startParts = start.split(".");
  const endParts = end.split(".");
  if (
    startParts.length === 4 &&
    endParts.length === 4 &&
    startParts[0] === endParts[0] &&
    startParts[1] === endParts[1] &&
    startParts[2] === endParts[2]
  ) {
    return `DHCP .${startParts[3]}–.${endParts[3]}`;
  }
  return `DHCP ${poolRange}`;
}

function formatMgmtPortsHuman(ports?: readonly number[]): string {
  const effective = ports && ports.length > 0 ? ports : DEFAULT_MGMT_PORTS;
  const labels = new Set<string>();
  for (const p of effective) {
    if (p === 8291) labels.add("WinBox");
    else if (p === 443 || p === 80) labels.add("Web");
    else if (p === 22) labels.add("SSH");
    else if (p === 8728 || p === 8729) labels.add("API");
    else labels.add(`Port ${p}`);
  }
  return Array.from(labels).join(", ");
}

function isStepSkipped(
  step: PlanStepItem,
  validation: ValidationResult | null
): boolean {
  if (!validation) return false;
  const preview = validation.stepPreviews.find((p) => p.stepId === step.stepId);
  return Boolean(preview?.willSkip);
}

/**
 * Builds a clean, plain-Indonesian formal BAST report model free of internal backend codes
 * (`ses-...`, `Rank 100->10`, `action=drop`, `*12/*13`, `UAT PASS`).
 */
export function buildBastReportData(
  input: BuildBastReportInput
): BastReportData {
  const effectiveDate = parseDateSafe(
    input.configuredAt ?? input.verification?.checkedAt
  );
  const seq = Math.max(1, Math.floor(input.sequenceNumber ?? 1));
  const steps = input.plan?.steps ?? [];

  const activeSteps = steps.filter((s) => !isStepSkipped(s, input.validation));
  const skippedPreviews = (input.validation?.stepPreviews ?? []).filter(
    (p) => p.willSkip
  );

  // Detect WAN interface from any NAT step (including skipped NAT when already active on PPPoE/etc.)
  const natStep = steps.find((s) => s.intent === "add_nat_masquerade");
  const wanInterface =
    (natStep?.intent === "add_nat_masquerade"
      ? natStep.params.outInterface
      : undefined) ??
    input.wanInterface ??
    "ether1";

  // 1. Collect Bridge -> Ports map
  const bridgePorts = new Map<string, string[]>();
  for (const step of activeSteps) {
    if (step.intent === "create_bridge") {
      bridgePorts.set(step.params.name, step.params.ports);
    }
  }

  // 2. Collect Queue limits keyed by canonical 32-bit IPv4 network CIDR
  const allQueues: Array<{
    name: string;
    targetCidr: string;
    networkKey: string | null;
    limitLabel: string;
  }> = [];

  for (const step of activeSteps) {
    if (step.intent === "add_simple_queue") {
      const limitLabel = `Unduh ${step.params.maxLimitDownload} / Unggah ${step.params.maxLimitUpload}`;
      allQueues.push({
        name: step.params.name,
        targetCidr: step.params.targetCidr,
        networkKey: normalizeIpv4NetworkKey(step.params.targetCidr),
        limitLabel,
      });
    }
  }

  const matchedQueueIndices = new Set<number>();
  function matchQueueLimitForCidr(cidr?: string): string | undefined {
    if (!cidr) return undefined;
    const key = normalizeIpv4NetworkKey(cidr);
    if (!key) return undefined;
    const matchedLabels: string[] = [];
    allQueues.forEach((q, idx) => {
      if (q.networkKey === key) {
        matchedQueueIndices.add(idx);
        matchedLabels.push(q.limitLabel);
      }
    });
    return matchedLabels.length > 0 ? matchedLabels.join(", ") : undefined;
  }

  // 3. Collect DHCP keyed by interface
  const dhcpByInterface = new Map<
    string,
    { networkCidr: string; gatewayIp: string; poolShort: string }
  >();
  for (const step of activeSteps) {
    if (step.intent === "setup_dhcp_server") {
      dhcpByInterface.set(step.params.interface, {
        networkCidr: step.params.networkCidr,
        gatewayIp: step.params.gatewayIp,
        poolShort: formatPoolShort(step.params.poolRange),
      });
    }
  }

  // 4. Collect WiFi SSIDs keyed by bridge
  const wifiByBridge = new Map<string, string[]>();
  for (const step of activeSteps) {
    if (step.intent === "configure_wifi") {
      const existing = wifiByBridge.get(step.params.bridge) ?? [];
      existing.push(step.params.masterSsid);
      wifiByBridge.set(step.params.bridge, existing);
      if (step.params.guestSsid) {
        const gBridge = step.params.guestBridge ?? step.params.bridge;
        const gExisting = wifiByBridge.get(gBridge) ?? [];
        gExisting.push(step.params.guestSsid);
        wifiByBridge.set(gBridge, gExisting);
      }
    }
  }

  function formatInterfaceDetail(iface: string): string {
    const ports = bridgePorts.get(iface);
    const ssids = wifiByBridge.get(iface);
    const detail = [
      ports && ports.length > 0 ? ports.join(", ") : null,
      ssids && ssids.length > 0 ? `WiFi: ${ssids.join(", ")}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return detail ? `${iface} (${detail})` : iface;
  }

  // 5. Assemble unified network segments table
  const segments: BastNetworkSegmentRow[] = [];
  const coveredInterfaces = new Set<string>();

  for (const step of activeSteps) {
    if (step.intent === "add_ip_address") {
      const iface = step.params.interface;
      coveredInterfaces.add(iface);

      const dhcp = dhcpByInterface.get(iface);
      const queueLabel = matchQueueLimitForCidr(step.params.addressCidr);
      const dhcpAndQos = [dhcp?.poolShort, queueLabel]
        .filter(Boolean)
        .join(" · ");

      segments.push({
        name: humanizeSegmentName(iface),
        interfaceOrBridge: formatInterfaceDetail(iface),
        gatewayCidr: step.params.addressCidr,
        dhcpAndQos: dhcpAndQos || "Statis / tanpa limit",
      });
    }
  }

  // Include bridges that had no add_ip_address step in this proposal (preserving WiFi & QoS!)
  for (const bridgeName of bridgePorts.keys()) {
    if (coveredInterfaces.has(bridgeName)) continue;
    coveredInterfaces.add(bridgeName);
    const dhcp = dhcpByInterface.get(bridgeName);
    const queueLabel = matchQueueLimitForCidr(dhcp?.networkCidr);
    const dhcpAndQos = [dhcp?.poolShort, queueLabel].filter(Boolean).join(" · ");
    segments.push({
      name: humanizeSegmentName(bridgeName),
      interfaceOrBridge: formatInterfaceDetail(bridgeName),
      gatewayCidr: dhcp?.gatewayIp ?? "—",
      dhcpAndQos: dhcpAndQos || "Bridge layer-2",
    });
  }

  // Include DHCP servers on interfaces not covered by add_ip_address/create_bridge
  for (const [iface, dhcp] of dhcpByInterface.entries()) {
    if (coveredInterfaces.has(iface)) continue;
    coveredInterfaces.add(iface);
    const queueLabel = matchQueueLimitForCidr(dhcp.networkCidr);
    segments.push({
      name: humanizeSegmentName(iface),
      interfaceOrBridge: formatInterfaceDetail(iface),
      gatewayCidr: dhcp.networkCidr,
      dhcpAndQos: [dhcp.poolShort, queueLabel].filter(Boolean).join(" · "),
    });
  }

  // Include standalone bandwidth queues targeting existing subnets
  allQueues.forEach((q, idx) => {
    if (matchedQueueIndices.has(idx)) return;
    segments.push({
      name: humanizeSegmentName(q.name),
      interfaceOrBridge: "Batas kecepatan",
      gatewayCidr: q.targetCidr,
      dhcpAndQos: q.limitLabel,
    });
  });

  // 6. Plain-Indonesian security & policy bullets (ZERO jargon like action=drop / Rank 100->10)
  const securityAndPolicies: string[] = [];
  for (const step of activeSteps) {
    switch (step.intent) {
      case "isolate_subnet":
        securityAndPolicies.push(
          `Perangkat di jaringan ${step.params.sourceSubnet} tidak bisa mengakses jaringan ${step.params.blockedTargetSubnets.join(", ")}.`
        );
        break;
      case "block_mgmt_from_subnet":
        securityAndPolicies.push(
          `Akses ke halaman pengaturan router (${formatMgmtPortsHuman(step.params.ports)}) diblokir dari jaringan ${step.params.sourceSubnet}.`
        );
        break;
      case "add_nat_masquerade":
        securityAndPolicies.push(
          `Akses internet keluar (NAT) aktif melalui jalur WAN ${step.params.outInterface}.`
        );
        break;
      case "set_dns_servers":
        securityAndPolicies.push(
          `Layanan DNS diarahkan ke ${step.params.servers.join(", ")}${step.params.allowRemoteRequests ? " dengan layanan DNS lokal aktif" : ""}.`
        );
        break;
      case "configure_wifi":
        securityAndPolicies.push(
          `Jaringan WiFi aktif dengan nama ${step.params.masterSsid}${step.params.guestSsid ? ` dan jaringan tamu ${step.params.guestSsid}` : ""}.`
        );
        break;
    }
  }

  for (const skipped of skippedPreviews) {
    const reason = skipped.skipReason
      ? ` (${skipped.skipReason.replace(/\.$/, "")})`
      : "";
    securityAndPolicies.push(
      `Catatan perangkat: ${skipped.humanSummary} dilewati${reason}.`
    );
  }

  if (securityAndPolicies.length === 0) {
    securityAndPolicies.push(
      "Seluruh pengaturan jaringan diterapkan sesuai rencana yang disetujui."
    );
  }

  // 7. Exhaustive monochrome plain-Indonesian verification summary
  const verificationRows: BastVerificationRow[] = (
    input.verification?.checks ?? []
  ).map((check) => ({
    title: check.title,
    resultLabel: VERIFICATION_STATUS_LABELS[check.status],
    detail: check.detail,
    durationLabel: `${check.durationMs}ms`,
  }));

  const passedCount = input.verification?.passedCount ?? 0;
  const totalCount = input.verification?.totalCount ?? verificationRows.length;
  const isHardFailRetest = input.verification?.overall === "hard_fail";
  const verificationSummaryLine =
    totalCount > 0
      ? isHardFailRetest
        ? `${passedCount} dari ${totalCount} pengujian berhasil (terdapat kegagalan pengaturan lokal router)`
        : input.status === "DONE_WITH_WARNING"
          ? `${passedCount} dari ${totalCount} pengujian berhasil (terdapat peringatan koneksi eksternal)`
          : `${passedCount} dari ${totalCount} pengujian berhasil`
      : "Pengujian koneksi tercatat aktif";

  const versionClean = input.routerOsVersion
    ? input.routerOsVersion.startsWith("v")
      ? input.routerOsVersion
      : `v${input.routerOsVersion}`
    : "RouterOS v7";

  return {
    proposalId: input.proposalId,
    sequenceNumber: seq,
    documentNumber: formatDocumentNumber(effectiveDate, seq),
    dateLabel: formatIndonesianDate(effectiveDate),
    isoDateCompact: formatCompactDate(effectiveDate),
    routerLabel: input.routerLabel,
    routerOsVersion: versionClean,
    wanInterface,
    summaryText:
      input.plan?.summary ??
      `Konfigurasi router ${input.routerLabel} telah diterapkan dan diverifikasi.`,
    appliedCount: input.verification?.appliedCount ?? activeSteps.length,
    skippedCount: input.verification?.skippedCount ?? skippedPreviews.length,
    segments,
    securityAndPolicies,
    verificationRows,
    verificationSummaryLine,
    recoveryGuidance:
      "Seluruh perubahan yang diterapkan tercatat pada sesi RForge ini. Jika suatu saat perlu mengembalikan pengaturan router ke kondisi sebelumnya, buka tab Config Test lalu pilih Batalkan Konfigurasi (Rollback).",
  };
}

function sanitizeMdInline(value: string): string {
  return value.replace(/\r?\n+/g, " ").trim();
}

function escapeMdCell(value: string): string {
  return sanitizeMdInline(value).replace(/\|/g, "\\|");
}

/**
 * Generates a clean, formal Indonesian Markdown handover document (.md) from BastReportData.
 */
export function buildBastMarkdown(
  report: BastReportData,
  technicianName?: string
): string {
  const cleanTech = sanitizeMdInline(technicianName ?? "") || "-";
  const lines: string[] = [
    "# BERITA ACARA KONFIGURASI & AKTIVASI JARINGAN",
    "",
    "| Informasi | Keterangan |",
    "| --- | --- |",
    `| No. Dokumen | ${escapeMdCell(report.documentNumber)} |`,
    `| Perangkat Router | ${escapeMdCell(report.routerLabel)} |`,
    `| Versi RouterOS | ${escapeMdCell(report.routerOsVersion)} |`,
    `| Tanggal Konfigurasi | ${escapeMdCell(report.dateLabel)} |`,
    `| Port WAN | ${escapeMdCell(report.wanInterface)} |`,
    `| Nama Teknisi | ${escapeMdCell(cleanTech)} |`,
    "",
    "## 1. Ringkasan Jaringan & Alamat IP",
    "",
  ];

  if (report.segments.length > 0) {
    lines.push(
      "| No | Nama Jaringan | Port / Bridge | Gateway / Subnet | DHCP / Batas Kecepatan |",
      "| --- | --- | --- | --- | --- |"
    );
    report.segments.forEach((seg, idx) => {
      lines.push(
        `| ${idx + 1} | ${escapeMdCell(seg.name)} | ${escapeMdCell(seg.interfaceOrBridge)} | ${escapeMdCell(seg.gatewayCidr)} | ${escapeMdCell(seg.dhcpAndQos)} |`
      );
    });
  } else {
    lines.push(
      "Tidak ada penambahan segmen IP baru pada perubahan konfigurasi ini."
    );
  }

  lines.push("", "## 2. Pengaturan Keamanan & Pembatasan", "");
  for (const item of report.securityAndPolicies) {
    lines.push(`- ${sanitizeMdInline(item)}`);
  }

  lines.push(
    "",
    "## 3. Hasil Pengujian Koneksi",
    "",
    `Ringkasan: **${sanitizeMdInline(report.verificationSummaryLine)}** (${report.appliedCount} diterapkan${report.skippedCount > 0 ? `, ${report.skippedCount} dilewati` : ""}).`,
    ""
  );

  if (report.verificationRows.length > 0) {
    lines.push(
      "| No | Pengujian | Hasil | Keterangan | Waktu |",
      "| --- | --- | --- | --- | --- |"
    );
    report.verificationRows.forEach((row, idx) => {
      lines.push(
        `| ${idx + 1} | ${escapeMdCell(row.title)} | ${escapeMdCell(row.resultLabel)} | ${escapeMdCell(row.detail)} | ${escapeMdCell(row.durationLabel)} |`
      );
    });
  }

  lines.push(
    "",
    "## 4. Panduan Pemulihan (Rollback)",
    "",
    sanitizeMdInline(report.recoveryGuidance),
    "",
    "---",
    "",
    `**Nama Teknisi:** ${cleanTech}`,
    "",
    "_Dokumen dihasilkan oleh RForge._",
    ""
  );

  return lines.join("\n");
}
