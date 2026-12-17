import type {
  IntentStep,
  RouterFacts,
  ValidatedStepPreview,
} from "./schemas";

const DEFAULT_MGMT_PORTS = [8291, 443, 80, 22, 8728, 8729];

/**
 * Translates an intent step into Frame 3's Unified Structured Diff Row using
 * native RouterOS v7 menu paths (NEVER internal backend intent names or raw session IDs).
 */
export function buildStepDiffPreview(params: {
  step: IntentStep;
  risk: "normal" | "high";
  willSkip: boolean;
  skipReason?: string;
  facts: RouterFacts;
}): ValidatedStepPreview {
  const { step, risk, willSkip, skipReason, facts } = params;

  switch (step.intent) {
    case "create_bridge": {
      const portsText =
        step.params.ports.length > 0
          ? `${step.params.ports.join(", ")} → ${step.params.name}`
          : step.params.name;
      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "add",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/interface/bridge",
        routerOsSubtext: `/interface/bridge · ${portsText}`,
        restCalls: [
          {
            method: "PUT",
            endpoint: "/rest/interface/bridge",
            payload: { name: step.params.name },
          },
          ...step.params.ports.map((port) => ({
            method: "PUT" as const,
            endpoint: "/rest/interface/bridge/port",
            payload: { bridge: step.params.name, interface: port },
          })),
        ],
        rollbackNote:
          "Rollback: lepas port bridge lalu hapus bridge secara otomatis.",
      };
    }

    case "add_ip_address": {
      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "add",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/ip/address",
        routerOsSubtext: `/ip/address · ${step.params.addressCidr} pada ${step.params.interface}`,
        restCalls: [
          {
            method: "PUT",
            endpoint: "/rest/ip/address",
            payload: {
              address: step.params.addressCidr,
              interface: step.params.interface,
            },
          },
        ],
        rollbackNote: "Rollback: hapus alamat IP yang ditambahkan dari interface.",
      };
    }

    case "setup_dhcp_server": {
      const poolName = `pool-${step.params.interface}`;
      const serverName = `dhcp-${step.params.interface}`;
      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "add",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/ip/dhcp-server",
        routerOsSubtext: `/ip/dhcp-server · ${step.params.networkCidr} · pool ${step.params.poolRange}`,
        restCalls: [
          {
            method: "PUT",
            endpoint: "/rest/ip/pool",
            payload: { name: poolName, ranges: step.params.poolRange },
          },
          {
            method: "PUT",
            endpoint: "/rest/ip/dhcp-server/network",
            payload: {
              address: step.params.networkCidr,
              gateway: step.params.gatewayIp,
              ...(step.params.dnsServers?.length
                ? { "dns-server": step.params.dnsServers.join(",") }
                : {}),
            },
          },
          {
            method: "PUT",
            endpoint: "/rest/ip/dhcp-server",
            payload: {
              name: serverName,
              interface: step.params.interface,
              "address-pool": poolName,
              disabled: "false",
            },
          },
        ],
        rollbackNote:
          "Rollback: hapus DHCP server, DHCP network, lalu IP pool secara berurutan.",
      };
    }

    case "add_nat_masquerade": {
      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "add",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/ip/firewall/nat",
        routerOsSubtext: willSkip
          ? `/ip/firewall/nat · ${skipReason ?? "Sudah aktif"}`
          : `/ip/firewall/nat · srcnat masquerade → ${step.params.outInterface}`,
        restCalls: [
          {
            method: "PUT",
            endpoint: "/rest/ip/firewall/nat",
            payload: {
              chain: "srcnat",
              "out-interface": step.params.outInterface,
              action: "masquerade",
            },
          },
        ],
        rollbackNote: "Rollback: hapus aturan NAT masquerade yang ditambahkan.",
      };
    }

    case "set_dns_servers": {
      const currentServers = facts.ipAndDhcp?.dns.servers || "(kosong)";
      const currentRemote =
        facts.ipAndDhcp?.dns["allow-remote-requests"] ??
        facts.ipAndDhcp?.dns.allowRemoteRequests ??
        "false";
      const nextServers = step.params.servers.join(",");
      const nextRemote = step.params.allowRemoteRequests ? "true" : "false";

      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "modify",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/ip/dns",
        routerOsSubtext: `/ip/dns · ${nextServers} · allow-remote-requests=${nextRemote}`,
        restCalls: [
          {
            method: "POST",
            endpoint: "/rest/ip/dns/set",
            payload: {
              servers: nextServers,
              "allow-remote-requests": nextRemote,
            },
          },
        ],
        beforeAfter: [
          { field: "servers", before: currentServers, after: nextServers },
          {
            field: "allow-remote-requests",
            before: currentRemote,
            after: nextRemote,
          },
        ],
        rollbackNote:
          "Rollback: pulihkan snapshot pengaturan DNS sebelumnya via POST /rest/ip/dns/set.",
      };
    }

    case "add_simple_queue": {
      const maxLimit = `${step.params.maxLimitUpload}/${step.params.maxLimitDownload}`;
      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "add",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/queue/simple",
        routerOsSubtext: `/queue/simple · ${step.params.targetCidr} · ${maxLimit}`,
        restCalls: [
          {
            method: "PUT",
            endpoint: "/rest/queue/simple",
            payload: {
              name: step.params.name,
              target: step.params.targetCidr,
              "max-limit": maxLimit,
            },
          },
        ],
        rollbackNote: "Rollback: hapus aturan limit bandwidth simple queue.",
      };
    }

    case "isolate_subnet": {
      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "add",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/ip/firewall/filter",
        routerOsSubtext: `/ip/firewall/filter · forward drop ${step.params.sourceSubnet} → ${step.params.blockedTargetSubnets.join(", ")}`,
        restCalls: step.params.blockedTargetSubnets.map((dst) => ({
          method: "PUT" as const,
          endpoint: "/rest/ip/firewall/filter",
          payload: {
            chain: "forward",
            action: "drop",
            "src-address": step.params.sourceSubnet,
            "dst-address": dst,
          },
        })),
        rollbackNote:
          "Rollback: hapus aturan firewall isolasi lebih dulu sebelum melepas IP/bridge.",
      };
    }

    case "block_mgmt_from_subnet": {
      const ports =
        step.params.ports && step.params.ports.length > 0
          ? step.params.ports
          : DEFAULT_MGMT_PORTS;
      const portList = ports.join(",");
      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "add",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/ip/firewall/filter",
        routerOsSubtext: `/ip/firewall/filter · input drop tcp ${ports.join(", ")} dari ${step.params.sourceSubnet}`,
        restCalls: [
          {
            method: "PUT",
            endpoint: "/rest/ip/firewall/filter",
            payload: {
              chain: "input",
              protocol: "tcp",
              "src-address": step.params.sourceSubnet,
              "dst-port": portList,
              action: "drop",
            },
          },
        ],
        rollbackNote:
          "Rollback: hapus aturan blokir port manajemen paling awal sebelum objek lain.",
      };
    }

    case "configure_wifi": {
      const existingWifi = (facts.topology?.interfaces ?? []).find(
        (i) => i.type === "wifi" || i.type === "wlan"
      );
      const beforeSsid =
        existingWifi?.["configuration.ssid"] ??
        existingWifi?.ssid ??
        "(default radio)";

      return {
        stepId: step.stepId,
        humanSummary: step.humanSummary,
        actionKind: willSkip ? "skip" : "modify",
        risk,
        willSkip,
        skipReason,
        routerOsMenu: "/interface/wifi",
        routerOsSubtext: willSkip
          ? `/interface/wifi · ${skipReason ?? "CHR tidak memiliki radio WiFi"}`
          : `/interface/wifi · SSID ${step.params.masterSsid}${step.params.guestSsid ? ` & ${step.params.guestSsid}` : ""}`,
        restCalls: willSkip
          ? []
          : [
              {
                method: "PATCH",
                endpoint: "/rest/interface/wifi",
                payload: {
                  "configuration.ssid": step.params.masterSsid,
                  "security.passphrase": "<TEREDAKSI>",
                  bridge: step.params.bridge,
                },
              },
              ...(step.params.guestSsid
                ? [
                    {
                      method: "PUT" as const,
                      endpoint: "/rest/interface/wifi",
                      payload: {
                        "configuration.ssid": step.params.guestSsid,
                        "security.passphrase": "<TEREDAKSI>",
                        bridge: step.params.guestBridge ?? step.params.bridge,
                      },
                    },
                  ]
                : []),
            ],
        beforeAfter: willSkip
          ? undefined
          : [
              {
                field: "configuration.ssid",
                before: beforeSsid,
                after: step.params.masterSsid,
              },
            ],
        rollbackNote: willSkip
          ? "Dilewati otomatis karena perangkat CHR tidak memiliki hardware radio WiFi."
          : "Rollback: pulihkan konfigurasi radio WiFi utama & hapus Virtual AP tamu.",
      };
    }
  }
}
