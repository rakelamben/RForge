import type { RouterProfile } from "@/lib/router/types";
import type {
  IntentStep,
  PlanOutput,
  RouterFacts,
  ValidatedStepPreview,
  ValidationResult,
} from "./schemas";
import { PlanOutputSchema } from "./schemas";
import { buildStepDiffPreview } from "./diff-preview";

const BANDWIDTH_REGEX = /^\d+[kMG]?$/;

export interface ParsedCidr {
  ipInt: number;
  prefix: number;
  networkInt: number;
  broadcastInt: number;
  normalized: string;
}

export function parseIpv4(ip: string): number | null {
  const trimmed = ip.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith("0")) return null;
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) return null;
    result = ((result << 8) | num) >>> 0;
  }
  return result;
}

export function intToIpv4(num: number): string {
  return [
    (num >>> 24) & 255,
    (num >>> 16) & 255,
    (num >>> 8) & 255,
    num & 255,
  ].join(".");
}

export function parseCidr(
  cidr: string,
  minPrefix = 0,
  maxPrefix = 32
): ParsedCidr | null {
  const trimmed = cidr.trim();
  const slashIdx = trimmed.indexOf("/");
  if (slashIdx <= 0) return null;
  const ipPart = trimmed.slice(0, slashIdx);
  const prefixPart = trimmed.slice(slashIdx + 1);
  if (!/^\d{1,2}$/.test(prefixPart)) return null;

  const ipInt = parseIpv4(ipPart);
  if (ipInt === null) return null;

  const prefix = Number(prefixPart);
  if (!Number.isInteger(prefix) || prefix < minPrefix || prefix > maxPrefix) {
    return null;
  }

  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const networkInt = (ipInt & mask) >>> 0;
  const broadcastInt = (networkInt | (~mask >>> 0)) >>> 0;

  return {
    ipInt,
    prefix,
    networkInt,
    broadcastInt,
    normalized: `${intToIpv4(networkInt)}/${prefix}`,
  };
}

export function cidrsOverlap(a: ParsedCidr, b: ParsedCidr): boolean {
  return a.networkInt <= b.broadcastInt && b.networkInt <= a.broadcastInt;
}

export function isUsableHostInCidr(ipInt: number, cidr: ParsedCidr): boolean {
  if (cidr.prefix >= 31) {
    return ipInt >= cidr.networkInt && ipInt <= cidr.broadcastInt;
  }
  return ipInt > cidr.networkInt && ipInt < cidr.broadcastInt;
}

export function parsePoolRange(
  range: string
): { startInt: number; endInt: number } | null {
  const parts = range.split("-").map((p) => p.trim());
  if (parts.length !== 2) return null;
  const startInt = parseIpv4(parts[0]);
  const endInt = parseIpv4(parts[1]);
  if (startInt === null || endInt === null || startInt > endInt) return null;
  return { startInt, endInt };
}

function isRouterOsTrue(value: string | undefined): boolean {
  return value === "true" || value === "yes";
}

function normalizeProtectedSet(profile: RouterProfile): Set<string> {
  return new Set(["lo", ...profile.protectedInterfaces]);
}

function collectSubnets(
  facts: RouterFacts,
  predicate: (interfaceName: string) => boolean
): Array<{ interfaceName: string; raw: string; parsed: ParsedCidr }> {
  const result: Array<{
    interfaceName: string;
    raw: string;
    parsed: ParsedCidr;
  }> = [];
  for (const addr of facts.ipAndDhcp?.addresses ?? []) {
    if (!predicate(addr.interface)) continue;
    if (isRouterOsTrue(addr.disabled)) continue;
    if (addr.address.includes("<WAN_PUBLIC_IP>")) continue;
    const parsed = parseCidr(addr.address, 8, 32);
    if (parsed) {
      result.push({
        interfaceName: addr.interface,
        raw: addr.address,
        parsed,
      });
    }
  }
  return result;
}

function validateBandwidthLimit(
  value: string,
  label: string,
  errors: string[]
): void {
  if (
    !BANDWIDTH_REGEX.test(value) ||
    Number(value.replace(/[kMG]$/, "")) <= 0
  ) {
    errors.push(
      `Format ${label} "${value}" tidak valid (gunakan format seperti 5M, 10M, atau 512k).`
    );
  }
}

function hasActiveNatMasquerade(
  wanInterface: string,
  facts: RouterFacts
): boolean {
  return (facts.securityAndQos?.firewallNat ?? []).some((rule) => {
    const outIface = rule["out-interface"] ?? rule.outInterface;
    return (
      rule.chain === "srcnat" &&
      rule.action === "masquerade" &&
      outIface === wanInterface &&
      !isRouterOsTrue(rule.disabled)
    );
  });
}

