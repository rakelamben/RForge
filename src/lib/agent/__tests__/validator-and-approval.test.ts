import { describe, expect, it } from "vitest";
import { InMemoryRouterClient } from "@/lib/router/in-memory-client";
import { ScriptedLlmGateway } from "@/lib/llm/scripted-gateway";
import { InMemorySessionStore } from "@/lib/agent/session-store";
import { validatePlanDeterministically } from "@/lib/agent/validator";
import {
  MAX_CANONICAL_REVISIONS,
  resolveTurnRoute,
  runInspectAndDecide,
  runRejectProposal,
  runSessionTurn,
} from "@/lib/agent/orchestrator";
import type { RouterProfile } from "@/lib/router/types";
import type {
  PlanOutput,
  RouterFacts,
  SseEventName,
  SseEventPayloadMap,
} from "@/lib/agent/schemas";

const CHR_PROFILE: RouterProfile = {
  id: "chr-local",
  label: "CHR Lokal VirtualBox",
  host: "192.168.56.101",
  port: 443,
  username: "agent-svc",
  password: "secret",
  tlsInsecure: true,
  wanInterface: "ether1",
  protectedInterfaces: ["ether1", "ether2", "lo"],
  hasWifi: false,
  isSandbox: true,
};

const BASE_FACTS: RouterFacts = {
  topology: {
    resource: { version: "7.25.3", boardName: "CHR" },
    interfaces: [
      { name: "ether1", type: "ether", running: "true", disabled: "false" },
      { name: "ether2", type: "ether", running: "true", disabled: "false" },
      { name: "ether3", type: "ether", running: "false", disabled: "false" },
      { name: "ether4", type: "ether", running: "false", disabled: "false" },
    ],
    bridges: [{ name: "br-existing", running: "true", disabled: "false" }],
    bridgePorts: [
      { bridge: "br-existing", interface: "ether4", disabled: "false" },
    ],
    hasWifi: false,
    protectedInterfaces: ["ether1", "ether2", "lo"],
  },
  ipAndDhcp: {
    wanInterface: "ether1",
    wanType: "PRIVATE_NAT",
    addresses: [
      {
        address: "10.0.2.15/24",
        network: "10.0.2.0",
        interface: "ether1",
      },
      {
        address: "192.168.56.101/24",
        network: "192.168.56.0",
        interface: "ether2",
      },
    ],
    pools: [],
    dhcpNetworks: [],
    dhcpServers: [],
    dns: { servers: "8.8.8.8", "allow-remote-requests": "false" },
  },
  securityAndQos: {
    firewallFilter: [],
    firewallNat: [
      {
        chain: "srcnat",
        action: "masquerade",
        "out-interface": "ether1",
        disabled: "false",
      },
    ],
    simpleQueues: [],
    servicesAudit: [],
  },
};

function makeValidKosPlan(): PlanOutput {
  return {
    type: "plan",
    summary: "Konfigurasi segmen penghuni & tamu pada ether3 dengan isolasi.",
    assumptions: ["Gateway memakai .1 dan DHCP pool .10-.250"],
    unsupportedNotes: [],
    steps: [
      {
        stepId: "s1",
        intent: "create_bridge",
        humanSummary: "Buat bridge br-penghuni pada ether3",
        params: { name: "br-penghuni", ports: ["ether3"] },
      },
      {
        stepId: "s2",
        intent: "add_ip_address",
        humanSummary: "Atur IP 192.168.10.1/24 pada br-penghuni",
        params: { interface: "br-penghuni", addressCidr: "192.168.10.1/24" },
      },
      {
        stepId: "s3",
        intent: "setup_dhcp_server",
        humanSummary: "Aktifkan DHCP server penghuni (.10-.250)",
        params: {
          interface: "br-penghuni",
          networkCidr: "192.168.10.0/24",
          gatewayIp: "192.168.10.1",
          poolRange: "192.168.10.10-192.168.10.250",
          dnsServers: ["1.1.1.1", "8.8.8.8"],
        },
      },
      {
        stepId: "s4",
        intent: "set_dns_servers",
        humanSummary: "Ubah DNS forwarder ke 1.1.1.1, 8.8.8.8",
        params: {
          servers: ["1.1.1.1", "8.8.8.8"],
          allowRemoteRequests: true,
        },
      },
      {
        stepId: "s5",
        intent: "isolate_subnet",
        humanSummary: "Isolasi subnet tamu dari LAN penghuni",
        params: {
          sourceSubnet: "192.168.20.0/24",
          blockedTargetSubnets: ["192.168.10.0/24"],
        },
      },
      {
        stepId: "s6",
        intent: "configure_wifi",
        humanSummary: "Konfigurasi WiFi penghuni & tamu",
        params: {
          masterSsid: "Kos-Penghuni",
          passphrase: "password1234",
          bridge: "br-penghuni",
        },
      },
    ],
  };
}

