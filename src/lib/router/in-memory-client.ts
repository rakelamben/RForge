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
  RouterRecord,
  SanitizedIpDhcp,
  SanitizedSecurityQos,
  SanitizedTopology,
} from "./types";

export interface InMemoryRouterOptions {
  online?: boolean;
  version?: string;
  boardName?: string;
  wanInterface?: string;
  wanAddress?: string;
  protectedInterfaces?: string[];
  hasWifi?: boolean;
  pingReachable?: boolean;
  pingAvgRtt?: string;
  enforceReverseDependencies?: boolean;
  initialTables?: Partial<Record<AllowedReadMenu, Record<string, unknown>[]>>;
  initialDns?: Record<string, unknown>;
}

export class InMemoryRouterClient implements RouterClient {
  private readonly online: boolean;
  private readonly version: string;
  private readonly boardName: string;
  private readonly wanInterface: string;
  private readonly protectedInterfaces: string[];
  private readonly hasWifi: boolean;
  private readonly pingReachable: boolean;
  private readonly pingAvgRtt: string;
  private readonly enforceReverseDependencies: boolean;
  private nextId = 100;
  private tables: Partial<Record<AllowedReadMenu, Record<string, unknown>[]>>;
  private dnsState: Record<string, unknown>;

  constructor(options: InMemoryRouterOptions = {}) {
    this.online = options.online ?? true;
    this.version = options.version ?? "7.25.3";
    this.boardName = options.boardName ?? "CHR Sandbox (Mock)";
    this.wanInterface = options.wanInterface ?? "ether1";
    this.protectedInterfaces = options.protectedInterfaces ?? [
      "ether1",
      "ether2",
      "lo",
    ];
    this.hasWifi = options.hasWifi ?? false;
    this.pingReachable = options.pingReachable ?? true;
    this.pingAvgRtt = options.pingAvgRtt ?? "14ms320us";
    this.enforceReverseDependencies =
      options.enforceReverseDependencies ?? true;

    const wanAddress = options.wanAddress ?? "10.0.2.15/24";

    this.tables = {
      "/interface": [
        {
          ".id": "*1",
          name: "lo",
          type: "loopback",
          running: "true",
          disabled: "false",
        },
        {
          ".id": "*2",
          name: "ether1",
          type: "ether",
          running: "true",
          disabled: "false",
          "mac-address": "08:00:27:AA:BB:01",
        },
        {
          ".id": "*3",
          name: "ether2",
          type: "ether",
          running: "true",
          disabled: "false",
          "mac-address": "08:00:27:AA:BB:02",
        },
        {
          ".id": "*4",
          name: "ether3",
          type: "ether",
          running: "true",
          disabled: "false",
          "mac-address": "08:00:27:AA:BB:03",
        },
      ],
      "/interface/bridge": [],
      "/interface/bridge/port": [],
      "/interface/wifi": this.hasWifi
        ? [
            {
              ".id": "*10",
              name: "wifi1",
              "configuration.ssid": "MikroTik-Default",
              "security.passphrase": "super-secret-wifi-pass",
              disabled: "false",
              running: "true",
            },
          ]
        : [],
      "/interface/wireless": [],
      "/ip/address": [
        {
          ".id": "*5",
          address: wanAddress,
          network: wanAddress.split("/")[0],
          interface: this.wanInterface,
          disabled: "false",
        },
        {
          ".id": "*6",
          address: "192.168.56.101/24",
          network: "192.168.56.0",
          interface: "ether2",
          disabled: "false",
        },
      ],
      "/ip/pool": [],
      "/ip/dhcp-server/network": [],
      "/ip/dhcp-server": [],
      "/ip/firewall/filter": [],
      "/ip/firewall/nat": [],
      "/queue/simple": [],
      "/ip/service": [
        { ".id": "*1", name: "telnet", port: "23", disabled: "false" },
        { ".id": "*2", name: "ftp", port: "21", disabled: "false" },
        { ".id": "*3", name: "www-ssl", port: "443", disabled: "false" },
        { ".id": "*4", name: "winbox", port: "8291", disabled: "false" },
      ],
      ...options.initialTables,
    };

    this.dnsState = {
      servers: "",
      "dynamic-servers": "10.0.2.3",
      "allow-remote-requests": "false",
      ...options.initialDns,
    };
  }

  private ensureOnline() {
    if (!this.online) {
      throw new Error("Router simulasi sedang offline.");
    }
  }

  private getTable(menu: AllowedReadMenu): Record<string, unknown>[] {
    let list = this.tables[menu];
    if (!list) {
      list = [];
      this.tables[menu] = list;
    }
    return list;
  }

  async pingStatus(): Promise<PingStatusResult> {
    if (!this.online) {
      return { online: false };
    }
    return {
      online: true,
      version: this.version,
      boardName: this.boardName,
    };
  }

  async getTopology(): Promise<SanitizedTopology> {
    this.ensureOnline();
    return {
      resource: {
        version: this.version,
        boardName: this.boardName,
        uptime: "1h12m",
        cpuLoad: "4",
      },
      interfaces: sanitizeRecords(this.getTable("/interface")),
      bridges: sanitizeRecords(this.getTable("/interface/bridge")),
      bridgePorts: sanitizeRecords(this.getTable("/interface/bridge/port")),
      hasWifi: this.hasWifi,
      protectedInterfaces: [...this.protectedInterfaces],
    };
  }

  async getIpAndDhcp(): Promise<SanitizedIpDhcp> {
    this.ensureOnline();
    const { addresses, wanType } = sanitizeIpAddresses(
      this.getTable("/ip/address"),
      this.wanInterface
    );

    return {
      wanInterface: this.wanInterface,
      wanType,
      addresses,
      pools: sanitizeRecords(this.getTable("/ip/pool")),
      dhcpNetworks: sanitizeRecords(this.getTable("/ip/dhcp-server/network")),
      dhcpServers: sanitizeRecords(this.getTable("/ip/dhcp-server")),
      dns: sanitizeRecord(this.dnsState),
    };
  }