function interfaceAlreadyHasIp(
  interfaceName: string,
  facts: RouterFacts
): boolean {
  return (facts.ipAndDhcp?.addresses ?? []).some(
    (addr) => addr.interface === interfaceName && !isRouterOsTrue(addr.disabled)
  );
}

/**
 * Two-pass 9-Rule Deterministic Validator per docs/04-agent-safety-and-eval.md §2.
 * - Pass 1 indexes all planned bridges & IP subnets so step ordering never hides or falsely triggers errors.
 * - Pass 2 enforces all 9 rules strictly (including strict Zod, topology presence, WiFi bridge checks, DHCP overlap/exact match).
 * - Risk tiers and second-confirmation flags are ALWAYS computed deterministically here.
 */
export function validatePlanDeterministically(params: {
  rawPlan: unknown;
  profile: RouterProfile;
  facts: RouterFacts;
}): ValidationResult {
  const { rawPlan, profile, facts } = params;
  const errors: string[] = [];
  const warnings: string[] = [];

  // Rule 1: Strict Zod schema validation (rejects rogue/unknown fields)
  const schemaResult = PlanOutputSchema.safeParse(rawPlan);
  if (!schemaResult.success) {
    for (const issue of schemaResult.error.issues) {
      errors.push(`Struktur rencana tidak sesuai format baku: ${issue.message}`);
    }
    return {
      valid: false,
      errors,
      warnings,
      highestRisk: "normal",
      requiresSecondConfirm: false,
      highRiskStepCount: 0,
      activeStepCount: 0,
      skippedStepCount: 0,
      stepPreviews: [],
    };
  }

  const plan: PlanOutput = schemaResult.data;
  const protectedSet = normalizeProtectedSet(profile);
  const wanSubnets = collectSubnets(
    facts,
    (iface) => iface === profile.wanInterface
  );
  const existingNonWanSubnets = collectSubnets(
    facts,
    (iface) => iface !== profile.wanInterface
  );
  const protectedSubnets = collectSubnets(facts, (iface) =>
    protectedSet.has(iface)
  );

  const hasTopologyFacts = Boolean(facts.topology);
  const knownInterfaces = new Set(
    (facts.topology?.interfaces ?? []).map((i) => i.name)
  );
  const existingBridges = new Set(
    (facts.topology?.bridges ?? []).map((b) => b.name)
  );
  const occupiedBridgePorts = new Map<string, string>();
  for (const bp of facts.topology?.bridgePorts ?? []) {
    if (!isRouterOsTrue(bp.disabled)) {
      occupiedBridgePorts.set(bp.interface, bp.bridge);
    }
  }

  // Pass 1: Pre-index all planned bridges and planned interface subnets (order-independent)
  const allPlannedBridges = new Set<string>();
  const plannedIpByInterface = new Map<
    string,
    { raw: string; parsed: ParsedCidr }
  >();

  for (const step of plan.steps) {
    if (step.intent === "create_bridge") {
      allPlannedBridges.add(step.params.name);
    } else if (step.intent === "add_ip_address") {
      const parsed = parseCidr(step.params.addressCidr, 8, 30);
      if (parsed && !plannedIpByInterface.has(step.params.interface)) {
        plannedIpByInterface.set(step.params.interface, {
          raw: step.params.addressCidr,
          parsed,
        });
      }
    }
  }

  const interfaceExistsOrPlanned = (iface: string): boolean =>
    knownInterfaces.has(iface) ||
    existingBridges.has(iface) ||
    allPlannedBridges.has(iface);

  const seenBridges = new Set<string>();
  const plannedPortsAssigned = new Map<string, string>();
  const seenIpSubnets: Array<{
    interfaceName: string;
    raw: string;
    parsed: ParsedCidr;
  }> = [];
  const seenDhcpSubnets: Array<{
    interfaceName: string;
    parsed: ParsedCidr;
  }> = [];

  const stepPreviews: ValidatedStepPreview[] = [];

  // Pass 2: Enforce all 9 deterministic safety rules
  for (const step of plan.steps) {
    let willSkip = false;
    let skipReason: string | undefined;
    let risk: "normal" | "high" = "normal";

    switch (step.intent) {
      case "create_bridge": {
        const { name, ports } = step.params;
        if (protectedSet.has(name)) {
          errors.push(
            `Nama bridge "${name}" bentrok dengan interface terlindungi.`
          );
        }
        if (existingBridges.has(name) || seenBridges.has(name)) {
          errors.push(
            `Bridge "${name}" sudah ada di router atau diduplikasi dalam rencana.`
          );
        }

        if (ports.length > 0 && !hasTopologyFacts) {
          errors.push(
            `Data topologi interface router belum tersedia untuk memverifikasi port bridge "${name}".`
          );
        } else {
          for (const port of ports) {
            if (protectedSet.has(port)) {
              errors.push(
                `Interface terlindungi "${port}" dilarang dimasukkan ke bridge "${name}".`
              );
              continue;
            }
            if (!knownInterfaces.has(port)) {
              errors.push(
                `Port "${port}" tidak ditemukan pada router target.`
              );
              continue;
            }
            const existingBridgeOwner = occupiedBridgePorts.get(port);
            if (existingBridgeOwner) {
              errors.push(
                `Port "${port}" sudah tergabung di bridge eksisting "${existingBridgeOwner}".`
              );
              continue;
            }
            const plannedOwner = plannedPortsAssigned.get(port);
            if (plannedOwner) {
              errors.push(
                `Port "${port}" sudah dialokasikan ke bridge "${plannedOwner}" pada langkah lain.`
              );
              continue;
            }
            plannedPortsAssigned.set(port, name);
          }
        }
        seenBridges.add(name);
        break;
      }

      case "add_ip_address": {
        const { interface: iface, addressCidr } = step.params;
        if (protectedSet.has(iface)) {
          errors.push(
            `Dilarang mengubah atau menambah IP pada interface terlindungi "${iface}".`
          );
        }
        if (!hasTopologyFacts) {
          errors.push(
            `Data topologi router belum tersedia untuk memverifikasi interface "${iface}".`
          );
        } else if (!interfaceExistsOrPlanned(iface)) {
          errors.push(
            `Interface "${iface}" tidak ditemukan di router dan tidak dibuat pada langkah bridge.`
          );
        }

        const parsed = parseCidr(addressCidr, 8, 30);
        if (!parsed) {
          errors.push(
            `Format subnet "${addressCidr}" tidak valid (contoh yang benar: 192.168.10.1/24).`
          );
        } else {
          if (!isUsableHostInCidr(parsed.ipInt, parsed)) {
            errors.push(
              `Alamat IP "${addressCidr}" bukan alamat host valid (tidak boleh alamat network atau broadcast).`
            );
          }

          for (const wan of wanSubnets) {
            if (cidrsOverlap(parsed, wan.parsed)) {
              errors.push(
                `Konflik Anti-NAT: subnet ${parsed.normalized} tumpang tindih dengan subnet WAN ${wan.parsed.normalized}. Pilih subnet lain.`
              );
            }
          }

          for (const existing of existingNonWanSubnets) {
            if (cidrsOverlap(parsed, existing.parsed)) {
              errors.push(
                `Subnet ${parsed.normalized} bentrok dengan subnet eksisting ${existing.parsed.normalized} pada interface ${existing.interfaceName}.`
              );
            }
          }

          for (const prev of seenIpSubnets) {
            if (cidrsOverlap(parsed, prev.parsed)) {
              errors.push(
                `Subnet ${parsed.normalized} tumpang tindih dengan subnet rencana ${prev.parsed.normalized} pada interface ${prev.interfaceName}.`
              );
            }
          }

          seenIpSubnets.push({ interfaceName: iface, raw: addressCidr, parsed });
        }

        if (interfaceAlreadyHasIp(iface, facts)) {
          risk = "high";
        }
        break;
      }

      case "setup_dhcp_server": {
        const {
          interface: iface,
          networkCidr,
          gatewayIp,
          poolRange,
          dnsServers,
        } = step.params;

        if (protectedSet.has(iface)) {
          errors.push(
            `Dilarang memasang DHCP server pada interface terlindungi "${iface}".`
          );
        }
        if (!hasTopologyFacts) {
          errors.push(
            `Data topologi router belum tersedia untuk memverifikasi interface DHCP "${iface}".`
          );
        } else if (!interfaceExistsOrPlanned(iface)) {
          errors.push(
            `Interface DHCP "${iface}" tidak ditemukan di router dan tidak dibuat pada langkah bridge.`
          );
        }

        const parsedNet = parseCidr(networkCidr, 8, 30);
        if (!parsedNet) {
          errors.push(`Format subnet DHCP "${networkCidr}" tidak valid.`);
        } else {
          // Rule 4: Anti-NAT conflict
          for (const wan of wanSubnets) {
            if (cidrsOverlap(parsedNet, wan.parsed)) {
              errors.push(
                `Subnet DHCP ${parsedNet.normalized} bentrok dengan subnet WAN ${wan.parsed.normalized}.`
              );
            }
          }

          // Rule 5: Overlap against existing non-WAN subnets on OTHER interfaces & other DHCP subnets
          for (const existing of existingNonWanSubnets) {
            if (
              existing.interfaceName !== iface &&
              cidrsOverlap(parsedNet, existing.parsed)
            ) {
              errors.push(
                `Subnet DHCP ${parsedNet.normalized} bentrok dengan subnet eksisting ${existing.parsed.normalized} pada interface ${existing.interfaceName}.`
              );
            }
          }
          for (const prevDhcp of seenDhcpSubnets) {
            if (
              prevDhcp.interfaceName !== iface &&
              cidrsOverlap(parsedNet, prevDhcp.parsed)
            ) {
              errors.push(
                `Subnet DHCP ${parsedNet.normalized} tumpang tindih dengan DHCP pada interface ${prevDhcp.interfaceName} (${prevDhcp.parsed.normalized}).`
              );
            }
          }
          for (const [otherIface, otherIp] of plannedIpByInterface.entries()) {
            if (
              otherIface !== iface &&
              cidrsOverlap(parsedNet, otherIp.parsed)
            ) {
              errors.push(
                `Subnet DHCP ${parsedNet.normalized} tumpang tindih dengan subnet interface ${otherIface} (${otherIp.parsed.normalized}).`
              );
            }
          }

          // Rule 6: Gateway & Pool consistency inside networkCidr
          const gwInt = parseIpv4(gatewayIp);
          if (gwInt === null || !isUsableHostInCidr(gwInt, parsedNet)) {
            errors.push(
              `Gateway "${gatewayIp}" tidak berada di dalam subnet DHCP ${parsedNet.normalized}.`
            );
          }

          const parsedPool = parsePoolRange(poolRange);
          if (!parsedPool) {
            errors.push(
              `Format rentang DHCP pool "${poolRange}" tidak valid (gunakan format start-end seperti 192.168.10.10-192.168.10.250).`
            );
          } else {
            if (
              !isUsableHostInCidr(parsedPool.startInt, parsedNet) ||
              !isUsableHostInCidr(parsedPool.endInt, parsedNet)
            ) {
              errors.push(
                `Rentang DHCP pool "${poolRange}" keluar dari subnet ${parsedNet.normalized}.`
              );
            }
            if (
              gwInt !== null &&
              gwInt >= parsedPool.startInt &&
              gwInt <= parsedPool.endInt
            ) {
              errors.push(
                `Gateway "${gatewayIp}" tidak boleh masuk di dalam rentang DHCP pool "${poolRange}".`
              );
            }
          }

          // Prevent multiple DHCP servers on the exact same interface (RouterOS requires 1 DHCP server per L2 interface)
          if (seenDhcpSubnets.some((prev) => prev.interfaceName === iface)) {
            errors.push(
              `Interface "${iface}" sudah memiliki DHCP server lain dalam rencana. Untuk subnet terpisah pada router dengan 1 port kosong, buat bridge terpisah dengan ports: [] lalu pasang IP dan DHCP subnet kedua pada bridge baru tersebut.`
            );
          }

          // Exact network & gateway match with planned IP on same interface (order-independent)
          const matchingPlanned = plannedIpByInterface.get(iface);
          if (matchingPlanned) {
            if (parsedNet.normalized !== matchingPlanned.parsed.normalized) {
              errors.push(
                `Subnet DHCP ${parsedNet.normalized} harus sama persis dengan subnet IP pada ${iface} (${matchingPlanned.parsed.normalized}). Jika butuh 2 subnet terpisah, buat bridge terpisah (ports: []) untuk subnet kedua.`
              );
            }
            if (gwInt !== null && gwInt !== matchingPlanned.parsed.ipInt) {
              errors.push(
                `Gateway DHCP "${gatewayIp}" harus cocok dengan alamat IP interface ${iface} (${intToIpv4(matchingPlanned.parsed.ipInt)}).`
              );
            }
          }

          seenDhcpSubnets.push({ interfaceName: iface, parsed: parsedNet });
        }

        if (dnsServers) {
          for (const dns of dnsServers) {
            if (parseIpv4(dns) === null) {
              errors.push(`Alamat DNS DHCP "${dns}" bukan alamat IPv4 valid.`);
            }
          }
        }
        break;
      }

      case "add_nat_masquerade": {
        const { outInterface } = step.params;
        if (outInterface !== profile.wanInterface) {
          errors.push(
            `NAT masquerade wajib menggunakan interface WAN "${profile.wanInterface}", bukan "${outInterface}".`
          );
        } else if (hasActiveNatMasquerade(profile.wanInterface, facts)) {
          willSkip = true;
          skipReason = `Aturan NAT masquerade untuk ${profile.wanInterface} sudah aktif di router.`;
          warnings.push(skipReason);
        } else {
          risk = "high";
        }
        break;
      }

      case "set_dns_servers": {
        for (const server of step.params.servers) {
          if (parseIpv4(server) === null) {
            errors.push(`Alamat DNS "${server}" bukan alamat IPv4 valid.`);
          }
        }
        break;
      }

      case "add_simple_queue": {
        const { targetCidr, maxLimitUpload, maxLimitDownload } = step.params;
        validateBandwidthLimit(maxLimitUpload, "batas upload", errors);
        validateBandwidthLimit(maxLimitDownload, "batas download", errors);
        const validTarget =
          parseCidr(targetCidr, 8, 32) !== null ||
          parseIpv4(targetCidr) !== null;
        if (!validTarget) {
          errors.push(
            `Target batas bandwidth "${targetCidr}" bukan alamat IP atau CIDR valid.`
          );
        }
        break;
      }

      case "isolate_subnet": {
        const { sourceSubnet, blockedTargetSubnets } = step.params;
        const parsedSrc = parseCidr(sourceSubnet, 8, 32);
        if (!parsedSrc) {
          errors.push(`Subnet sumber isolasi "${sourceSubnet}" bukan CIDR valid.`);
        }
        for (const target of blockedTargetSubnets) {
          const parsedTarget = parseCidr(target, 8, 32);
          if (!parsedTarget) {
            errors.push(`Subnet tujuan isolasi "${target}" bukan CIDR valid.`);
          } else if (
            parsedSrc &&
            parsedSrc.normalized === parsedTarget.normalized
          ) {
            errors.push(
              `Subnet ${sourceSubnet} tidak boleh mengisolasi dirinya sendiri.`
            );
          }
        }
        risk = "high";
        break;
      }

      case "block_mgmt_from_subnet": {
        const { sourceSubnet, ports } = step.params;
        const parsedSrc = parseCidr(sourceSubnet, 8, 32);
        if (!parsedSrc) {
          errors.push(
            `Subnet sumber blokir manajemen "${sourceSubnet}" bukan CIDR valid.`
          );
        } else {
          for (const prot of protectedSubnets) {
            if (cidrsOverlap(parsedSrc, prot.parsed)) {
              errors.push(
                `Dilarang memblokir akses manajemen dari subnet ${sourceSubnet} karena tumpang tindih dengan jaringan manajemen (${prot.interfaceName}: ${prot.parsed.normalized}).`
              );
            }
          }
        }
        if (ports) {
          for (const port of ports) {
            if (port < 1 || port > 65535) {
              errors.push(
                `Nomor port manajemen ${port} berada di luar rentang 1–65535.`
              );
            }
          }
        }
        risk = "high";
        break;
      }

      case "configure_wifi": {
        if (!profile.hasWifi) {
          willSkip = true;
          skipReason =
            "CHR tidak memiliki hardware radio WiFi; segmen tetap disiapkan via bridge.";
          warnings.push(skipReason);
        } else {
          const bridgesToCheck = [
            step.params.bridge,
            ...(step.params.guestBridge ? [step.params.guestBridge] : []),
          ];
          for (const br of bridgesToCheck) {
            if (protectedSet.has(br)) {
              errors.push(
                `Bridge WiFi "${br}" tidak boleh menggunakan interface terlindungi.`
              );
            } else if (!hasTopologyFacts) {
              errors.push(
                `Data topologi router belum tersedia untuk memverifikasi bridge WiFi "${br}".`
              );
            } else if (!interfaceExistsOrPlanned(br)) {
              errors.push(
                `Bridge WiFi "${br}" tidak ditemukan di router dan tidak dibuat pada langkah bridge.`
              );
            }
          }
        }
        break;
      }
    }

    stepPreviews.push(
      buildStepDiffPreview({
        step: step as IntentStep,
        risk,
        willSkip,
        skipReason,
        facts,
      })
    );
  }

  const activeSteps = stepPreviews.filter((s) => !s.willSkip);
  const highRiskSteps = activeSteps.filter((s) => s.risk === "high");
  const skippedSteps = stepPreviews.filter((s) => s.willSkip);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    highestRisk: highRiskSteps.length > 0 ? "high" : "normal",
    requiresSecondConfirm: highRiskSteps.length > 0,
    highRiskStepCount: highRiskSteps.length,
    activeStepCount: activeSteps.length,
    skippedStepCount: skippedSteps.length,
    stepPreviews,
  };
}