function createEventCollector() {
  const events: Array<{ event: SseEventName; data: unknown }> = [];
  const emit = <E extends SseEventName>(
    event: E,
    data: SseEventPayloadMap[E]
  ) => {
    events.push({ event, data });
  };
  return { events, emit };
}

describe("Ticket 04: 9-Rule Deterministic Validator & Diff Preview", () => {
  it("validates a safe plan, auto-skips WiFi on CHR, calculates HIGH RISK deterministically, and formats native RouterOS v7 paths", () => {
    const res = validatePlanDeterministically({
      rawPlan: makeValidKosPlan(),
      profile: CHR_PROFILE,
      facts: BASE_FACTS,
    });

    expect(res.valid).toBe(true);
    expect(res.errors).toHaveLength(0);
    expect(res.highestRisk).toBe("high");
    expect(res.requiresSecondConfirm).toBe(true);
    expect(res.highRiskStepCount).toBe(1);
    expect(res.activeStepCount).toBe(5);
    expect(res.skippedStepCount).toBe(1);

    // WiFi step auto-skipped on CHR
    const wifiStep = res.stepPreviews.find((s) => s.stepId === "s6");
    expect(wifiStep?.willSkip).toBe(true);
    expect(wifiStep?.actionKind).toBe("skip");
    expect(wifiStep?.routerOsMenu).toBe("/interface/wifi");

    // DNS uses POST /rest/ip/dns/set (v7.25.3 verified) + Before -> After diff
    const dnsStep = res.stepPreviews.find((s) => s.stepId === "s4");
    expect(dnsStep?.actionKind).toBe("modify");
    expect(dnsStep?.restCalls[0]?.method).toBe("POST");
    expect(dnsStep?.restCalls[0]?.endpoint).toBe("/rest/ip/dns/set");
    expect(dnsStep?.beforeAfter?.[0]).toEqual({
      field: "servers",
      before: "8.8.8.8",
      after: "1.1.1.1,8.8.8.8",
    });

    // Subtexts expose native RouterOS menu paths, NOT backend intent names
    for (const preview of res.stepPreviews) {
      expect(preview.routerOsSubtext.startsWith("/")).toBe(true);
      expect(preview.routerOsSubtext).not.toMatch(/create_bridge|isolate_subnet/);
    }

    // Existing RouterOS kebab-case NAT masquerade rule causes duplicate NAT step to auto-skip
    const dupNatPlan: PlanOutput = {
      type: "plan",
      summary: "Tes deteksi NAT masquerade ganda.",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "n1",
          intent: "add_nat_masquerade",
          humanSummary: "Aktifkan NAT masquerade ether1",
          params: { outInterface: "ether1" },
        },
      ],
    };
    const dupNatRes = validatePlanDeterministically({
      rawPlan: dupNatPlan,
      profile: CHR_PROFILE,
      facts: BASE_FACTS,
    });
    expect(dupNatRes.valid).toBe(true);
    expect(dupNatRes.skippedStepCount).toBe(1);
    expect(dupNatRes.requiresSecondConfirm).toBe(false);
    expect(dupNatRes.stepPreviews[0]?.willSkip).toBe(true);
  });

  it("blocks Anti-NAT Conflict (WAN overlap), protectedInterfaces/lo, occupied ports, bad DHCP pool, bad bandwidth, and mgmt lockout", () => {
    const badPlan: PlanOutput = {
      type: "plan",
      summary: "Rencana bermasalah untuk pengujian semua aturan Validator.",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "b1",
          intent: "create_bridge",
          humanSummary: "Masukkan ether1, lo, dan ether4 terpakai",
          params: { name: "br-bad", ports: ["ether1", "lo", "ether4", "ether9"] },
        },
        {
          stepId: "b2",
          intent: "add_ip_address",
          humanSummary: "IP bentrok WAN 10.0.2.0/24",
          params: { interface: "br-bad", addressCidr: "10.0.2.50/24" },
        },
        {
          stepId: "b3",
          intent: "add_ip_address",
          humanSummary: "IP bentrok manajemen 192.168.56.0/24",
          params: { interface: "br-bad", addressCidr: "192.168.56.20/24" },
        },
        {
          stepId: "b4",
          intent: "setup_dhcp_server",
          humanSummary: "Gateway masuk ke dalam DHCP pool",
          params: {
            interface: "br-bad",
            networkCidr: "192.168.30.0/24",
            gatewayIp: "192.168.30.10",
            poolRange: "192.168.30.5-192.168.30.50",
          },
        },
        {
          stepId: "b5",
          intent: "add_simple_queue",
          humanSummary: "Format bandwidth salah",
          params: {
            name: "q-tamu",
            targetCidr: "192.168.30.0/24",
            maxLimitUpload: "5Mbps",
            maxLimitDownload: "10M",
          },
        },
        {
          stepId: "b6",
          intent: "block_mgmt_from_subnet",
          humanSummary: "Blokir manajemen dari subnet manajemen sendiri",
          params: { sourceSubnet: "192.168.56.0/24" },
        },
      ],
    };

    const res = validatePlanDeterministically({
      rawPlan: badPlan,
      profile: CHR_PROFILE,
      facts: BASE_FACTS,
    });

    expect(res.valid).toBe(false);
    const joined = res.errors.join("\n");
    expect(joined).toMatch(/terlindungi "ether1"/i);
    expect(joined).toMatch(/terlindungi "lo"/i);
    expect(joined).toMatch(/sudah tergabung di bridge eksisting "br-existing"/i);
    expect(joined).toMatch(/Port "ether9" tidak ditemukan/i);
    expect(joined).toMatch(/Konflik Anti-NAT/i);
    expect(joined).toMatch(/bentrok dengan subnet eksisting/i);
    expect(joined).toMatch(/Gateway "192\.168\.30\.10" tidak boleh masuk/i);
    expect(joined).toMatch(/batas upload "5Mbps" tidak valid/i);
    expect(joined).toMatch(/tumpang tindih dengan jaringan manajemen/i);
  });

  it("enforces strict Zod (rejects rogue fields), missing topology, two-pass DHCP checks, and hAP WiFi bridge guards", () => {
    // 1. Rogue/wild field rejected by strict Zod (Rule 1)
    const roguePlan = {
      ...makeValidKosPlan(),
      steps: [
        {
          stepId: "s1",
          intent: "set_dns_servers",
          humanSummary: "Atur DNS",
          risk: "normal", // rogue field injected by LLM
          params: { servers: ["1.1.1.1"], allowRemoteRequests: true },
        },
      ],
    };
    const rogueRes = validatePlanDeterministically({
      rawPlan: roguePlan,
      profile: CHR_PROFILE,
      facts: BASE_FACTS,
    });
    expect(rogueRes.valid).toBe(false);

    // 2. Missing facts.topology fails port/interface check instead of silently skipping
    const missingTopoRes = validatePlanDeterministically({
      rawPlan: makeValidKosPlan(),
      profile: CHR_PROFILE,
      facts: { ipAndDhcp: BASE_FACTS.ipAndDhcp },
    });
    expect(missingTopoRes.valid).toBe(false);
    expect(missingTopoRes.errors.join("\n")).toMatch(/topologi/i);

    // 3. Order-independent: add_ip_address before create_bridge passes; mismatched DHCP gateway fails
    const reorderedPlan: PlanOutput = {
      type: "plan",
      summary: "Urutan IP sebelum bridge + DHCP gateway mismatch.",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "s1",
          intent: "add_ip_address",
          humanSummary: "Atur IP br-tamu",
          params: { interface: "br-tamu", addressCidr: "192.168.20.1/24" },
        },
        {
          stepId: "s2",
          intent: "create_bridge",
          humanSummary: "Buat bridge br-tamu",
          params: { name: "br-tamu", ports: ["ether3"] },
        },
        {
          stepId: "s3",
          intent: "setup_dhcp_server",
          humanSummary: "DHCP dengan gateway tidak cocok IP interface",
          params: {
            interface: "br-tamu",
            networkCidr: "192.168.20.0/24",
            gatewayIp: "192.168.20.2",
            poolRange: "192.168.20.10-192.168.20.100",
          },
        },
      ],
    };
    const reorderedRes = validatePlanDeterministically({
      rawPlan: reorderedPlan,
      profile: CHR_PROFILE,
      facts: BASE_FACTS,
    });
    expect(reorderedRes.valid).toBe(false);
    expect(reorderedRes.errors.join("\n")).toMatch(/Gateway DHCP "192\.168\.20\.2" harus cocok/i);
    // Should NOT falsely complain that br-tamu does not exist
    expect(reorderedRes.errors.join("\n")).not.toMatch(/tidak ditemukan di router/i);

    // 4. WiFi-capable hAP: rejects protected bridge ether1, and generates beforeAfter when valid
    const hapProfile: RouterProfile = { ...CHR_PROFILE, id: "hap-fisik", hasWifi: true };
    const badWifiPlan: PlanOutput = {
      type: "plan",
      summary: "WiFi ke ether1.",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "w1",
          intent: "configure_wifi",
          humanSummary: "Konfigurasi WiFi di ether1",
          params: {
            masterSsid: "Kafe-Kasir",
            passphrase: "password1234",
            bridge: "ether1",
          },
        },
      ],
    };
    const badWifiRes = validatePlanDeterministically({
      rawPlan: badWifiPlan,
      profile: hapProfile,
      facts: BASE_FACTS,
    });
    expect(badWifiRes.valid).toBe(false);
    expect(badWifiRes.errors.join("\n")).toMatch(/terlindungi/i);

    const goodWifiPlan: PlanOutput = {
      ...badWifiPlan,
      steps: [
        {
          stepId: "w1",
          intent: "configure_wifi",
          humanSummary: "Konfigurasi WiFi di br-existing",
          params: {
            masterSsid: "Kafe-Kasir",
            passphrase: "password1234",
            bridge: "br-existing",
            guestSsid: "Kafe-Tamu",
          },
        },
      ],
    };
    const goodWifiRes = validatePlanDeterministically({
      rawPlan: goodWifiPlan,
      profile: hapProfile,
      facts: BASE_FACTS,
    });
    expect(goodWifiRes.valid).toBe(true);
    expect(goodWifiRes.stepPreviews[0]?.beforeAfter?.length).toBeGreaterThan(0);
    expect(goodWifiRes.stepPreviews[0]?.restCalls).toHaveLength(2);
  });
});

