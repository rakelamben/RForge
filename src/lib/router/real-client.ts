import https from "node:https";
import {
  assertAllowedReadMenu,
  assertAllowedWriteMenu,
  assertValidRouterId,
} from "./allowlist";
import {
  parseRouterOsPingResult,
  sanitizeIpAddresses,
  sanitizeRecord,
  sanitizeRecords,
  validatePingParams,
} from "./sanitizer";
import type {
  AllowedReadMenu,
  AllowedWriteMenu,
  PingCheckResult,
  PingStatusResult,
  RouterClient,
  RouterProfile,
  RouterRecord,
  SanitizedIpDhcp,
  SanitizedSecurityQos,
  SanitizedTopology,
} from "./types";

const PROPLISTS: Partial<Record<AllowedReadMenu, string>> = {
  "/system/resource": "version,board-name,uptime,cpu-load",
  "/interface": ".id,name,type,running,disabled,comment",
  "/interface/bridge": ".id,name,running,disabled,comment",
  "/interface/bridge/port": ".id,bridge,interface,disabled,comment",
  "/interface/wifi":
    ".id,name,configuration.ssid,disabled,running,comment",
  "/interface/wireless": ".id,name,ssid,disabled,running,comment",
  "/ip/address": ".id,address,network,interface,disabled,comment",
  "/ip/pool": ".id,name,ranges,comment",
  "/ip/dhcp-server/network": ".id,address,gateway,dns-server,comment",
  "/ip/dhcp-server":
    ".id,name,interface,address-pool,disabled,invalid,comment",
  "/ip/dns": "servers,dynamic-servers,allow-remote-requests",
  "/ip/firewall/filter":
    ".id,chain,action,src-address,dst-address,protocol,dst-port,disabled,comment",
  "/ip/firewall/nat":
    ".id,chain,action,out-interface,src-address,disabled,comment",
  "/queue/simple": ".id,name,target,max-limit,disabled,comment",
  "/ip/service": ".id,name,port,disabled",
};

export type HttpMethod = "GET" | "PUT" | "PATCH" | "POST" | "DELETE";

export interface RawHttpResult<T = unknown> {
  status: number;
  data: T;
}

export type RouterHttpTransport = <T = unknown>(
  method: HttpMethod,
  path: string,
  body: Record<string, unknown> | undefined,
  timeoutMs: number
) => Promise<RawHttpResult<T>>;

/**
 * Builds a RouterOS v7 REST query path while keeping literal commas inside
 * `.proplist` (RouterOS rejects `%2C`-encoded proplist items on some builds)
 * and preventing caller-supplied `query` from overriding `.proplist`.
 */
export function buildRouterQueryPath(
  menu: AllowedReadMenu,
  query?: Record<string, string>
): string {
  const segments: string[] = [];
  const proplist = PROPLISTS[menu];
  if (proplist) {
    segments.push(`.proplist=${proplist}`);
  }
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (key.toLowerCase() === ".proplist") {
        continue;
      }
      segments.push(
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
      );
    }
  }
  return segments.length > 0 ? `${menu}?${segments.join("&")}` : menu;
}

