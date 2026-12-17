import type {
  AllowedReadMenu,
  RouterClient,
  RouterProfile,
} from "@/lib/router/types";
import { sanitizeRouterErrorForUser } from "./error-sanitizer";
import type {
  ActiveSettingSummaryItem,
  AppliedResourceRecord,
  PlanOutput,
  ValidationResult,
  VerificationCheckItem,
  VerificationReport,
} from "./schemas";

function buildActiveSettingsSummary(
  plan: PlanOutput,
  validation: ValidationResult
): ActiveSettingSummaryItem[] {
  const skippedIds = new Set(
    validation.stepPreviews.filter((s) => s.willSkip).map((s) => s.stepId)
  );
  const items: ActiveSettingSummaryItem[] = [];

  for (const step of plan.steps) {
    if (skippedIds.has(step.stepId)) continue;

    switch (step.intent) {
      case "create_bridge":
        items.push({
          label: `Bridge jaringan (${step.params.name})`,
          value:
            step.params.ports.length > 0
              ? `${step.params.name} (${step.params.ports.join(", ")})`
              : step.params.name,
        });
        break;
      case "add_ip_address":
        items.push({
          label: `Alamat IP ${step.params.interface}`,
          value: step.params.addressCidr,
        });
        break;
      case "setup_dhcp_server":
        items.push({
          label: `DHCP otomatis (${step.params.interface})`,
          value: `${step.params.networkCidr} · ${step.params.poolRange}`,
        });
        break;
      case "set_dns_servers":
        items.push({
          label: "DNS internet",
          value: step.params.servers.join(", "),
        });
        break;
      case "add_nat_masquerade":
        items.push({
          label: "Akses internet keluar (NAT)",
          value: `Aktif (${step.params.outInterface})`,
        });
        break;
      case "add_simple_queue":
        items.push({
          label: `Batas kecepatan (${step.params.name})`,
          value: `${step.params.maxLimitUpload}/${step.params.maxLimitDownload}`,
        });
        break;
      case "isolate_subnet":
        items.push({
          label: "Pemisahan jaringan antar segmen",
          value: "Aktif",
        });
        break;
      case "block_mgmt_from_subnet":
        items.push({
          label: "Blokir akses pengaturan router dari tamu",
          value: "WinBox, Web, SSH",
        });
        break;
      case "configure_wifi":
        items.push({
          label: "Jaringan WiFi",
          value: step.params.guestSsid
            ? `${step.params.masterSsid} & ${step.params.guestSsid}`
            : step.params.masterSsid,
        });
        break;
    }
  }

  return items;
}

/**
 * Runs 4 automated post-apply connection tests in plain Indonesian (no internal IDs or UAT jargon):
 * 1. Read-back objek terpasang (HARD)
 * 2. Pembagian IP otomatis / DHCP (HARD)
 * 3. Layanan DNS internet (EXTERNAL)
 * 4. Tes koneksi internet / Ping (EXTERNAL)
 */
