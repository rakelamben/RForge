import crypto from "node:crypto";
import type {
  ActiveRunKind,
  AgentSessionStatus,
  ChangeProposalStatus,
} from "@/db/schema";
import type { RouterFacts } from "./schemas";

export const PROPOSAL_APPROVAL_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const READ_RUN_LEASE_TTL_MS = 60 * 1000; // 60 seconds (matches maxDuration=60)
export const MUTATION_RUN_LEASE_TTL_MS = 180 * 1000; // 3 minutes (matches router_locks TTL)
export const MAX_CLARIFY_ROUNDS = 3;

export const ACTIVE_PROPOSAL_STATUSES: ReadonlySet<ChangeProposalStatus> =
  new Set([
    "CLARIFYING",
    "PLANNING",
    "VALIDATING",
    "AWAIT_APPROVAL",
    "APPLYING",
    "VERIFYING",
    "ROLLING_BACK",
  ]);

export const MUTATION_PROPOSAL_STATUSES: ReadonlySet<ChangeProposalStatus> =
  new Set(["APPLYING", "VERIFYING", "ROLLING_BACK"]);

export type SidebarOperationalGroup = "running" | "needs_action" | "history";

/**
 * Deterministic 3-group Sidebar mapping covering ALL 17 statuses + run leases
 * so zero statuses can ever fall through the cracks.
 */
export function deriveSidebarGroup(params: {
  status: AgentSessionStatus;
  activeRunKind?: ActiveRunKind | null;
  activeRunExpiresAt?: Date | null;
  now?: Date;
}): SidebarOperationalGroup {
  const now = params.now ?? new Date();
  const hasLiveRun =
    Boolean(params.activeRunKind) &&
    Boolean(params.activeRunExpiresAt) &&
    (params.activeRunExpiresAt as Date).getTime() > now.getTime();

  if (
    hasLiveRun ||
    params.status === "CREATED" ||
    params.status === "INSPECTING" ||
    params.status === "PLANNING" ||
    params.status === "VALIDATING" ||
    params.status === "APPLYING" ||
    params.status === "VERIFYING" ||
    params.status === "ROLLING_BACK"
  ) {
    return "running";
  }

  if (
    params.status === "AWAIT_CLARIFY" ||
    params.status === "AWAIT_APPROVAL" ||
    params.status === "DONE_WITH_WARNING" ||
    params.status === "STALE"
  ) {
    return "needs_action";
  }

  return "history";
}

export function isRunLeaseActive(
  runKind: ActiveRunKind | null | undefined,
  expiresAt: Date | null | undefined,
  now: Date = new Date()
): boolean {
  if (!runKind || !expiresAt) return false;
  return expiresAt.getTime() > now.getTime();
}

export function proposalStatusToSessionStatus(
  status: ChangeProposalStatus
): AgentSessionStatus {
  if (status === "CLARIFYING") return "AWAIT_CLARIFY";
  return status;
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    const normalized = value.map(stableSortValue);
    return normalized.sort((a, b) =>
      JSON.stringify(a).localeCompare(JSON.stringify(b))
    );
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      out[k] = stableSortValue(v);
    }
    return out;
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 fingerprint of structural RouterOS facts
 * (excluding volatile fields like uptime, running link flaps, or ping latency)
 * so pre-apply drift checks detect out-of-band WinBox/CLI edits cleanly.
 */
export function computeFactsFingerprint(facts: RouterFacts): string {
  const structural = {
    topology: facts.topology
      ? {
          version: facts.topology.resource.version,
          boardName: facts.topology.resource.boardName,
          hasWifi: facts.topology.hasWifi,
          protectedInterfaces: facts.topology.protectedInterfaces,
          interfaces: facts.topology.interfaces.map((i) => ({
            name: i.name,
            type: i.type,
            disabled: i.disabled,
            comment: i.comment,
          })),
          bridges: facts.topology.bridges.map((b) => ({
            name: b.name,
            disabled: b.disabled,
            comment: b.comment,
          })),
          bridgePorts: facts.topology.bridgePorts.map((p) => ({
            bridge: p.bridge,
            interface: p.interface,
            disabled: p.disabled,
          })),
        }
      : null,
    ipAndDhcp: facts.ipAndDhcp
      ? {
          wanType: facts.ipAndDhcp.wanType,
          addresses: facts.ipAndDhcp.addresses.map((a) => ({
            address: a.address,
            network: a.network,
            interface: a.interface,
            disabled: a.disabled,
          })),
          pools: facts.ipAndDhcp.pools.map((p) => ({
            name: p.name,
            ranges: p.ranges,
          })),
          dhcpNetworks: facts.ipAndDhcp.dhcpNetworks.map((n) => ({
            address: n.address,
            gateway: n.gateway,
            dnsServer: n["dns-server"] ?? n.dnsServer,
          })),
          dhcpServers: facts.ipAndDhcp.dhcpServers.map((s) => ({
            name: s.name,
            interface: s.interface,
            addressPool: s["address-pool"] ?? s.addressPool,
            disabled: s.disabled,
            invalid: s.invalid,
          })),
          dns: {
            servers: facts.ipAndDhcp.dns.servers,
            allowRemoteRequests:
              facts.ipAndDhcp.dns["allow-remote-requests"] ??
              facts.ipAndDhcp.dns.allowRemoteRequests,
          },
        }
      : null,
    securityAndQos: facts.securityAndQos
      ? {
          firewallFilter: facts.securityAndQos.firewallFilter.map((f) => ({
            chain: f.chain,
            action: f.action,
            srcAddress: f["src-address"] ?? f.srcAddress,
            dstAddress: f["dst-address"] ?? f.dstAddress,
            protocol: f.protocol,
            dstPort: f["dst-port"] ?? f.dstPort,
            disabled: f.disabled,
          })),
          firewallNat: facts.securityAndQos.firewallNat.map((n) => ({
            chain: n.chain,
            action: n.action,
            outInterface: n["out-interface"] ?? n.outInterface,
            disabled: n.disabled,
          })),
          simpleQueues: facts.securityAndQos.simpleQueues.map((q) => ({
            name: q.name,
            target: q.target,
            maxLimit: q["max-limit"] ?? q.maxLimit,
            disabled: q.disabled,
          })),
        }
      : null,
  };

  const canonical = JSON.stringify(stableSortValue(structural));
  return crypto.createHash("sha256").update(canonical).digest("hex");
}