function createNodeHttpsTransport(profile: RouterProfile): RouterHttpTransport {
  const authHeader =
    "Basic " +
    Buffer.from(`${profile.username}:${profile.password}`).toString("base64");
  // Cap concurrent TLS handshakes to RouterOS www-ssl (single-core CHR & hAP
  // routers can stall/drop connections when blasted with 10+ simultaneous TLS sockets).
  const agent = new https.Agent({
    keepAlive: false,
    maxSockets: 2,
    rejectUnauthorized: !profile.tlsInsecure,
  });

  return function nodeHttpsTransport<T = unknown>(
    method: HttpMethod,
    path: string,
    body: Record<string, unknown> | undefined,
    timeoutMs: number
  ): Promise<RawHttpResult<T>> {
    return new Promise((resolve, reject) => {
      const payload = body !== undefined ? JSON.stringify(body) : undefined;
      let settled = false;
      let activeTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        if (activeTimer) clearTimeout(activeTimer);
        clearTimeout(outerQueueTimer);
        fn();
      };

      const req = https.request(
        {
          hostname: profile.host,
          port: profile.port,
          path: `/rest${path}`,
          method,
          agent,
          rejectUnauthorized: !profile.tlsInsecure,
          timeout: timeoutMs,
          headers: {
            Authorization: authHeader,
            Accept: "application/json",
            ...(payload
              ? {
                  "Content-Type": "application/json",
                  "Content-Length": Buffer.byteLength(payload),
                }
              : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer | string) => {
            chunks.push(
              typeof chunk === "string" ? Buffer.from(chunk) : chunk
            );
          });
          res.on("end", () => {
            const raw = Buffer.concat(chunks).toString("utf8");
            const status = res.statusCode ?? 0;
            finish(() => {
              try {
                const data = raw ? (JSON.parse(raw) as T) : ({} as T);
                resolve({ status, data });
              } catch {
                resolve({ status, data: raw as unknown as T });
              }
            });
          });
        }
      );

      // Start per-request deadline once dispatched onto a socket (not while queued in agent pool)
      req.on("socket", () => {
        if (settled || activeTimer) return;
        activeTimer = setTimeout(() => {
          req.destroy(new Error(`Timeout menghubungi router (${timeoutMs}ms)`));
        }, timeoutMs);
      });

      // Outer safety deadline so queued requests can never hang indefinitely
      const outerQueueTimer = setTimeout(() => {
        req.destroy(new Error(`Timeout menghubungi router (${timeoutMs}ms)`));
      }, Math.max(timeoutMs * 3, 20000));

      req.on("timeout", () => {
        req.destroy(new Error(`Timeout menghubungi router (${timeoutMs}ms)`));
      });
      req.on("error", (err) => finish(() => reject(err)));

      if (payload) req.write(payload);
      req.end();
    });
  };
}

export class RealRouterClient implements RouterClient {
  private readonly profile: RouterProfile;
  private readonly transport: RouterHttpTransport;

  constructor(profile: RouterProfile, transport?: RouterHttpTransport) {
    this.profile = profile;
    this.transport = transport ?? createNodeHttpsTransport(profile);
  }