describe("Ticket 04: Self-Correction Loop, Canonical Revision & Reject", () => {
  it("self-corrects an Anti-NAT Conflict automatically on attempt 1 and enters AWAIT_APPROVAL", async () => {
    const router = new InMemoryRouterClient();
    const store = new InMemorySessionStore();
    const { events, emit } = createEventCollector();

    const conflictingPlan: PlanOutput = {
      type: "plan",
      summary: "Plan awal dengan konflik WAN.",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "s1",
          intent: "create_bridge",
          humanSummary: "Buat bridge br-kantor pada ether3",
          params: { name: "br-kantor", ports: ["ether3"] },
        },
        {
          stepId: "s2",
          intent: "add_ip_address",
          humanSummary: "Pasang IP 10.0.2.1/24 (konflik WAN)",
          params: { interface: "br-kantor", addressCidr: "10.0.2.1/24" },
        },
      ],
    };

    const fixedPlan: PlanOutput = {
      type: "plan",
      summary: "Plan perbaikan dengan subnet aman 192.168.10.0/24.",
      assumptions: ["Gateway .1"],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "s1",
          intent: "create_bridge",
          humanSummary: "Buat bridge br-kantor pada ether3",
          params: { name: "br-kantor", ports: ["ether3"] },
        },
        {
          stepId: "s2",
          intent: "add_ip_address",
          humanSummary: "Pasang IP aman 192.168.10.1/24",
          params: { interface: "br-kantor", addressCidr: "192.168.10.1/24" },
        },
      ],
    };

    const llm = new ScriptedLlmGateway({
      decideQueue: [conflictingPlan, fixedPlan],
    });

    const session = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "Pasang jaringan kantor di ether3 subnet 10.0.2.0/24",
      routerClient: router,
      llmGateway: llm,
      store,
      emit,
    });

    expect(session.status).toBe("AWAIT_APPROVAL");
    expect(events.some((e) => e.event === "self_correction")).toBe(true);
    expect(events.some((e) => e.event === "plan_ready")).toBe(true);
    expect(llm.recordedDecideInputs).toHaveLength(2);
    expect(llm.recordedDecideInputs[1].validationErrors?.[0]).toMatch(
      /Anti-NAT/i
    );

    const activeProposal = await store.getActiveProposalForSession(session.id);
    expect(activeProposal?.status).toBe("AWAIT_APPROVAL");
    expect(activeProposal?.version).toBe(1);
    expect(activeProposal?.factsFingerprint).toBeTruthy();
    expect(activeProposal?.expiresAt).toBeInstanceOf(Date);
  });

  it("fails safely to FAILED if validation errors persist past 2x self-correction (never enters AWAIT_APPROVAL)", async () => {
    const router = new InMemoryRouterClient();
    const store = new InMemorySessionStore();
    const { events, emit } = createEventCollector();

    const alwaysBad: PlanOutput = {
      type: "plan",
      summary: "Selalu memakai ether1.",
      assumptions: [],
      unsupportedNotes: [],
      steps: [
        {
          stepId: "s1",
          intent: "create_bridge",
          humanSummary: "Bridge ilegal pada ether1",
          params: { name: "br-ilegal", ports: ["ether1"] },
        },
      ],
    };

    const llm = new ScriptedLlmGateway({
      decideQueue: [alwaysBad, alwaysBad, alwaysBad],
    });

    const session = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "Buat bridge pada ether1",
      routerClient: router,
      llmGateway: llm,
      store,
      emit,
    });

    expect(session.status).toBe("FAILED");
    expect(
      events.filter((e) => e.event === "self_correction")
    ).toHaveLength(2);
    expect(events.some((e) => e.event === "plan_ready")).toBe(false);
    expect(events.some((e) => e.event === "error")).toBe(true);
    // Persists FAILED proposal row even for direct brief failures
    const proposals = await store.listProposalsForSession(session.id);
    expect(proposals).toHaveLength(1);
    expect(proposals[0]?.status).toBe("FAILED");
  });

  it("performs Canonical State Revision (bumps version & revisionCount), blocks 11th revision, and supports Reject", async () => {
    const router = new InMemoryRouterClient();
    const store = new InMemorySessionStore();

    const initialPlan = makeValidKosPlan();
    const revisedPlan: PlanOutput = {
      ...initialPlan,
      summary: "Revisi: limit tamu diubah menjadi 10M/10M.",
      steps: [
        ...initialPlan.steps.slice(0, 5),
        {
          stepId: "s7",
          intent: "add_simple_queue",
          humanSummary: "Batasi bandwidth tamu 10M/10M",
          params: {
            name: "q-tamu-10m",
            targetCidr: "192.168.20.0/24",
            maxLimitUpload: "10M",
            maxLimitDownload: "10M",
          },
        },
      ],
    };

    const llm = new ScriptedLlmGateway({
      decideQueue: [initialPlan],
      classifyQueue: [{ intent: "plan_revision" }],
      reviseQueue: [revisedPlan],
    });

    const t1 = createEventCollector();
    const s1 = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "Setup kos 12 kamar di ether3",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: t1.emit,
    });
    expect(s1.status).toBe("AWAIT_APPROVAL");

    const t2 = createEventCollector();
    const s2 = await runSessionTurn({
      session: s1,
      profile: CHR_PROFILE,
      message: "Ubah limit tamu menjadi 10M/10M",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: t2.emit,
    });

    expect(s2.status).toBe("AWAIT_APPROVAL");
    expect(s2.revisionCount).toBe(1);
    expect(llm.recordedReviseInputs).toHaveLength(1);
    expect(llm.recordedReviseInputs[0].currentPlan.summary).toBe(
      initialPlan.summary
    );
    expect(llm.recordedReviseInputs[0].instruction).toBe(
      "Ubah limit tamu menjadi 10M/10M"
    );

    const activeProposal = await store.getActiveProposalForSession(s2.id);
    expect(activeProposal?.version).toBe(2);
    expect(activeProposal?.revisionCount).toBe(1);

    // Simulate reaching revision cap (10/10):
    // 1) ask_about_plan MUST still succeed via Turn Router without hitting 429!
    await store.updateProposal(activeProposal!.id, {
      revisionCount: MAX_CANONICAL_REVISIONS,
    });
    const askLlm = new ScriptedLlmGateway({
      classifyQueue: [
        {
          intent: "ask_about_plan",
          directReply: "Isolasi memblokir subnet tamu agar tidak mengakses LAN penghuni.",
        },
      ],
    });
    const askRoute = await resolveTurnRoute({
      message: "Kenapa langkah isolasi masuk HIGH RISK?",
      routerLabel: CHR_PROFILE.label,
      activeProposal: await store.getActiveProposalForSession(s2.id),
      sessionFacts: s2.routerFacts,
      llmGateway: askLlm,
    });
    expect(askRoute.intent).toBe("ask_about_plan");

    const tAsk = createEventCollector();
    const sAfterAsk = await runSessionTurn({
      session: s2,
      profile: CHR_PROFILE,
      message: "Kenapa langkah isolasi masuk HIGH RISK?",
      preResolvedRoute: askRoute,
      routerClient: router,
      llmGateway: askLlm,
      store,
      emit: tAsk.emit,
    });
    expect(sAfterAsk.status).toBe("AWAIT_APPROVAL");
    expect(tAsk.events.some((e) => e.event === "answer_ready")).toBe(true);

    // 2) Actual 11th plan_revision MUST be rejected with REVISION_LIMIT_REACHED
    const t3 = createEventCollector();
    await runSessionTurn({
      session: s2,
      profile: CHR_PROFILE,
      message: "Ubah lagi ke 15M",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: t3.emit,
    });
    const limitErr = t3.events.find((e) => e.event === "error")?.data as
      | { code: string }
      | undefined;
    expect(limitErr?.code).toBe("REVISION_LIMIT_REACHED");

    // Reject proposal transitions AWAIT_APPROVAL -> REJECTED
    const rejected = await runRejectProposal({ session: s2, store });
    expect(rejected.ok).toBe(true);
    if (rejected.ok) {
      expect(rejected.session.status).toBe("REJECTED");
      expect(rejected.proposal.status).toBe("REJECTED");
    }

    // Rejecting a second time fails cleanly with 409
    const rejectedAgain = await runRejectProposal({ session: s2, store });
    expect(rejectedAgain.ok).toBe(false);
    if (!rejectedAgain.ok) {
      expect(rejectedAgain.statusCode).toBe(409);
    }
  });
});
