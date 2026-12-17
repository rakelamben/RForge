import type { RouterClient, WanType } from "@/lib/router/types";
import type {
  ReadToolCall,
  ReadToolExecutionResult,
  ReadToolName,
  ReadToolRunner,
} from "@/lib/llm/types";
import type { RouterFacts } from "./schemas";

export const TOOL_DISPLAY_LABELS: Record<ReadToolName, string> = {
  get_topology: "Memeriksa topologi & interface",
  get_ip_and_dhcp: "Memeriksa alamat IP, DHCP & DNS",
  get_security_and_qos: "Memeriksa firewall, NAT & layanan",
  run_ping_check: "Menguji konektivitas ping",
};

const WAN_TYPE_LABELS: Record<WanType, string> = {
  PUBLIC: "IP Publik",
  PRIVATE_NAT: "NAT Privat (Double NAT)",
  CGNAT: "CGNAT",
  UNKNOWN: "belum terdeteksi",
};

export interface ReadToolRunnerHooks {
  onStart?: (toolName: ReadToolName, label: string) => void;
  onDone?: (result: ReadToolExecutionResult, label: string) => void;
}

export function createRouterReadToolRunner(
  client: RouterClient,
  hooks?: ReadToolRunnerHooks
): ReadToolRunner {
  const facts: RouterFacts = {};

  return {
    async execute(call: ReadToolCall): Promise<ReadToolExecutionResult> {
      const label = TOOL_DISPLAY_LABELS[call.name];
      hooks?.onStart?.(call.name, label);
      const startedAt = Date.now();

      try {
        if (call.name === "get_topology") {
          const topology = await client.getTopology();
          facts.topology = topology;
          const warnings: string[] = [];
          if (!topology.hasWifi) {
            warnings.push("Perangkat CHR tanpa hardware WiFi.");
          }
          const result: ReadToolExecutionResult = {
            toolName: call.name,
            summary: `RouterOS v${topology.resource.version} · ${topology.interfaces.length} interface, ${topology.bridges.length} bridge`,
            data: topology,
            durationMs: Date.now() - startedAt,
            status: "ok",
            ...(warnings.length > 0 ? { warnings } : {}),
          };
          hooks?.onDone?.(result, label);
          return result;
        }

        if (call.name === "get_ip_and_dhcp") {
          const ipAndDhcp = await client.getIpAndDhcp();
          facts.ipAndDhcp = ipAndDhcp;
          const warnings: string[] = [];
          if (ipAndDhcp.wanType === "PRIVATE_NAT") {
            warnings.push("WAN berada di belakang NAT privat (Double NAT).");
          } else if (ipAndDhcp.wanType === "CGNAT") {
            warnings.push("WAN menggunakan IP CGNAT (100.64.0.0/10).");
          }
          const result: ReadToolExecutionResult = {
            toolName: call.name,
            summary: `${ipAndDhcp.addresses.length} alamat IP (WAN ${WAN_TYPE_LABELS[ipAndDhcp.wanType]}), ${ipAndDhcp.dhcpServers.length} DHCP server`,
            data: ipAndDhcp,
            durationMs: Date.now() - startedAt,
            status: warnings.length > 0 ? "warning" : "ok",
            ...(warnings.length > 0 ? { warnings } : {}),
          };
          hooks?.onDone?.(result, label);
          return result;
        }

        if (call.name === "get_security_and_qos") {
          const sec = await client.getSecurityAndQos();
          facts.securityAndQos = sec;
          const warnings: string[] = [];
          const riskyServices = sec.servicesAudit
            .filter(
              (s) =>
                (s.name === "telnet" || s.name === "ftp") &&
                s.disabled !== "true"
            )
            .map((s) => s.name);
          if (riskyServices.length > 0) {
            warnings.push(
              `Layanan rawan aktif: ${riskyServices.join(", ")}.`
            );
          }
          const result: ReadToolExecutionResult = {
            toolName: call.name,
            summary: `${sec.firewallFilter.length} firewall filter, ${sec.firewallNat.length} NAT, ${sec.simpleQueues.length} queue`,
            data: sec,
            durationMs: Date.now() - startedAt,
            status: warnings.length > 0 ? "warning" : "ok",
            ...(warnings.length > 0 ? { warnings } : {}),
          };
          hooks?.onDone?.(result, label);
          return result;
        }

        if (call.name === "run_ping_check") {
          const target =
            typeof call.args.target === "string" ? call.args.target : "8.8.8.8";
          const count =
            typeof call.args.count === "number" ? call.args.count : 2;
          const ping = await client.runPingCheck(target, count);
          facts.pingCheck = ping;
          const result: ReadToolExecutionResult = {
            toolName: call.name,
            summary: ping.reachable
              ? `Ping ${ping.target} berhasil (${ping.received}/${ping.sent}${ping.avgRtt ? `, ${ping.avgRtt}` : ""})`
              : `Ping ${ping.target} timeout (0/${ping.sent})`,
            data: ping,
            durationMs: Date.now() - startedAt,
            status: ping.reachable ? "ok" : "warning",
            ...(!ping.reachable
              ? { warnings: [`Ping ke ${ping.target} timeout.`] }
              : {}),
          };
          hooks?.onDone?.(result, label);
          return result;
        }

        throw new Error(`Tool baca tidak dikenali: ${String(call.name)}`);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Gagal menjalankan inspeksi.";
        const errorResult: ReadToolExecutionResult = {
          toolName: call.name,
          summary: message,
          data: { error: message },
          durationMs: Date.now() - startedAt,
          status: "error",
        };
        hooks?.onDone?.(errorResult, label);
        return errorResult;
      }
    },

    getCollectedFacts(): RouterFacts {
      return { ...facts };
    },
  };
}