  async getSecurityAndQos(): Promise<SanitizedSecurityQos> {
    this.ensureOnline();
    return {
      firewallFilter: sanitizeRecords(this.getTable("/ip/firewall/filter")),
      firewallNat: sanitizeRecords(this.getTable("/ip/firewall/nat")),
      simpleQueues: sanitizeRecords(this.getTable("/queue/simple")),
      servicesAudit: sanitizeRecords(this.getTable("/ip/service")),
    };
  }

  async runPingCheck(target: string, count: number): Promise<PingCheckResult> {
    this.ensureOnline();
    const safe = validatePingParams(target, count);
    const simulatedRows = this.pingReachable
      ? [
          {
            seq: "0",
            host: safe.target,
            sent: String(safe.count),
            received: String(safe.count),
            "packet-loss": "0",
            "avg-rtt": this.pingAvgRtt,
          },
        ]
      : [
          {
            seq: "0",
            host: safe.target,
            sent: String(safe.count),
            received: "0",
            "packet-loss": "100",
            status: "timeout",
          },
        ];
    return parseRouterOsPingResult(safe.target, simulatedRows);
  }

  async add(
    menu: AllowedWriteMenu,
    body: Record<string, unknown>
  ): Promise<{ ".id": string }> {
    this.ensureOnline();
    const safeMenu = assertAllowedWriteMenu(menu);
    const id = `*${(this.nextId++).toString(16).toUpperCase()}`;
    const list = this.getTable(safeMenu);

    const row: Record<string, unknown> = {
      ".id": id,
      ...body,
    };

    if (safeMenu === "/interface/bridge" && row.running === undefined) {
      row.running = "true";
    }
    if (safeMenu === "/ip/dhcp-server" && row.invalid === undefined) {
      row.invalid = "false";
    }

    const placeBefore = body["place-before"];
    if (typeof placeBefore === "string") {
      delete row["place-before"];
      const idx = list.findIndex((item) => item[".id"] === placeBefore);
      if (idx >= 0) {
        list.splice(idx, 0, row);
        return { ".id": id };
      }
    }

    list.push(row);
    return { ".id": id };
  }

  async set(
    menu: AllowedWriteMenu,
    body: Record<string, unknown>,
    id?: string
  ): Promise<void> {
    this.ensureOnline();
    const safeMenu = assertAllowedWriteMenu(menu);

    if (safeMenu === "/ip/dns") {
      this.dnsState = {
        ...this.dnsState,
        ...body,
      };
      return;
    }

    if (!id) {
      throw new Error(`PATCH ${safeMenu} memerlukan .id objek.`);
    }
    const safeId = assertValidRouterId(id);
    const list = this.getTable(safeMenu);
    const target = list.find((item) => item[".id"] === safeId);
    if (!target) {
      throw new Error(`Objek ${safeMenu}/${safeId} tidak ditemukan.`);
    }
    Object.assign(target, body);
  }

  async remove(menu: AllowedWriteMenu, id: string): Promise<void> {
    this.ensureOnline();
    const safeMenu = assertAllowedWriteMenu(menu);
    const safeId = assertValidRouterId(id);
    const list = this.getTable(safeMenu);
    const idx = list.findIndex((item) => item[".id"] === safeId);
    if (idx < 0) {
      throw new Error(`Objek ${safeMenu}/${safeId} tidak ditemukan.`);
    }

    if (this.enforceReverseDependencies) {
      const item = list[idx];
      if (safeMenu === "/ip/pool") {
        const poolName = String(item.name ?? "");
        const usedByDhcp = this.getTable("/ip/dhcp-server").some(
          (d) => d["address-pool"] === poolName
        );
        if (usedByDhcp) {
          throw new Error(
            `Tidak dapat menghapus pool "${poolName}" karena masih dipakai DHCP Server.`
          );
        }
      }
      if (safeMenu === "/interface/bridge") {
        const bridgeName = String(item.name ?? "");
        const hasPorts = this.getTable("/interface/bridge/port").some(
          (p) => p.bridge === bridgeName
        );
        const hasAddresses = this.getTable("/ip/address").some(
          (a) => a.interface === bridgeName
        );
        const hasDhcp = this.getTable("/ip/dhcp-server").some(
          (d) => d.interface === bridgeName
        );
        if (hasPorts || hasAddresses || hasDhcp) {
          throw new Error(
            `Tidak dapat menghapus bridge "${bridgeName}" sebelum port/IP/DHCP terkait dihapus terlebih dahulu.`
          );
        }
      }
    }

    list.splice(idx, 1);
  }

  async getRaw(
    menu: AllowedReadMenu,
    query?: Record<string, string>
  ): Promise<RouterRecord[]> {
    this.ensureOnline();
    const safeMenu = assertAllowedReadMenu(menu);

    if (safeMenu === "/system/resource") {
      return [
        sanitizeRecord({
          version: this.version,
          "board-name": this.boardName,
          uptime: "1h12m",
          "cpu-load": "4",
        }),
      ];
    }

    if (safeMenu === "/ip/dns") {
      return [sanitizeRecord(this.dnsState)];
    }

    const list = this.getTable(safeMenu);
    const filtered = query
      ? list.filter((item) =>
          Object.entries(query).every(([k, v]) => String(item[k] ?? "") === v)
        )
      : list;

    if (safeMenu === "/ip/address") {
      return sanitizeIpAddresses(filtered, this.wanInterface).addresses;
    }

    return sanitizeRecords(filtered);
  }
}
