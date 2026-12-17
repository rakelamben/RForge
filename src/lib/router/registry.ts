import type { RouterTargetId } from "@/db/schema";
import type {
  PingStatusResult,
  PublicRouterInfo,
  RouterProfile,
  WifiDriver,
} from "./types";

function parseList(raw: string | undefined, fallback: string[]): string[] {
  if (!raw?.trim()) return fallback;
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parsePort(raw: string | undefined, fallback = 443): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 65535 ? n : fallback;
}

function ensureProtectedInvariants(
  protectedList: string[],
  wanInterface: string
): string[] {
  return Array.from(new Set([...protectedList, wanInterface, "lo"]));
}

interface EnvProfileSpec {
  prefix: string;
  id: RouterTargetId;
  defaultLabel: string;
  defaultExtraProtected?: string[];
  hasWifi: boolean;
  isSandbox: boolean;
}

function readEnvProfile(spec: EnvProfileSpec): RouterProfile | null {
  const host = process.env[`${spec.prefix}_HOST`]?.trim();
  if (!host) return null;

  const wan = process.env[`${spec.prefix}_WAN`]?.trim() || "ether1";
  const defaultProtected = [wan, ...(spec.defaultExtraProtected ?? []), "lo"];
  const configuredProtected = parseList(
    process.env[`${spec.prefix}_PROTECTED`],
    defaultProtected
  );

  const driverEnv = process.env[`${spec.prefix}_WIFI_DRIVER`]?.trim();

  return {
    id: spec.id,
    label: process.env[`${spec.prefix}_LABEL`]?.trim() || spec.defaultLabel,
    host,
    port: parsePort(process.env[`${spec.prefix}_PORT`], 443),
    username: process.env[`${spec.prefix}_USER`]?.trim() || "agent-svc",
    password: process.env[`${spec.prefix}_PASS`]?.trim() || "",
    tlsInsecure: process.env[`${spec.prefix}_TLS_INSECURE`] !== "false",
    wanInterface: wan,
    protectedInterfaces: ensureProtectedInvariants(configuredProtected, wan),
    hasWifi: spec.hasWifi,
    ...(spec.hasWifi
      ? {
          wifiDriver: (driverEnv === "wireless"
            ? "wireless"
            : "wifi") as WifiDriver,
        }
      : {}),
    isSandbox: spec.isSandbox,
  };
}

const ENV_PROFILE_SPECS: EnvProfileSpec[] = [
  {
    prefix: "CHR_VPS",
    id: "chr-vps",
    defaultLabel: "CHR VPS Sandbox",
    hasWifi: false,
    isSandbox: true,
  },
  {
    prefix: "CHR_LOCAL",
    id: "chr-local",
    defaultLabel: "CHR Lokal VirtualBox",
    defaultExtraProtected: ["ether2"],
    hasWifi: false,
    isSandbox: true,
  },
  {
    prefix: "HAP_FISIK",
    id: "hap-fisik",
    defaultLabel: "MikroTik hAP Fisik",
    hasWifi: true,
    isSandbox: false,
  },
];

export function getConfiguredRouterProfiles(): RouterProfile[] {
  const profiles: RouterProfile[] = [];

  for (const spec of ENV_PROFILE_SPECS) {
    const profile = readEnvProfile(spec);
    if (profile) {
      profiles.push(profile);
    }
  }

  // Built-in Mock Sandbox is always available for zero-hardware testing
  profiles.push({
    id: "mock",
    label: "Sandbox Simulasi (Mock)",
    host: "mock.internal",
    port: 443,
    username: "agent-svc",
    password: "",
    tlsInsecure: true,
    wanInterface: "ether1",
    protectedInterfaces: ["ether1", "ether2", "lo"],
    hasWifi: false,
    isSandbox: true,
  });

  return profiles;
}

export function getRouterProfile(id: RouterTargetId): RouterProfile | null {
  return getConfiguredRouterProfiles().find((p) => p.id === id) ?? null;
}

export function toPublicRouterInfo(
  profile: RouterProfile,
  status: PingStatusResult
): PublicRouterInfo {
  return {
    id: profile.id,
    label: profile.label,
    online: status.online,
    ...(status.version ? { version: status.version } : {}),
    ...(status.boardName ? { boardName: status.boardName } : {}),
    hasWifi: profile.hasWifi,
    protectedInterfaces: [...profile.protectedInterfaces],
    isSandbox: profile.isSandbox,
  };
}

export function getInitialPublicRouters(): PublicRouterInfo[] {
  return getConfiguredRouterProfiles().map((profile) =>
    toPublicRouterInfo(profile, {
      online: profile.id === "mock",
      ...(profile.id === "mock" ? { version: "7.25.3" } : {}),
    })
  );
}
