import type {
  AllowedWriteMenu,
  RouterClient,
  RouterProfile,
} from "@/lib/router/types";
import { sanitizeRouterErrorForUser } from "./error-sanitizer";
import type {
  AppliedResourceRecord,
  ApplyStepProgress,
  IntentStep,
  PlanOutput,
  ValidationResult,
} from "./schemas";

const DEFAULT_MGMT_PORTS = [8291, 443, 80, 22, 8728, 8729];

export const APPLY_ORDER_BY_INTENT: Record<IntentStep["intent"], number> = {
  create_bridge: 1,
  add_ip_address: 2,
  setup_dhcp_server: 3,
  set_dns_servers: 4,
  add_nat_masquerade: 5,
  configure_wifi: 6,
  add_simple_queue: 7,
  isolate_subnet: 8,
  block_mgmt_from_subnet: 9,
};

export const ROLLBACK_RANK = {
  BRIDGE: 10,
  BRIDGE_PORT: 20,
  IP_ADDRESS: 30,
  IP_POOL: 40,
  DHCP_NETWORK: 50,
  DHCP_SERVER: 60,
  DNS_SNAPSHOT: 70,
  NAT: 80,
  WIFI_MASTER_SNAPSHOT: 85,
  WIFI_VIRTUAL_AP: 88,
  WIFI_BRIDGE_PORT: 89,
  SIMPLE_QUEUE: 90,
  FIREWALL_FILTER: 100,
} as const;

export class DemoSimulatedFailureError extends Error {
  constructor() {
    super(
      "Simulasi kegagalan langkah terakhir (Mode Uji Demo) memicu Auto-Rollback terurut."
    );
    this.name = "DemoSimulatedFailureError";
  }
}

export interface CompileAndApplyResult {
  appliedCount: number;
  skippedCount: number;
  appliedResources: AppliedResourceRecord[];
}

export function orderPlanStepsForApply(steps: IntentStep[]): IntentStep[] {
  return [...steps].sort(
    (a, b) => APPLY_ORDER_BY_INTENT[a.intent] - APPLY_ORDER_BY_INTENT[b.intent]
  );
}

async function findPlaceBeforeDropAllId(
  routerClient: RouterClient,
  chain: "forward" | "input"
): Promise<string | undefined> {
  try {
    const existing = await routerClient.getRaw("/ip/firewall/filter");
    const catchAll = existing.find(
      (rule) =>
        rule.chain === chain &&
        rule.action === "drop" &&
        !rule["src-address"] &&
        !rule["dst-address"] &&
        !rule.protocol &&
        !rule["dst-port"] &&
        rule.disabled !== "true" &&
        Boolean(rule[".id"])
    );
    return catchAll?.[".id"];
  } catch {
    return undefined;
  }
}

/**
 * Deterministic 8-Category Intent Compiler honoring all verified RouterOS v7.25.3 quirks:
 * - Every PUT carries `comment: "agent:<sessionId>"`
 * - `/ip/dns` snapshots previousState and writes via `POST /rest/ip/dns/set` (boolean `"true"`/`"false"`)
 * - `/ip/firewall/filter` passes `"place-before"` directly on PUT when a catch-all drop rule exists
 * - `configure_wifi` auto-skips cleanly on CHR (`hasWifi === false`)
 * - Calls `onResourceApplied` immediately after EVERY router mutation so Neon persists incrementally
 */
