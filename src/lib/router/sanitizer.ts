import type { PingCheckResult, RouterRecord, WanType } from "./types";

const SENSITIVE_KEY_PATTERNS = [
  /(^|[._-])password$/i,
  /(^|[._-])passphrase$/i,
  /(^|[._-])secret$/i,
  /(^|[._-])mac-address$/i,
  /(^|[._-])serial-number$/i,
  /(^|[._-])preshared-key$/i,
  /(^|[._-])pre-shared-key$/i,
  /(^|[._-])private-key$/i,
];

const FREE_TEXT_KEY_PATTERN = /(^|[._-])(comment|host-name|name|ssid)$/i;

const MAX_FREE_TEXT_LENGTH = 64;

export const ALLOWED_PING_TARGETS = ["8.8.8.8", "1.1.1.1"] as const;
export type AllowedPingTarget = (typeof ALLOWED_PING_TARGETS)[number];

export function isSensitiveRouterField(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

export function sanitizeFreeText(value: string): string {
  return value
    .replace(/[\r\n\t\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FREE_TEXT_LENGTH);
}

export function sanitizeRecord(raw: Record<string, unknown>): RouterRecord {
  const clean: RouterRecord = {};

  for (const [key, val] of Object.entries(raw)) {
    if (isSensitiveRouterField(key)) {
      continue;
    }
    if (val === undefined || val === null) {
      continue;
    }
    const str = String(val);
    clean[key] = FREE_TEXT_KEY_PATTERN.test(key) ? sanitizeFreeText(str) : str;
  }

  return clean;
}

export function sanitizeRecords(
  rows: Array<Record<string, unknown>>
): RouterRecord[] {
  return rows.map((row) => sanitizeRecord(row));
}

export function classifyIpv4(ipOrCidr: string): WanType {
  const ip = ipOrCidr.split("/")[0]?.trim() ?? "";
  const parts = ip.split(".");
  if (parts.length !== 4) return "UNKNOWN";

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return "UNKNOWN";
    const n = Number(part);
    if (n < 0 || n > 255) return "UNKNOWN";
    octets.push(n);
  }

  const [a, b] = octets;

  // CGNAT RFC 6598: 100.64.0.0/10
  if (a === 100 && b >= 64 && b <= 127) {
    return "CGNAT";
  }

  // RFC 1918 private ranges + loopback/link-local
  if (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a === 127 ||
    (a === 169 && b === 254)
  ) {
    return "PRIVATE_NAT";
  }

  return "PUBLIC";
}

export function sanitizeIpAddresses(
  rawAddresses: Array<Record<string, unknown>>,
  wanInterface: string
): { addresses: RouterRecord[]; wanType: WanType } {
  let detectedWanType: WanType = "UNKNOWN";

  const addresses = rawAddresses.map((raw) => {
    const clean = sanitizeRecord(raw);
    const isWan = clean.interface === wanInterface;

    if (isWan && clean.address) {
      const wanType = classifyIpv4(clean.address);
      const isEnabled = clean.disabled !== "true";

      if (isEnabled && wanType !== "UNKNOWN") {
        detectedWanType = wanType;
      }

      // Always mask public WAN IPs even if disabled so secrets never leak
      if (wanType === "PUBLIC") {
        clean.address = "<WAN_PUBLIC_IP>";
        if (clean.network) {
          clean.network = "<WAN_PUBLIC_NETWORK>";
        }
      }
    }

    return clean;
  });

  return { addresses, wanType: detectedWanType };
}

export function validatePingParams(
  target: string,
  count: number
): { target: AllowedPingTarget; count: number } {
  const trimmed = target.trim();
  if (!ALLOWED_PING_TARGETS.includes(trimmed as AllowedPingTarget)) {
    throw new Error(
      `Target ping "${target}" tidak diizinkan. Gunakan hanya: ${ALLOWED_PING_TARGETS.join(", ")}.`
    );
  }
  const safeCount = Math.max(1, Math.min(4, Math.trunc(count || 2)));
  return { target: trimmed as AllowedPingTarget, count: safeCount };
}

/**
 * RouterOS v7.25.3 verified quirk: POST /rest/ping returns an array of
 * cumulative per-packet objects; the final element carries the cumulative
 * sent/received/packet-loss/avg-rtt summary (with durations like "157ms220us").
 */
export function parseRouterOsPingResult(
  target: string,
  rows: Array<Record<string, unknown>>
): PingCheckResult {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      target,
      sent: 0,
      received: 0,
      packetLossPercent: 100,
      reachable: false,
    };
  }

  const last = rows[rows.length - 1] ?? {};
  const sent = Number(last.sent ?? rows.length) || rows.length;
  const received = Number(last.received ?? 0) || 0;
  const packetLossPercent =
    last["packet-loss"] !== undefined
      ? Number(last["packet-loss"])
      : sent > 0
        ? Math.round(((sent - received) / sent) * 100)
        : 100;

  const avgRttRaw = last["avg-rtt"] ?? last.time;
  const avgRtt =
    typeof avgRttRaw === "string" && avgRttRaw.trim().length > 0
      ? avgRttRaw.trim()
      : undefined;

  return {
    target,
    sent,
    received,
    packetLossPercent: Number.isFinite(packetLossPercent)
      ? packetLossPercent
      : 100,
    avgRtt,
    reachable: received > 0,
  };
}