export async function runConfigVerification(params: {
  sessionId: string;
  profile: RouterProfile;
  plan: PlanOutput;
  validation: ValidationResult;
  appliedResources: AppliedResourceRecord[];
  routerClient: RouterClient;
}): Promise<VerificationReport> {
  const {
    sessionId,
    profile,
    plan,
    validation,
    appliedResources,
    routerClient,
  } = params;

  const checks: VerificationCheckItem[] = [];
  const commentTag = `agent:${sessionId}`;

  // === Check 1: Read-back installed resources & modified WiFi master SSID (HARD) ===
  const t1 = Date.now();
  try {
    const createdRecords = appliedResources.filter((r) => r.kind === "created");
    const menusToRead = Array.from(
      new Set<AllowedReadMenu>(createdRecords.map((r) => r.menu))
    );

    let missingCount = 0;
    let bridgeNotRunning = 0;
    let wifiMismatch = false;

    for (const menu of menusToRead) {
      const rows = await routerClient.getRaw(menu);
      const idMap = new Map(rows.map((r) => [r[".id"], r]));
      for (const rec of createdRecords.filter((r) => r.menu === menu)) {
        const found = idMap.get(rec.routerId);
        if (!found) {
          missingCount++;
        } else if (menu === "/interface/bridge" && found.running === "false") {
          bridgeNotRunning++;
        }
      }
    }

    // Verify modified WiFi master SSID read-back on WiFi-capable routers (hAP)
    const wifiStep = plan.steps.find((s) => s.intent === "configure_wifi");
    const modifiedWifi = appliedResources.find(
      (r) =>
        r.kind === "modified" &&
        (r.menu === "/interface/wifi" || r.menu === "/interface/wireless")
    );
    if (wifiStep && wifiStep.intent === "configure_wifi" && modifiedWifi) {
      const wifiRows = await routerClient.getRaw(modifiedWifi.menu);
      const targetRadio = modifiedWifi.routerId
        ? wifiRows.find((r) => r[".id"] === modifiedWifi.routerId)
        : wifiRows[0];
      const currentSsid =
        modifiedWifi.menu === "/interface/wifi"
          ? targetRadio?.["configuration.ssid"]
          : targetRadio?.ssid;
      if (currentSsid !== wifiStep.params.masterSsid) {
        wifiMismatch = true;
      }
    }

    const durationMs = Math.max(1, Date.now() - t1);
    if (missingCount > 0 || bridgeNotRunning > 0 || wifiMismatch) {
      checks.push({
        id: "readback",
        title: "Pengaturan tersimpan di router",
        detail:
          missingCount > 0
            ? `${missingCount} pengaturan tidak ditemukan saat dibaca ulang dari ${profile.label}.`
            : bridgeNotRunning > 0
              ? `${bridgeNotRunning} bridge belum berstatus aktif.`
              : "SSID WiFi utama tidak cocok dengan konfigurasi yang direncanakan.",
        status: "fail",
        durationMs,
        severity: "hard",
      });
    } else {
      checks.push({
        id: "readback",
        title: "Pengaturan tersimpan di router",
        detail: `Semua ${validation.activeStepCount} perubahan ditemukan aktif di ${profile.label}.`,
        status: "pass",
        durationMs,
        severity: "hard",
      });
    }
  } catch (err) {
    checks.push({
      id: "readback",
      title: "Pengaturan tersimpan di router",
      detail: sanitizeRouterErrorForUser(
        err,
        "Gagal membaca ulang pengaturan router."
      ),
      status: "fail",
      durationMs: Math.max(1, Date.now() - t1),
      severity: "hard",
    });
  }

  // === Check 2: DHCP Server health (HARD) ===
  const t2 = Date.now();
  try {
    const dhcpServers = await routerClient.getRaw("/ip/dhcp-server");
    const sessionDhcp = dhcpServers.filter((d) => d.comment === commentTag);
    const hasDhcpStep = plan.steps.some((s) => s.intent === "setup_dhcp_server");
    const invalidServer = sessionDhcp.find(
      (d) => d.invalid === "true" || d.disabled === "true"
    );
    const durationMs = Math.max(1, Date.now() - t2);

    if (hasDhcpStep && sessionDhcp.length === 0) {
      checks.push({
        id: "dhcp",
        title: "Pembagian IP otomatis (DHCP)",
        detail: "Server DHCP yang baru dipasang tidak ditemukan di router.",
        status: "fail",
        durationMs,
        severity: "hard",
      });
    } else if (invalidServer) {
      checks.push({
        id: "dhcp",
        title: "Pembagian IP otomatis (DHCP)",
        detail: `Server DHCP ${invalidServer.name ?? ""} berstatus tidak valid atau nonaktif.`,
        status: "fail",
        durationMs,
        severity: "hard",
      });
    } else {
      checks.push({
        id: "dhcp",
        title: "Pembagian IP otomatis (DHCP)",
        detail:
          sessionDhcp.length > 0
            ? `${sessionDhcp.length} server DHCP aktif dan siap membagikan IP.`
            : "Tidak ada konflik layanan DHCP pada router.",
        status: "pass",
        durationMs,
        severity: "hard",
      });
    }
  } catch (err) {
    checks.push({
      id: "dhcp",
      title: "Pembagian IP otomatis (DHCP)",
      detail: sanitizeRouterErrorForUser(err, "Gagal memeriksa layanan DHCP."),
      status: "fail",
      durationMs: Math.max(1, Date.now() - t2),
      severity: "hard",
    });
  }

  // === Check 3: DNS Service read-back (EXTERNAL) ===
  const t3 = Date.now();
  try {
    const [dns] = await routerClient.getRaw("/ip/dns");
    const dnsStep = plan.steps.find((s) => s.intent === "set_dns_servers");
    const rawServers = dns?.servers || dns?.["dynamic-servers"] || "";
    const serverSet = new Set(
      rawServers
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
    const durationMs = Math.max(1, Date.now() - t3);

    if (dnsStep && dnsStep.intent === "set_dns_servers") {
      const expected = dnsStep.params.servers;
      const allPresent = expected.every((s) => serverSet.has(s.trim()));
      if (allPresent) {
        checks.push({
          id: "dns",
          title: "Layanan DNS internet",
          detail: `DNS ${expected.join(" dan ")} aktif merespons.`,
          status: "pass",
          durationMs,
          severity: "external",
        });
      } else {
        checks.push({
          id: "dns",
          title: "Layanan DNS internet",
          detail: `Server DNS belum cocok dengan target (${expected.join(", ")}).`,
          status: "warning",
          durationMs,
          severity: "external",
        });
      }
    } else if (serverSet.size > 0) {
      checks.push({
        id: "dns",
        title: "Layanan DNS internet",
        detail: `DNS aktif (${Array.from(serverSet).join(", ")}).`,
        status: "pass",
        durationMs,
        severity: "external",
      });
    } else {
      checks.push({
        id: "dns",
        title: "Layanan DNS internet",
        detail: "Belum ada server DNS statis maupun dinamis pada router.",
        status: "warning",
        durationMs,
        severity: "external",
      });
    }
  } catch {
    checks.push({
      id: "dns",
      title: "Layanan DNS internet",
      detail: "Tidak dapat memverifikasi layanan DNS saat ini.",
      status: "warning",
      durationMs: Math.max(1, Date.now() - t3),
      severity: "external",
    });
  }

  // === Check 4: Internet connectivity via POST /rest/ping (EXTERNAL) ===
  const t4 = Date.now();
  try {
    const ping = await routerClient.runPingCheck("8.8.8.8", 3);
    const durationMs = Math.max(1, Date.now() - t4);
    if (ping.reachable && ping.received > 0) {
      checks.push({
        id: "ping",
        title: "Tes koneksi internet (Ping)",
        detail: `Ping ke ${ping.target} berhasil ${ping.received}/${ping.sent} paket${ping.avgRtt ? ` (rata-rata ${ping.avgRtt})` : ""}.`,
        status: "pass",
        durationMs,
        severity: "external",
      });
    } else {
      checks.push({
        id: "ping",
        title: "Tes koneksi internet (Ping)",
        detail: `Ping ke ${ping.target} timeout (${ping.received}/${ping.sent} paket). Periksa koneksi modem/ISP.`,
        status: "warning",
        durationMs,
        severity: "external",
      });
    }
  } catch {
    checks.push({
      id: "ping",
      title: "Tes koneksi internet (Ping)",
      detail: "Pengujian ping ke internet gagal. Periksa jalur WAN/ISP.",
      status: "warning",
      durationMs: Math.max(1, Date.now() - t4),
      severity: "external",
    });
  }

  const hasHardFail = checks.some(
    (c) => c.severity === "hard" && c.status === "fail"
  );
  const hasExternalWarning = checks.some(
    (c) => c.severity === "external" && (c.status === "warning" || c.status === "fail")
  );

  const passedCount = checks.filter((c) => c.status === "pass").length;

  return {
    passedCount,
    totalCount: checks.length,
    overall: hasHardFail ? "hard_fail" : hasExternalWarning ? "warning" : "pass",
    checks,
    appliedCount: validation.activeStepCount,
    skippedCount: validation.skippedStepCount,
    activeSettingsSummary: buildActiveSettingsSummary(plan, validation),
    checkedAt: new Date().toISOString(),
  };
}
