import { describe, expect, it } from "vitest";
import { InMemoryRouterClient } from "@/lib/router/in-memory-client";
import { ScriptedLlmGateway } from "@/lib/llm/scripted-gateway";
import { InMemorySessionStore } from "@/lib/agent/session-store";
import { InMemoryRouterLockStore } from "@/lib/agent/router-lock";
import { runInspectAndDecide } from "@/lib/agent/orchestrator";
import {
  executeApprovedApply,
  precheckAndAcquireApply,
  runManualRollback,
  runResetSandbox,
  runRetestProposal,
} from "@/lib/agent/executor";
import type { RouterProfile } from "@/lib/router/types";
import type {
  PlanOutput,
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

function makeFullKosPlan(): PlanOutput {
  return {
    type: "plan",
    summary: "Setup lengkap kos 12 kamar di ether3.",
    assumptions: ["Gateway .1, DHCP .10-.250"],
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
        humanSummary: "Aktifkan DHCP server penghuni",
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
        intent: "add_nat_masquerade",
        humanSummary: "Aktifkan NAT masquerade pada ether1",
        params: { outInterface: "ether1" },
      },
      {
        stepId: "s6",
        intent: "add_simple_queue",
        humanSummary: "Limit bandwidth 5M/5M",
        params: {
          name: "q-kos",
          targetCidr: "192.168.10.0/24",
          maxLimitUpload: "5M",
          maxLimitDownload: "5M",
        },
      },
      {
        stepId: "s7",
        intent: "isolate_subnet",
        humanSummary: "Isolasi subnet tamu dari LAN penghuni",
        params: {
          sourceSubnet: "192.168.20.0/24",
          blockedTargetSubnets: ["192.168.10.0/24"],
        },
      },
      {
        stepId: "s8",
        intent: "block_mgmt_from_subnet",
        humanSummary: "Blokir akses manajemen dari tamu",
        params: {
          sourceSubnet: "192.168.20.0/24",
          ports: [8291, 443, 22],
        },
      },
      {
        stepId: "s9",
        intent: "configure_wifi",
        humanSummary: "Konfigurasi WiFi tamu (auto-skip di CHR)",
        params: {
          masterSsid: "Kos-Utama",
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

async function createAwaitingApprovalSession(
  router: InMemoryRouterClient,
  store: InMemorySessionStore,
  plan = makeFullKosPlan()
) {
  const llm = new ScriptedLlmGateway({ decideQueue: [plan] });
  const { emit } = createEventCollector();
  const session = await runInspectAndDecide({
    userId: "u1",
    profile: CHR_PROFILE,
    brief: "Setup kos 12 kamar di ether3",
    routerClient: router,
    llmGateway: llm,
    store,
    emit,
  });
  expect(session.status).toBe("AWAIT_APPROVAL");
  return session;
}

describe("Ticket 05: Safe APPLY, Atomic Lock, Pre-Apply Drift, Ordered Rollback & Reset Sandbox", () => {
  it("applies full plan with v7.25.3 quirks (DNS snapshot, firewall place-before, CHR WiFi skip), verifies 4/4, and releases lock", async () => {
    const router = new InMemoryRouterClient({
      enforceReverseDependencies: true,
      initialDns: { servers: "9.9.9.9", "allow-remote-requests": "false" },
      initialTables: {
        "/ip/firewall/filter": [
          {
            ".id": "*99",
            chain: "forward",
            action: "drop",
            disabled: "false",
            comment: "existing-drop-all",
          },
        ],
      },
    });
    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const session = await createAwaitingApprovalSession(router, store);

    const pre = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      expectedVersion: 1,
      idempotencyKey: "idem-1",
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    const { events, emit } = createEventCollector();
    const finished = await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: CHR_PROFILE,
      secondConfirm: true,
      simulateFailureLastStep: false,
      routerClient: router,
      store,
      lockStore,
      emit,
    });

    expect(finished.status).toBe("DONE");
    expect(finished.verification?.overall).toBe("pass");
    expect(finished.verification?.passedCount).toBe(4);
    expect(finished.verification?.totalCount).toBe(4);
    expect(finished.verification?.skippedCount).toBe(1);
    expect(events.some((e) => e.event === "session_finished")).toBe(true);

    // Firewall rule inserted BEFORE catch-all drop rule *99
    const fwRows = await router.getRaw("/ip/firewall/filter");
    const dropAllIndex = fwRows.findIndex((r) => r[".id"] === "*99");
    const isolateIndex = fwRows.findIndex(
      (r) => r.comment === `agent:${session.id}` && r.chain === "forward"
    );
    expect(isolateIndex).toBeGreaterThanOrEqual(0);
    expect(isolateIndex).toBeLessThan(dropAllIndex);

    // DNS updated via set
    const [dns] = await router.getRaw("/ip/dns");
    expect(dns.servers).toBe("1.1.1.1,8.8.8.8");
    expect(dns["allow-remote-requests"]).toBe("true");

    // Lock released cleanly
    expect(lockStore.locks.size).toBe(0);
  });

  it("Mode Uji Demo (simulateFailureLastStep) runs strict Ordered Auto-Rollback (Rank 100->10) and restores /ip/dns snapshot 100%", async () => {
    const router = new InMemoryRouterClient({
      enforceReverseDependencies: true,
      initialDns: { servers: "9.9.9.9", "allow-remote-requests": "false" },
    });
    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const session = await createAwaitingApprovalSession(router, store);

    const pre = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    const { events, emit } = createEventCollector();
    const finished = await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: CHR_PROFILE,
      secondConfirm: true,
      simulateFailureLastStep: true,
      routerClient: router,
      store,
      lockStore,
      emit,
    });

    expect(finished.status).toBe("ROLLED_BACK");
    expect(events.some((e) => e.event === "rollback_started")).toBe(true);
    expect(events.filter((e) => e.event === "rollback_step").length).toBeGreaterThanOrEqual(8);

    // Router is 100% clean (every bridge/pool/dhcp/firewall/queue removed in strict Rank 100->10 order)
    expect(await router.getRaw("/interface/bridge")).toHaveLength(0);
    expect(await router.getRaw("/ip/pool")).toHaveLength(0);
    expect(await router.getRaw("/ip/dhcp-server")).toHaveLength(0);
    expect(await router.getRaw("/ip/firewall/filter")).toHaveLength(0);
    expect(await router.getRaw("/queue/simple")).toHaveLength(0);

    // DNS snapshot restored intact
    const [dns] = await router.getRaw("/ip/dns");
    expect(dns.servers).toBe("9.9.9.9");
    expect(dns["allow-remote-requests"]).toBe("false");
    expect(lockStore.locks.size).toBe(0);
  });

  it("handles External Warning (ping timeout) -> DONE_WITH_WARNING without rolling back, then supports Re-Test & Manual Rollback", async () => {
    const router = new InMemoryRouterClient({
      enforceReverseDependencies: true,
      pingReachable: false,
      initialDns: { servers: "9.9.9.9", "allow-remote-requests": "false" },
    });
    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const session = await createAwaitingApprovalSession(router, store);

    const pre = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    const { emit } = createEventCollector();
    const applied = await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: CHR_PROFILE,
      secondConfirm: true,
      simulateFailureLastStep: false,
      routerClient: router,
      store,
      lockStore,
      emit,
    });

    expect(applied.status).toBe("DONE_WITH_WARNING");
    expect(applied.verification?.overall).toBe("warning");
    expect(applied.verification?.passedCount).toBe(3);
    // Config NOT deleted on external ping timeout!
    expect(await router.getRaw("/interface/bridge")).toHaveLength(1);

    // Re-Test works cleanly
    const retested = await runRetestProposal({
      session: applied,
      profile: CHR_PROFILE,
      routerClient: router,
      store,
    });
    expect(retested.ok).toBe(true);
    if (retested.ok) {
      expect(retested.verification.overall).toBe("warning");
    }

    // Manual Rollback removes everything & restores DNS snapshot
    const rolled = await runManualRollback({
      session: applied,
      profile: CHR_PROFILE,
      userId: "u1",
      routerClient: router,
      store,
      lockStore,
    });
    expect(rolled.ok).toBe(true);
    if (rolled.ok) {
      expect(rolled.session.status).toBe("ROLLED_BACK");
      expect(rolled.rollback.completed).toBe(true);
    }
    expect(await router.getRaw("/interface/bridge")).toHaveLength(0);
    const [dns] = await router.getRaw("/ip/dns");
    expect(dns.servers).toBe("9.9.9.9");
  });

  it("enforces backend 2nd confirm (400), atomic router_locks conflict (409), and pre-apply STALE drift detection (409)", async () => {
    const router = new InMemoryRouterClient();
    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const session = await createAwaitingApprovalSession(router, store);

    // 1. Missing secondConfirm on HIGH RISK -> HTTP 400
    const noConfirm = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: false,
      routerClient: router,
      store,
      lockStore,
    });
    expect(noConfirm.ok).toBe(false);
    if (!noConfirm.ok) {
      expect(noConfirm.statusCode).toBe(400);
      expect(noConfirm.code).toBe("SECOND_CONFIRM_REQUIRED");
    }

    // 2. Another session holds router_locks -> HTTP 409 ROUTER_LOCKED
    await lockStore.acquire(CHR_PROFILE.id, "other-session-id", "u2");
    const locked = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(locked.ok).toBe(false);
    if (!locked.ok) {
      expect(locked.statusCode).toBe(409);
      expect(locked.code).toBe("ROUTER_LOCKED");
    }
    await lockStore.release(CHR_PROFILE.id, "other-session-id");

    // 3. Out-of-band WinBox change causes router drift -> HTTP 409 ROUTER_STATE_DRIFT & STALE status
    await router.add("/interface/bridge", { name: "br-winbox-manual" });
    const drifted = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(drifted.ok).toBe(false);
    if (!drifted.ok) {
      expect(drifted.statusCode).toBe(409);
      expect(drifted.code).toBe("ROUTER_STATE_DRIFT");
    }
    const updatedSession = await store.getSessionByIdForUser(session.id, "u1");
    expect(updatedSession?.status).toBe("STALE");
    expect(lockStore.locks.size).toBe(0);
  });

  it("Reset Sandbox removes ONLY agent:* objects in reverse-dependency order and never touches non-agent management objects", async () => {
    const router = new InMemoryRouterClient({
      enforceReverseDependencies: true,
      initialTables: {
        "/ip/firewall/filter": [
          {
            ".id": "*50",
            chain: "input",
            action: "accept",
            comment: "manual-keep-me",
          },
        ],
      },
    });
    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const session = await createAwaitingApprovalSession(router, store);

    const pre = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: CHR_PROFILE,
      secondConfirm: true,
      simulateFailureLastStep: false,
      routerClient: router,
      store,
      lockStore,
      emit: createEventCollector().emit,
    });

    const reset = await runResetSandbox({
      profile: CHR_PROFILE,
      userId: "u1",
      routerClient: router,
      lockStore,
    });
    expect(reset.ok).toBe(true);
    if (reset.ok) {
      expect(reset.result.removedCount).toBeGreaterThanOrEqual(8);
      expect(reset.result.errors).toHaveLength(0);
    }

    // All agent:* objects deleted cleanly
    expect(await router.getRaw("/interface/bridge")).toHaveLength(0);
    expect(await router.getRaw("/ip/dhcp-server")).toHaveLength(0);
    // Non-agent management IPs & manual firewall rule preserved 100%
    const addrs = await router.getRaw("/ip/address");
    expect(addrs.some((a) => a.interface === "ether2")).toBe(true);
    const fws = await router.getRaw("/ip/firewall/filter");
    expect(fws).toHaveLength(1);
    expect(fws[0]?.comment).toBe("manual-keep-me");

    // Non-sandbox physical router rejects Reset Sandbox
    const physRes = await runResetSandbox({
      profile: { ...CHR_PROFILE, id: "hap-fisik", isSandbox: false },
      userId: "u1",
      routerClient: router,
      lockStore,
    });
    expect(physRes.ok).toBe(false);
    if (!physRes.ok) {
      expect(physRes.statusCode).toBe(400);
    }
  });

  it("triggers Ordered Auto-Rollback -> ROLLED_BACK when VERIFY detects a local Hard Failure (DHCP invalid)", async () => {
    const router = new InMemoryRouterClient({
      enforceReverseDependencies: true,
      initialDns: { servers: "9.9.9.9", "allow-remote-requests": "false" },
    });

    // Inject a hard verification failure: mark DHCP server invalid on read-back
    const originalGetRaw = router.getRaw.bind(router);
    let dhcpReadsAfterApply = 0;
    router.getRaw = async (menu, query) => {
      const rows = await originalGetRaw(menu, query);
      if (menu === "/ip/dhcp-server" && rows.length > 0) {
        dhcpReadsAfterApply += 1;
        if (dhcpReadsAfterApply >= 2) {
          return rows.map((r) => ({ ...r, invalid: "true" }));
        }
      }
      return rows;
    };

    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const session = await createAwaitingApprovalSession(router, store);

    const pre = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    const { events, emit } = createEventCollector();
    const finished = await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: CHR_PROFILE,
      secondConfirm: true,
      simulateFailureLastStep: false,
      routerClient: router,
      store,
      lockStore,
      emit,
    });

    expect(finished.status).toBe("ROLLED_BACK");
    expect(events.some((e) => e.event === "rollback_started")).toBe(true);
    expect(await router.getRaw("/interface/bridge")).toHaveLength(0);
    expect(await router.getRaw("/ip/dhcp-server")).toHaveLength(0);
    const [dns] = await router.getRaw("/ip/dns");
    expect(dns.servers).toBe("9.9.9.9");
    expect(lockStore.locks.size).toBe(0);
  });

  it("applies configure_wifi on hAP (hasWifi: true) with master+guest SSID, bridge ports, read-back verification, and full snapshot rollback", async () => {
    const hapProfile: RouterProfile = {
      ...CHR_PROFILE,
      id: "hap-fisik",
      label: "MikroTik hAP Fisik",
      hasWifi: true,
      isSandbox: false,
    };

    const router = new InMemoryRouterClient({
      enforceReverseDependencies: true,
      hasWifi: true,
      initialTables: {
        "/interface/wifi": [
          {
            ".id": "*10",
            name: "wifi1",
            "configuration.ssid": "Old-Home-WiFi",
            disabled: "true",
          },
        ],
      },
    });

    const wifiPlan: PlanOutput = {
      type: "plan",
      summary: "Setup bridge dan WiFi kos pada hAP.",
      assumptions: [],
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
          intent: "configure_wifi",
          humanSummary: "Atur SSID Kos-Utama dan Kos-Tamu",
          params: {
            masterSsid: "Kos-Utama",
            guestSsid: "Kos-Tamu",
            passphrase: "password1234",
            bridge: "br-penghuni",
          },
        },
      ],
    };

    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const llm = new ScriptedLlmGateway({ decideQueue: [wifiPlan] });
    const session = await runInspectAndDecide({
      userId: "u1",
      profile: hapProfile,
      brief: "Setup WiFi kos",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: createEventCollector().emit,
    });
    expect(session.status).toBe("AWAIT_APPROVAL");

    const pre = await precheckAndAcquireApply({
      session,
      profile: hapProfile,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    const applied = await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: hapProfile,
      secondConfirm: true,
      simulateFailureLastStep: false,
      routerClient: router,
      store,
      lockStore,
      emit: createEventCollector().emit,
    });

    expect(applied.status).toBe("DONE");
    const wifiRows = await router.getRaw("/interface/wifi");
    expect(
      wifiRows.find((w) => w.name === "wifi1")?.["configuration.ssid"]
    ).toBe("Kos-Utama");
    expect(wifiRows.find((w) => w.name === "wifi1")?.disabled).toBe("false");
    const guestAp = wifiRows.find(
      (w) => w["configuration.ssid"] === "Kos-Tamu"
    );
    expect(guestAp?.["master-interface"]).toBe("wifi1");
    expect(guestAp?.name).toBe("wifi-tamu");

    const bridgePorts = await router.getRaw("/interface/bridge/port");
    expect(bridgePorts.some((p) => p.interface === "wifi1")).toBe(true);
    expect(bridgePorts.some((p) => p.interface === "wifi-tamu")).toBe(true);

    // Manual rollback removes bridge ports + virtual AP and restores master SSID + disabled="true"
    const rolled = await runManualRollback({
      session: applied,
      profile: hapProfile,
      userId: "u1",
      routerClient: router,
      store,
      lockStore,
    });
    expect(rolled.ok).toBe(true);
    if (rolled.ok) {
      expect(rolled.rollback.completed).toBe(true);
    }
    const wifiAfter = await router.getRaw("/interface/wifi");
    expect(wifiAfter).toHaveLength(1);
    expect(wifiAfter[0]?.["configuration.ssid"]).toBe("Old-Home-WiFi");
    expect(wifiAfter[0]?.disabled).toBe("true");
  });

  it("applies configure_wifi on legacy hAP (wifiDriver: wireless / /interface/wireless) and restores master radio snapshot on rollback", async () => {
    const legacyHapProfile: RouterProfile = {
      ...CHR_PROFILE,
      id: "hap-fisik",
      label: "MikroTik hAP Legacy Wireless",
      hasWifi: true,
      wifiDriver: "wireless",
      isSandbox: false,
    };

    const router = new InMemoryRouterClient({
      enforceReverseDependencies: true,
      hasWifi: true,
      initialTables: {
        "/interface/wifi": [],
        "/interface/wireless": [
          {
            ".id": "*20",
            name: "wlan1",
            ssid: "Legacy-Office",
            disabled: "true",
          },
        ],
      },
    });

    const wifiPlan: PlanOutput = {
      type: "plan",
      summary: "Setup bridge dan WiFi legacy pada hAP.",
      assumptions: [],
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
          intent: "configure_wifi",
          humanSummary: "Atur SSID Kos-Utama dan Kos-Tamu pada wireless legacy",
          params: {
            masterSsid: "Kos-Utama",
            guestSsid: "Kos-Tamu",
            passphrase: "password1234",
            bridge: "br-penghuni",
          },
        },
      ],
    };

    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const llm = new ScriptedLlmGateway({ decideQueue: [wifiPlan] });
    const session = await runInspectAndDecide({
      userId: "u1",
      profile: legacyHapProfile,
      brief: "Setup WiFi kos legacy",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: createEventCollector().emit,
    });
    expect(session.status).toBe("AWAIT_APPROVAL");

    const pre = await precheckAndAcquireApply({
      session,
      profile: legacyHapProfile,
      userId: "u1",
      secondConfirm: true,
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    const applied = await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: legacyHapProfile,
      secondConfirm: true,
      simulateFailureLastStep: false,
      routerClient: router,
      store,
      lockStore,
      emit: createEventCollector().emit,
    });

    expect(applied.status).toBe("DONE");
    const wirelessRows = await router.getRaw("/interface/wireless");
    expect(wirelessRows.find((w) => w.name === "wlan1")?.ssid).toBe(
      "Kos-Utama"
    );
    expect(wirelessRows.find((w) => w.name === "wlan1")?.disabled).toBe(
      "false"
    );
    const guestAp = wirelessRows.find((w) => w.ssid === "Kos-Tamu");
    expect(guestAp?.["master-interface"]).toBe("wlan1");
    expect(guestAp?.name).toBe("wifi-tamu");

    const bridgePorts = await router.getRaw("/interface/bridge/port");
    expect(bridgePorts.some((p) => p.interface === "wlan1")).toBe(true);
    expect(bridgePorts.some((p) => p.interface === "wifi-tamu")).toBe(true);

    // Manual rollback removes bridge ports + virtual AP and restores master wlan1 snapshot
    const rolled = await runManualRollback({
      session: applied,
      profile: legacyHapProfile,
      userId: "u1",
      routerClient: router,
      store,
      lockStore,
    });
    expect(rolled.ok).toBe(true);
    if (rolled.ok) {
      expect(rolled.rollback.completed).toBe(true);
    }
    const wirelessAfter = await router.getRaw("/interface/wireless");
    expect(wirelessAfter).toHaveLength(1);
    expect(wirelessAfter[0]?.ssid).toBe("Legacy-Office");
    expect(wirelessAfter[0]?.disabled).toBe("true");
  });

  it("rejects stale expectedVersion and duplicate idempotencyKey BEFORE taking router_locks, and blocks retest during active MUTATION lease", async () => {
    const router = new InMemoryRouterClient({ enforceReverseDependencies: true });
    const store = new InMemorySessionStore();
    const lockStore = new InMemoryRouterLockStore();
    const session = await createAwaitingApprovalSession(router, store);

    // 1. Stale expectedVersion returns 409 PROPOSAL_CONFLICT without acquiring router_locks
    const staleVersion = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      expectedVersion: 99,
      routerClient: router,
      store,
      lockStore,
    });
    expect(staleVersion.ok).toBe(false);
    if (!staleVersion.ok) {
      expect(staleVersion.statusCode).toBe(409);
      expect(staleVersion.code).toBe("PROPOSAL_CONFLICT");
    }
    expect(lockStore.locks.size).toBe(0);

    // 2. Apply once with idempotencyKey "idem-once"
    const pre = await precheckAndAcquireApply({
      session,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      expectedVersion: 1,
      idempotencyKey: "idem-once",
      routerClient: router,
      store,
      lockStore,
    });
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;

    const applied = await executeApprovedApply({
      session,
      proposal: pre.proposal,
      leaseRunId: pre.leaseRunId,
      profile: CHR_PROFILE,
      secondConfirm: true,
      simulateFailureLastStep: false,
      routerClient: router,
      store,
      lockStore,
      emit: createEventCollector().emit,
    });

    // 3. Replaying same idempotencyKey returns 409 PROPOSAL_CONFLICT without taking router_locks
    const replay = await precheckAndAcquireApply({
      session: applied,
      profile: CHR_PROFILE,
      userId: "u1",
      secondConfirm: true,
      idempotencyKey: "idem-once",
      routerClient: router,
      store,
      lockStore,
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) {
      expect(replay.statusCode).toBe(409);
      expect(replay.code).toBe("PROPOSAL_CONFLICT");
    }
    expect(lockStore.locks.size).toBe(0);

    // 4. Active MUTATION run lease blocks runRetestProposal with 409
    const acquiredLease = await store.acquireRunLease(
      applied.id,
      "MUTATION",
      180_000
    );
    expect(acquiredLease.acquired).toBe(true);
    if (!acquiredLease.acquired || !acquiredLease.runId) return;

    const blockedRetest = await runRetestProposal({
      session: applied,
      profile: CHR_PROFILE,
      routerClient: router,
      store,
    });
    expect(blockedRetest.ok).toBe(false);
    if (!blockedRetest.ok) {
      expect(blockedRetest.statusCode).toBe(409);
    }

    await store.releaseRunLease(applied.id, acquiredLease.runId);
  });
});
