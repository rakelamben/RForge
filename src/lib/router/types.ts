import type { RouterTargetId } from "@/db/schema";

export type WifiDriver = "wifi" | "wireless";

export type WanType = "PUBLIC" | "PRIVATE_NAT" | "CGNAT" | "UNKNOWN";

export interface RouterProfile {
  id: RouterTargetId;
  label: string;
  host: string;
  port: number;
  username: string;
  password: string;
  tlsInsecure: boolean;
  wanInterface: string;
  protectedInterfaces: string[];
  hasWifi: boolean;
  wifiDriver?: WifiDriver;
  isSandbox: boolean;
}

export interface PublicRouterInfo {
  id: RouterTargetId;
  label: string;
  online: boolean;
  version?: string;
  boardName?: string;
  hasWifi: boolean;
  protectedInterfaces: string[];
  isSandbox: boolean;
}

export const ALLOWED_READ_MENUS = [
  "/system/resource",
  "/interface",
  "/interface/bridge",
  "/interface/bridge/port",
  "/interface/wifi",
  "/interface/wireless",
  "/ip/address",
  "/ip/pool",
  "/ip/dhcp-server/network",
  "/ip/dhcp-server",
  "/ip/dns",
  "/ip/firewall/filter",
  "/ip/firewall/nat",
  "/queue/simple",
  "/ip/service",
] as const;

export type AllowedReadMenu = (typeof ALLOWED_READ_MENUS)[number];

export const ALLOWED_WRITE_MENUS = [
  "/interface/bridge",
  "/interface/bridge/port",
  "/interface/wifi",
  "/interface/wireless",
  "/ip/address",
  "/ip/pool",
  "/ip/dhcp-server/network",
  "/ip/dhcp-server",
  "/ip/dns",
  "/ip/firewall/filter",
  "/ip/firewall/nat",
  "/queue/simple",
] as const;

export type AllowedWriteMenu = (typeof ALLOWED_WRITE_MENUS)[number];

export type RouterRecord = Record<string, string>;

export interface PingStatusResult {
  online: boolean;
  version?: string;
  boardName?: string;
}

export interface SanitizedTopology {
  resource: {
    version: string;
    boardName: string;
    uptime?: string;
    cpuLoad?: string;
  };
  interfaces: RouterRecord[];
  bridges: RouterRecord[];
  bridgePorts: RouterRecord[];
  hasWifi: boolean;
  protectedInterfaces: string[];
}

export interface SanitizedIpDhcp {
  wanInterface: string;
  wanType: WanType;
  addresses: RouterRecord[];
  pools: RouterRecord[];
  dhcpNetworks: RouterRecord[];
  dhcpServers: RouterRecord[];
  dns: RouterRecord;
}

export interface SanitizedSecurityQos {
  firewallFilter: RouterRecord[];
  firewallNat: RouterRecord[];
  simpleQueues: RouterRecord[];
  servicesAudit: RouterRecord[];
}

export interface PingCheckResult {
  target: string;
  sent: number;
  received: number;
  packetLossPercent: number;
  avgRtt?: string;
  reachable: boolean;
}

export interface RouterClient {
  pingStatus(timeoutMs?: number): Promise<PingStatusResult>;
  getTopology(): Promise<SanitizedTopology>;
  getIpAndDhcp(): Promise<SanitizedIpDhcp>;
  getSecurityAndQos(): Promise<SanitizedSecurityQos>;
  runPingCheck(target: string, count: number): Promise<PingCheckResult>;
  add(
    menu: AllowedWriteMenu,
    body: Record<string, unknown>
  ): Promise<{ ".id": string }>;
  set(
    menu: AllowedWriteMenu,
    body: Record<string, unknown>,
    id?: string
  ): Promise<void>;
  remove(menu: AllowedWriteMenu, id: string): Promise<void>;
  getRaw(
    menu: AllowedReadMenu,
    query?: Record<string, string>
  ): Promise<RouterRecord[]>;
}