  private async requestOk<T = unknown>(
    method: HttpMethod,
    path: string,
    body?: Record<string, unknown>,
    timeoutMs = 10000
  ): Promise<T> {
    const res = await this.transport<T>(method, path, body, timeoutMs);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(
        `RouterOS ${method} ${path} gagal (HTTP ${res.status}): ${JSON.stringify(res.data)}`
      );
    }
    return res.data;
  }

  private async getListOrObject(
    menu: AllowedReadMenu,
    query?: Record<string, string>,
    timeoutMs = 10000
  ): Promise<Record<string, unknown>[]> {
    const safeMenu = assertAllowedReadMenu(menu);
    const data = await this.requestOk<unknown>(
      "GET",
      buildRouterQueryPath(safeMenu, query),
      undefined,
      timeoutMs
    );
    if (Array.isArray(data)) {
      return data as Record<string, unknown>[];
    }
    if (data && typeof data === "object") {
      return [data as Record<string, unknown>];
    }
    return [];
  }

  async pingStatus(timeoutMs = 2000): Promise<PingStatusResult> {
    try {
      const [resource] = await this.getListOrObject(
        "/system/resource",
        undefined,
        timeoutMs
      );
      if (!resource) {
        return { online: false };
      }
      return {
        online: true,
        version:
          typeof resource.version === "string"
            ? resource.version.split(" ")[0]
            : undefined,
        boardName:
          typeof resource["board-name"] === "string"
            ? resource["board-name"]
            : undefined,
      };
    } catch {
      // Never return raw Node network errors (which contain internal host/IP & port)
      return { online: false };
    }
  }

  async getTopology(): Promise<SanitizedTopology> {
    const [resourceRows, interfaces, bridges, bridgePorts] = await Promise.all([
      this.getListOrObject("/system/resource"),
      this.getListOrObject("/interface"),
      this.getListOrObject("/interface/bridge"),
      this.getListOrObject("/interface/bridge/port"),
    ]);

    const resObj = sanitizeRecord(resourceRows[0] ?? {});
    return {
      resource: {
        version: resObj.version ?? "unknown",
        boardName: resObj["board-name"] ?? this.profile.label,
        uptime: resObj.uptime,
        cpuLoad: resObj["cpu-load"],
      },
      interfaces: sanitizeRecords(interfaces),
      bridges: sanitizeRecords(bridges),
      bridgePorts: sanitizeRecords(bridgePorts),
      hasWifi: this.profile.hasWifi,
      protectedInterfaces: [...this.profile.protectedInterfaces],
    };
  }

  async getIpAndDhcp(): Promise<SanitizedIpDhcp> {
    const [rawAddresses, pools, dhcpNetworks, dhcpServers, dnsRows] =
      await Promise.all([
        this.getListOrObject("/ip/address"),
        this.getListOrObject("/ip/pool"),
        this.getListOrObject("/ip/dhcp-server/network"),
        this.getListOrObject("/ip/dhcp-server"),
        this.getListOrObject("/ip/dns"),
      ]);

    const { addresses, wanType } = sanitizeIpAddresses(
      rawAddresses,
      this.profile.wanInterface
    );

    return {
      wanInterface: this.profile.wanInterface,
      wanType,
      addresses,
      pools: sanitizeRecords(pools),
      dhcpNetworks: sanitizeRecords(dhcpNetworks),
      dhcpServers: sanitizeRecords(dhcpServers),
      dns: sanitizeRecord(dnsRows[0] ?? {}),
    };
  }

  async getSecurityAndQos(): Promise<SanitizedSecurityQos> {
    const [firewallFilter, firewallNat, simpleQueues, servicesAudit] =
      await Promise.all([
        this.getListOrObject("/ip/firewall/filter"),
        this.getListOrObject("/ip/firewall/nat"),
        this.getListOrObject("/queue/simple"),
        this.getListOrObject("/ip/service"),
      ]);

    return {
      firewallFilter: sanitizeRecords(firewallFilter),
      firewallNat: sanitizeRecords(firewallNat),
      simpleQueues: sanitizeRecords(simpleQueues),
      servicesAudit: sanitizeRecords(servicesAudit),
    };
  }

  async runPingCheck(target: string, count: number): Promise<PingCheckResult> {
    const safe = validatePingParams(target, count);
    const data = await this.requestOk<Record<string, unknown>[]>(
      "POST",
      "/ping",
      {
        address: safe.target,
        count: String(safe.count),
      },
      10000
    );

    return parseRouterOsPingResult(safe.target, Array.isArray(data) ? data : []);
  }

  async add(
    menu: AllowedWriteMenu,
    body: Record<string, unknown>
  ): Promise<{ ".id": string }> {
    const safeMenu = assertAllowedWriteMenu(menu);
    const data = await this.requestOk<Record<string, unknown>>(
      "PUT",
      safeMenu,
      body
    );
    const id = data?.[".id"];
    if (typeof id !== "string" || !id) {
      throw new Error(
        `RouterOS PUT ${safeMenu} tidak mengembalikan .id: ${JSON.stringify(data)}`
      );
    }
    return { ".id": id };
  }

  async set(
    menu: AllowedWriteMenu,
    body: Record<string, unknown>,
    id?: string
  ): Promise<void> {
    const safeMenu = assertAllowedWriteMenu(menu);
    // Verified RouterOS v7.25.3 quirk: singleton /ip/dns rejects PATCH (HTTP 400)
    // and requires POST /rest/ip/dns/set.
    if (safeMenu === "/ip/dns") {
      await this.requestOk("POST", "/ip/dns/set", body);
      return;
    }

    if (!id) {
      throw new Error(`RouterOS PATCH ${safeMenu} memerlukan .id objek.`);
    }
    const safeId = assertValidRouterId(id);
    await this.requestOk("PATCH", `${safeMenu}/${safeId}`, body);
  }

  async remove(menu: AllowedWriteMenu, id: string): Promise<void> {
    const safeMenu = assertAllowedWriteMenu(menu);
    const safeId = assertValidRouterId(id);
    await this.requestOk("DELETE", `${safeMenu}/${safeId}`);
  }

  async getRaw(
    menu: AllowedReadMenu,
    query?: Record<string, string>
  ): Promise<RouterRecord[]> {
    const safeMenu = assertAllowedReadMenu(menu);
    const rows = await this.getListOrObject(safeMenu, query);
    if (safeMenu === "/ip/address") {
      return sanitizeIpAddresses(rows, this.profile.wanInterface).addresses;
    }
    return sanitizeRecords(rows);
  }
}