export async function compileAndApplyPlan(params: {
  sessionId: string;
  profile: RouterProfile;
  plan: PlanOutput;
  validation: ValidationResult;
  routerClient: RouterClient;
  simulateFailureLastStep?: boolean;
  onResourceApplied: (record: AppliedResourceRecord) => Promise<void>;
  onStepProgress?: (event: ApplyStepProgress) => void;
}): Promise<CompileAndApplyResult> {
  const {
    sessionId,
    profile,
    plan,
    validation,
    routerClient,
    simulateFailureLastStep = false,
    onResourceApplied,
    onStepProgress,
  } = params;

  const comment = `agent:${sessionId}`;
  const orderedSteps = orderPlanStepsForApply(plan.steps);
  const previewByStepId = new Map(
    validation.stepPreviews.map((p) => [p.stepId, p])
  );

  const appliedResources: AppliedResourceRecord[] = [];
  let appliedCount = 0;
  let skippedCount = 0;

  const recordApplied = async (record: AppliedResourceRecord) => {
    appliedResources.push(record);
    await onResourceApplied(record);
  };

  // Identify the last non-skipped step for Mode Uji Demo simulated failure
  const activeStepIds = orderedSteps
    .filter((s) => !previewByStepId.get(s.stepId)?.willSkip)
    .map((s) => s.stepId);
  const lastActiveStepId = activeStepIds[activeStepIds.length - 1];

  for (let i = 0; i < orderedSteps.length; i++) {
    const step = orderedSteps[i];
    const preview = previewByStepId.get(step.stepId);

    if (preview?.willSkip) {
      skippedCount++;
      onStepProgress?.({
        stepId: step.stepId,
        index: i + 1,
        total: orderedSteps.length,
        status: "skipped",
        label: step.humanSummary,
        detail: preview.skipReason ?? "Dilewati otomatis.",
      });
      continue;
    }

    try {
      switch (step.intent) {
        case "create_bridge": {
          const br = await routerClient.add("/interface/bridge", {
            name: step.params.name,
            comment,
          });
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/interface/bridge",
            routerId: br[".id"],
            rollbackRank: ROLLBACK_RANK.BRIDGE,
            label: `Bridge ${step.params.name}`,
          });

          for (const port of step.params.ports) {
            const bp = await routerClient.add("/interface/bridge/port", {
              bridge: step.params.name,
              interface: port,
              comment,
            });
            await recordApplied({
              kind: "created",
              stepId: step.stepId,
              menu: "/interface/bridge/port",
              routerId: bp[".id"],
              rollbackRank: ROLLBACK_RANK.BRIDGE_PORT,
              label: `Port ${port} pada ${step.params.name}`,
            });
          }
          break;
        }

        case "add_ip_address": {
          const addr = await routerClient.add("/ip/address", {
            address: step.params.addressCidr,
            interface: step.params.interface,
            comment,
          });
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/ip/address",
            routerId: addr[".id"],
            rollbackRank: ROLLBACK_RANK.IP_ADDRESS,
            label: `IP ${step.params.addressCidr} (${step.params.interface})`,
          });
          break;
        }

        case "setup_dhcp_server": {
          const poolName = `pool-${step.params.interface}`;
          const serverName = `dhcp-${step.params.interface}`;

          const pool = await routerClient.add("/ip/pool", {
            name: poolName,
            ranges: step.params.poolRange,
            comment,
          });
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/ip/pool",
            routerId: pool[".id"],
            rollbackRank: ROLLBACK_RANK.IP_POOL,
            label: `IP Pool ${poolName}`,
          });

          const netBody: Record<string, unknown> = {
            address: step.params.networkCidr,
            gateway: step.params.gatewayIp,
            comment,
          };
          if (step.params.dnsServers && step.params.dnsServers.length > 0) {
            netBody["dns-server"] = step.params.dnsServers.join(",");
          }
          const dhcpNet = await routerClient.add(
            "/ip/dhcp-server/network",
            netBody
          );
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/ip/dhcp-server/network",
            routerId: dhcpNet[".id"],
            rollbackRank: ROLLBACK_RANK.DHCP_NETWORK,
            label: `DHCP Network ${step.params.networkCidr}`,
          });

          const dhcpSrv = await routerClient.add("/ip/dhcp-server", {
            name: serverName,
            interface: step.params.interface,
            "address-pool": poolName,
            disabled: "false",
            comment,
          });
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/ip/dhcp-server",
            routerId: dhcpSrv[".id"],
            rollbackRank: ROLLBACK_RANK.DHCP_SERVER,
            label: `DHCP Server ${serverName}`,
          });
          break;
        }

        case "set_dns_servers": {
          // Verified v7.25.3 quirk: snapshot GET /rest/ip/dns, then POST /rest/ip/dns/set
          const [currentDns] = await routerClient.getRaw("/ip/dns");
          const previousState: Record<string, string> = {
            servers: currentDns?.servers ?? "",
            "allow-remote-requests":
              currentDns?.["allow-remote-requests"] ?? "false",
          };

          await routerClient.set("/ip/dns", {
            servers: step.params.servers.join(","),
            "allow-remote-requests": step.params.allowRemoteRequests
              ? "true"
              : "false",
          });

          await recordApplied({
            kind: "modified",
            stepId: step.stepId,
            menu: "/ip/dns",
            previousState,
            rollbackRank: ROLLBACK_RANK.DNS_SNAPSHOT,
            label: `Pengaturan DNS (${step.params.servers.join(", ")})`,
          });
          break;
        }

        case "add_nat_masquerade": {
          const nat = await routerClient.add("/ip/firewall/nat", {
            chain: "srcnat",
            "out-interface": step.params.outInterface,
            action: "masquerade",
            comment,
          });
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/ip/firewall/nat",
            routerId: nat[".id"],
            rollbackRank: ROLLBACK_RANK.NAT,
            label: `NAT Masquerade (${step.params.outInterface})`,
          });
          break;
        }

        case "configure_wifi": {
          if (!profile.hasWifi) {
            skippedCount++;
            onStepProgress?.({
              stepId: step.stepId,
              index: i + 1,
              total: orderedSteps.length,
              status: "skipped",
              label: step.humanSummary,
              detail:
                "CHR tidak memiliki hardware radio WiFi; dilewati otomatis.",
            });
            continue;
          }

          const wifiMenu: AllowedWriteMenu =
            profile.wifiDriver === "wireless"
              ? "/interface/wireless"
              : "/interface/wifi";
          const radios = await routerClient.getRaw(wifiMenu);
          const master = radios[0];
          if (!master?.[".id"]) {
            throw new Error(
              "Interface radio WiFi utama tidak ditemukan pada router."
            );
          }

          const previousState: Record<string, string> =
            wifiMenu === "/interface/wifi"
              ? {
                  "configuration.ssid":
                    master["configuration.ssid"] ?? "MikroTik",
                  disabled: master.disabled ?? "false",
                }
              : {
                  ssid: master.ssid ?? "MikroTik",
                  disabled: master.disabled ?? "false",
                };

          await routerClient.set(
            wifiMenu,
            wifiMenu === "/interface/wifi"
              ? {
                  "configuration.ssid": step.params.masterSsid,
                  "security.passphrase": step.params.passphrase,
                  disabled: "false",
                }
              : {
                  ssid: step.params.masterSsid,
                  "security-profile": step.params.passphrase,
                  disabled: "false",
                },
            master[".id"]
          );
          await recordApplied({
            kind: "modified",
            stepId: step.stepId,
            menu: wifiMenu,
            routerId: master[".id"],
            previousState,
            rollbackRank: ROLLBACK_RANK.WIFI_MASTER_SNAPSHOT,
            label: `WiFi Utama (${step.params.masterSsid})`,
          });

          const masterName = master.name || "wifi1";
          const existingPorts = await routerClient
            .getRaw("/interface/bridge/port")
            .catch(() => []);
          const masterAlreadyInBridge = existingPorts.some(
            (p) => p.interface === masterName && p.bridge === step.params.bridge
          );
          if (!masterAlreadyInBridge) {
            const masterPort = await routerClient.add(
              "/interface/bridge/port",
              {
                bridge: step.params.bridge,
                interface: masterName,
                comment,
              }
            );
            await recordApplied({
              kind: "created",
              stepId: step.stepId,
              menu: "/interface/bridge/port",
              routerId: masterPort[".id"],
              rollbackRank: ROLLBACK_RANK.WIFI_BRIDGE_PORT,
              label: `Port WiFi ${masterName} pada ${step.params.bridge}`,
            });
          }

          if (step.params.guestSsid) {
            const guestInterfaceName = "wifi-tamu";
            const guestBody =
              wifiMenu === "/interface/wifi"
                ? {
                    name: guestInterfaceName,
                    "master-interface": masterName,
                    "configuration.ssid": step.params.guestSsid,
                    "security.passphrase":
                      step.params.guestPassphrase ?? step.params.passphrase,
                    disabled: "false",
                    comment,
                  }
                : {
                    name: guestInterfaceName,
                    "master-interface": masterName,
                    ssid: step.params.guestSsid,
                    "security-profile":
                      step.params.guestPassphrase ?? step.params.passphrase,
                    disabled: "false",
                    comment,
                  };
            const vap = await routerClient.add(wifiMenu, guestBody);
            await recordApplied({
              kind: "created",
              stepId: step.stepId,
              menu: wifiMenu,
              routerId: vap[".id"],
              rollbackRank: ROLLBACK_RANK.WIFI_VIRTUAL_AP,
              label: `WiFi Tamu (${step.params.guestSsid})`,
            });

            const guestBridge = step.params.guestBridge ?? step.params.bridge;
            const guestPort = await routerClient.add("/interface/bridge/port", {
              bridge: guestBridge,
              interface: guestInterfaceName,
              comment,
            });
            await recordApplied({
              kind: "created",
              stepId: step.stepId,
              menu: "/interface/bridge/port",
              routerId: guestPort[".id"],
              rollbackRank: ROLLBACK_RANK.WIFI_BRIDGE_PORT,
              label: `Port WiFi ${guestInterfaceName} pada ${guestBridge}`,
            });
          }
          break;
        }

        case "add_simple_queue": {
          const maxLimit = `${step.params.maxLimitUpload}/${step.params.maxLimitDownload}`;
          const queue = await routerClient.add("/queue/simple", {
            name: step.params.name,
            target: step.params.targetCidr,
            "max-limit": maxLimit,
            comment,
          });
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/queue/simple",
            routerId: queue[".id"],
            rollbackRank: ROLLBACK_RANK.SIMPLE_QUEUE,
            label: `Limit Bandwidth ${step.params.name} (${maxLimit})`,
          });
          break;
        }

        case "isolate_subnet": {
          const placeBefore = await findPlaceBeforeDropAllId(
            routerClient,
            "forward"
          );
          for (const dst of step.params.blockedTargetSubnets) {
            const body: Record<string, unknown> = {
              chain: "forward",
              action: "drop",
              "src-address": step.params.sourceSubnet,
              "dst-address": dst,
              comment,
            };
            if (placeBefore) {
              body["place-before"] = placeBefore;
            }
            const fw = await routerClient.add("/ip/firewall/filter", body);
            await recordApplied({
              kind: "created",
              stepId: step.stepId,
              menu: "/ip/firewall/filter",
              routerId: fw[".id"],
              rollbackRank: ROLLBACK_RANK.FIREWALL_FILTER,
              label: `Isolasi ${step.params.sourceSubnet} ke ${dst}`,
            });
          }
          break;
        }

        case "block_mgmt_from_subnet": {
          const placeBefore = await findPlaceBeforeDropAllId(
            routerClient,
            "input"
          );
          const ports =
            step.params.ports && step.params.ports.length > 0
              ? step.params.ports
              : DEFAULT_MGMT_PORTS;
          const body: Record<string, unknown> = {
            chain: "input",
            protocol: "tcp",
            "src-address": step.params.sourceSubnet,
            "dst-port": ports.join(","),
            action: "drop",
            comment,
          };
          if (placeBefore) {
            body["place-before"] = placeBefore;
          }
          const fw = await routerClient.add("/ip/firewall/filter", body);
          await recordApplied({
            kind: "created",
            stepId: step.stepId,
            menu: "/ip/firewall/filter",
            routerId: fw[".id"],
            rollbackRank: ROLLBACK_RANK.FIREWALL_FILTER,
            label: `Blokir akses manajemen dari ${step.params.sourceSubnet}`,
          });
          break;
        }
      }

      appliedCount++;

      if (simulateFailureLastStep && step.stepId === lastActiveStepId) {
        onStepProgress?.({
          stepId: step.stepId,
          index: i + 1,
          total: orderedSteps.length,
          status: "failed",
          label: step.humanSummary,
          detail: "Simulasi gagal diaktifkan (Mode Uji Demo).",
        });
        throw new DemoSimulatedFailureError();
      }

      onStepProgress?.({
        stepId: step.stepId,
        index: i + 1,
        total: orderedSteps.length,
        status: "applied",
        label: step.humanSummary,
        detail: "Berhasil diterapkan ke router.",
      });
    } catch (err) {
      if (!(err instanceof DemoSimulatedFailureError)) {
        onStepProgress?.({
          stepId: step.stepId,
          index: i + 1,
          total: orderedSteps.length,
          status: "failed",
          label: step.humanSummary,
          detail: sanitizeRouterErrorForUser(
            err,
            "Gagal menerapkan langkah ini ke router."
          ),
        });
      }
      throw err;
    }
  }

  return {
    appliedCount,
    skippedCount,
    appliedResources,
  };
}
