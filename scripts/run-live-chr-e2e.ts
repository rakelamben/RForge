import { config } from "dotenv";
config({ path: ".env.local" });

import { getRouterProfile } from "@/lib/router/registry";
import { createRouterClient } from "@/lib/router/factory";
import { createLlmGateway } from "@/lib/llm/factory";
import { ScriptedLlmGateway } from "@/lib/llm/scripted-gateway";
import { InMemorySessionStore } from "@/lib/agent/session-store";
import { InMemoryRouterLockStore } from "@/lib/agent/router-lock";
import { runInspectAndDecide } from "@/lib/agent/orchestrator";
import {
  executeApprovedApply,
  precheckAndAcquireApply,
  runManualRollback,
  runResetSandbox,
} from "@/lib/agent/executor";
import { buildBastMarkdown, buildBastReportData } from "@/lib/agent/bast-report";
import type { PlanOutput } from "@/lib/agent/schemas";
import type { RouterClient, RouterProfile } from "@/lib/router/types";

interface DnsSnapshot {
  servers: string;
  allowRemoteRequests: string;
}

function buildLiveChrPlan(): PlanOutput {
  return {
    type: "plan",
    summary:
      "Setup jaringan kos 12 kamar di ether3: bridge br-penghuni, IP 192.168.10.1/24, DHCP aktif, DNS 1.1.1.1 & 8.8.8.8, NAT masquerade ether1, limit 10M/5M, isolasi tamu, dan blokir akses manajemen tamu.",
    assumptions: ["Gateway .1, DHCP .10-.250, interface ether3 kosong."],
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
        humanSummary: "Aktifkan DHCP server pada br-penghuni",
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
        humanSummary: "Atur DNS forwarder ke 1.1.1.1 dan 8.8.8.8",
        params: {
          servers: ["1.1.1.1", "8.8.8.8"],
          allowRemoteRequests: true,
        },
      },
      {
        stepId: "s5",
        intent: "add_nat_masquerade",
        humanSummary: "Aktifkan NAT masquerade keluar melalui ether1",
        params: { outInterface: "ether1" },
      },
      {
        stepId: "s6",
        intent: "add_simple_queue",
        humanSummary: "Batasi bandwidth penghuni 10M/5M",
        params: {
          name: "q-penghuni",
          targetCidr: "192.168.10.0/24",
          maxLimitUpload: "5M",
          maxLimitDownload: "10M",
        },
      },
      {
        stepId: "s7",
        intent: "isolate_subnet",
        humanSummary: "Isolasi subnet tamu 192.168.20.0/24 dari 192.168.10.0/24",
        params: {
          sourceSubnet: "192.168.20.0/24",
          blockedTargetSubnets: ["192.168.10.0/24"],
        },
      },
      {
        stepId: "s8",
        intent: "block_mgmt_from_subnet",
        humanSummary: "Blokir akses manajemen dari subnet tamu",
        params: {
          sourceSubnet: "192.168.20.0/24",
          ports: [8291, 443, 80, 22, 8728, 8729],
        },
      },
      {
        stepId: "s9",
        intent: "configure_wifi",
        humanSummary: "Atur WiFi Kos-Utama & Kos-Tamu (auto-skip pada CHR)",
        params: {
          masterSsid: "Kos-Utama",
          guestSsid: "Kos-Tamu",
          passphrase: "password1234",
          bridge: "br-penghuni",
        },
      },
    ],
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function readDnsSnapshot(routerClient: RouterClient): Promise<DnsSnapshot> {
  const [dns] = await routerClient.getRaw("/ip/dns");
  return {
    servers: dns?.servers ?? "",
    allowRemoteRequests: dns?.["allow-remote-requests"] ?? "false",
  };
}

async function assertDnsRestored(
  routerClient: RouterClient,
  expected: DnsSnapshot,
  context: string
): Promise<void> {
  const actual = await readDnsSnapshot(routerClient);
  assert(
    actual.servers === expected.servers,
    `DNS servers not restored (${context}): got "${actual.servers}", expected "${expected.servers}"`
  );
  assert(
    actual.allowRemoteRequests === expected.allowRemoteRequests,
    `DNS allow-remote-requests not restored (${context}): got "${actual.allowRemoteRequests}", expected "${expected.allowRemoteRequests}"`
  );
}

async function runApplyFlow(params: {
  profile: RouterProfile;
  routerClient: RouterClient;
  store: InMemorySessionStore;
  lockStore: InMemoryRouterLockStore;
  brief: string;
  idempotencyPrefix: string;
  simulateFailureLastStep: boolean;
  verifySecondConfirmGuard?: boolean;
}) {
  const llm = new ScriptedLlmGateway({
    inspectCalls: [
      { name: "get_topology", args: {} },
      { name: "get_ip_and_dhcp", args: {} },
      { name: "get_security_and_qos", args: {} },
      { name: "run_ping_check", args: { target: "8.8.8.8", count: 2 } },
    ],
    decideQueue: [buildLiveChrPlan()],
  });

  const session = await runInspectAndDecide({
    userId: "eval-user",
    profile: params.profile,
    brief: params.brief,
    routerClient: params.routerClient,
    llmGateway: llm,
    store: params.store,
    emit: () => {},
  });
  assert(
    session.status === "AWAIT_APPROVAL",
    `Expected AWAIT_APPROVAL, got ${session.status}`
  );

  const proposal = await params.store.getActiveProposalForSession(session.id);
  assert(proposal?.validation?.valid, "Validation failed on CHR Lokal plan.");
  assert(
    proposal.validation.skippedStepCount === 1,
    `Expected 1 skipped step (WiFi on CHR), got ${proposal.validation.skippedStepCount}`
  );

  if (params.verifySecondConfirmGuard) {
    const rejected = await precheckAndAcquireApply({
      session,
      profile: params.profile,
      userId: "eval-user",
      secondConfirm: false,
      expectedVersion: proposal.version,
      idempotencyKey: `${params.idempotencyPrefix}-guard-${Date.now()}`,
      routerClient: params.routerClient,
      store: params.store,
      lockStore: params.lockStore,
    });
    assert(
      !rejected.ok &&
        rejected.statusCode === 400 &&
        rejected.code === "SECOND_CONFIRM_REQUIRED",
      `Expected 400 SECOND_CONFIRM_REQUIRED when secondConfirm=false, got ${JSON.stringify(rejected)}`
    );
  }

  const pre = await precheckAndAcquireApply({
    session,
    profile: params.profile,
    userId: "eval-user",
    secondConfirm: true,
    expectedVersion: proposal.version,
    idempotencyKey: `${params.idempotencyPrefix}-${Date.now()}`,
    routerClient: params.routerClient,
    store: params.store,
    lockStore: params.lockStore,
  });
  assert(pre.ok, `Precheck failed (${params.idempotencyPrefix}): ${!pre.ok ? pre.error : ""}`);

  const finished = await executeApprovedApply({
    session,
    proposal: pre.proposal,
    leaseRunId: pre.leaseRunId,
    profile: params.profile,
    secondConfirm: true,
    simulateFailureLastStep: params.simulateFailureLastStep,
    routerClient: params.routerClient,
    store: params.store,
    lockStore: params.lockStore,
    emit: () => {},
  });

  return { proposal: pre.proposal, finished };
}

async function main() {
  const profile = getRouterProfile("chr-local");
  assert(profile, "Profile chr-local tidak ditemukan di env (.env.local).");

  const routerClient = createRouterClient(profile);
  const store = new InMemorySessionStore();
  const lockStore = new InMemoryRouterLockStore();

  console.log(`\n=== Live CHR E2E Verification (${profile.label} @ ${profile.host}) ===`);

  // 1. Check live CHR health
  const probe = await routerClient.pingStatus(5000);
  console.log("1. Health check:", JSON.stringify(probe));
  assert(probe.online, `CHR Lokal offline: ${JSON.stringify(probe)}`);

  // 2. Snapshot initial DNS & pre-clean any leftover agent:* objects
  const preReset = await runResetSandbox({
    profile,
    userId: "eval-user",
    routerClient,
    lockStore,
  });
  assert(preReset.ok, "Pre-reset sandbox gagal.");
  console.log(
    `2. Pre-clean Reset Sandbox: ${preReset.result.removedCount} removed, ${preReset.result.errors.length} errors`
  );

  const initialDns = await readDnsSnapshot(routerClient);
  console.log(
    `   DNS snapshot before: servers="${initialDns.servers}", allow-remote-requests="${initialDns.allowRemoteRequests}"`
  );

  try {
    // 3. Flow A: INSPECT -> PLAN -> 2nd Confirm Guard -> APPLY -> VERIFY 4/4 -> BAST -> MANUAL ROLLBACK
    const flowA = await runApplyFlow({
      profile,
      routerClient,
      store,
      lockStore,
      brief: "Setup kos 12 kamar di ether3 pada CHR Lokal",
      idempotencyPrefix: "live-chr-a",
      simulateFailureLastStep: false,
      verifySecondConfirmGuard: true,
    });

    console.log(
      `3. Inspect, Plan & 2nd-Confirm Guard OK: ${flowA.proposal.validation?.activeStepCount} active, ${flowA.proposal.validation?.skippedStepCount} skipped (WiFi auto-skip), highRisk=${flowA.proposal.validation?.highRiskStepCount}`
    );
    console.log(
      `4. Apply & Verify Flow A: status=${flowA.finished.status}, checks=${flowA.finished.verification?.passedCount}/${flowA.finished.verification?.totalCount} (${flowA.finished.verification?.overall})`
    );
    for (const c of flowA.finished.verification?.checks ?? []) {
      console.log(`   - [${c.status.toUpperCase()}] ${c.title}: ${c.detail} (${c.durationMs}ms)`);
    }
    assert(
      flowA.finished.status === "DONE",
      `Expected DONE (4/4 PASS), got ${flowA.finished.status}`
    );
    assert(
      flowA.finished.verification?.passedCount === 4 &&
        flowA.finished.verification?.totalCount === 4,
      `Expected 4/4 verification checks PASS, got ${flowA.finished.verification?.passedCount}/${flowA.finished.verification?.totalCount}`
    );

    // 5. Verify BAST report & Markdown output
    const bast = buildBastReportData({
      proposalId: flowA.proposal.id,
      sequenceNumber: 1,
      routerLabel: profile.label,
      routerOsVersion: probe.version,
      status: flowA.finished.status,
      plan: flowA.proposal.plan,
      validation: flowA.proposal.validation,
      verification: flowA.finished.verification,
    });
    const md = buildBastMarkdown(bast, "Teknisi Live CHR");
    assert(md.includes("192.168.10.1/24"), "BAST Markdown missing IP segment.");
    assert(
      !md.includes("Rank 100") && !md.includes("UAT PASS") && !md.includes("action=drop"),
      "BAST Markdown leaked internal jargon."
    );
    console.log(`5. BAST Report & Markdown OK: ${bast.documentNumber} (${md.length} chars, 0 jargon)`);

    // 6. Manual Rollback on live CHR
    const rollbackA = await runManualRollback({
      session: flowA.finished,
      profile,
      userId: "eval-user",
      routerClient,
      store,
      lockStore,
    });
    assert(rollbackA.ok, `Manual rollback failed: ${!rollbackA.ok ? rollbackA.error : ""}`);
    console.log(
      `6. Manual Rollback OK: status=${rollbackA.session.status}, completed=${rollbackA.rollback.completed}, steps=${rollbackA.rollback.steps.length}`
    );
    assert(rollbackA.rollback.completed, "Manual rollback did not complete 100%.");
    await assertDnsRestored(routerClient, initialDns, "after Manual Rollback");
    console.log("   DNS snapshot (servers + allow-remote-requests) restored 100% after Manual Rollback.");

    // 7. Flow B: Mode Uji Demo Auto-Rollback on live CHR
    const flowB = await runApplyFlow({
      profile,
      routerClient,
      store,
      lockStore,
      brief: "Mode Uji Demo Auto-Rollback pada CHR Lokal",
      idempotencyPrefix: "live-chr-b",
      simulateFailureLastStep: true,
    });
    console.log(`7. Mode Uji Demo Auto-Rollback: status=${flowB.finished.status}`);
    assert(
      flowB.finished.status === "ROLLED_BACK",
      `Expected ROLLED_BACK, got ${flowB.finished.status}`
    );
    await assertDnsRestored(routerClient, initialDns, "after Mode Uji Demo Auto-Rollback");
    console.log("   DNS snapshot (servers + allow-remote-requests) restored 100% after Auto-Rollback.");

    // 8. Final Reset Sandbox check (must find 0 leftover agent:* objects)
    const finalReset = await runResetSandbox({
      profile,
      userId: "eval-user",
      routerClient,
      lockStore,
    });
    assert(finalReset.ok, "Final Reset Sandbox failed.");
    console.log(
      `8. Final Reset Sandbox Sweep: removedCount=${finalReset.result.removedCount} (expected 0 leftover), errors=${finalReset.result.errors.length}`
    );
    assert(
      finalReset.result.removedCount === 0 && finalReset.result.errors.length === 0,
      `Expected 0 leftover agent:* objects after auto-rollback, found ${finalReset.result.removedCount}`
    );

    // 9. Live Gemini API -> Live CHR Inspect & Plan smoke integration (read-only)
    if (process.env.GEMINI_API_KEY) {
      const liveLlm = createLlmGateway();
      const liveSession = await runInspectAndDecide({
        userId: "eval-user",
        profile,
        brief:
          "Setup kos di ether3 dengan subnet penghuni 192.168.10.0/24 dan tamu 192.168.20.0/24 (limit tamu 5M/5M, isolasi tamu dari penghuni).",
        routerClient,
        llmGateway: liveLlm,
        store,
        emit: () => {},
      });
      const liveProp = await store.getActiveProposalForSession(liveSession.id);
      const lastErr = [...store.auditLogEntries]
        .reverse()
        .find((a) => a.status === "error");
      const valErrs = (liveProp?.validation?.errors ?? []).join(" | ");
      assert(
        liveSession.status === "AWAIT_APPROVAL" && Boolean(liveProp?.validation?.valid),
        `Live Gemini -> CHR Inspect+Plan failed: status=${liveSession.status}${lastErr ? ` (${lastErr.toolName}: ${lastErr.summary})` : ""}${valErrs ? ` :: ${valErrs}` : ""}`
      );
      console.log(
        `9. Live Gemini -> Live CHR Inspect+Plan OK: status=${liveSession.status}, steps=${liveProp?.plan?.steps.length ?? 0}, highRisk=${liveProp?.validation?.highRiskStepCount ?? 0}`
      );

      // 10. 100% AI loop: APPLY the Gemini-authored plan on live CHR -> VERIFY -> BAST -> ROLLBACK
      assert(liveProp, "Gemini proposal missing.");
      const preLive = await precheckAndAcquireApply({
        session: liveSession,
        profile,
        userId: "eval-user",
        secondConfirm: true,
        expectedVersion: liveProp.version,
        idempotencyKey: `live-gemini-${Date.now()}`,
        routerClient,
        store,
        lockStore,
      });
      assert(
        preLive.ok,
        `Precheck Gemini plan failed: ${!preLive.ok ? `${preLive.code} ${preLive.error}` : ""}`
      );
      const appliedLive = await executeApprovedApply({
        session: liveSession,
        proposal: preLive.proposal,
        leaseRunId: preLive.leaseRunId,
        profile,
        secondConfirm: true,
        simulateFailureLastStep: false,
        routerClient,
        store,
        lockStore,
        emit: () => {},
      });
      console.log(
        `10. Apply Gemini plan on live CHR: status=${appliedLive.status}, checks=${appliedLive.verification?.passedCount}/${appliedLive.verification?.totalCount} (${appliedLive.verification?.overall})`
      );
      for (const c of appliedLive.verification?.checks ?? []) {
        console.log(`   - [${c.status.toUpperCase()}] ${c.title}: ${c.detail} (${c.durationMs}ms)`);
      }
      assert(
        appliedLive.status === "DONE" || appliedLive.status === "DONE_WITH_WARNING",
        `Gemini plan apply ended with ${appliedLive.status}`
      );

      const bastLive = buildBastReportData({
        proposalId: preLive.proposal.id,
        sequenceNumber: 1,
        routerLabel: profile.label,
        routerOsVersion: probe.version,
        status: appliedLive.status,
        plan: preLive.proposal.plan,
        validation: preLive.proposal.validation,
        verification: appliedLive.verification,
      });
      const mdLive = buildBastMarkdown(bastLive, "Teknisi Live Gemini");
      assert(
        !mdLive.includes("Rank 100") && !mdLive.includes("action=drop"),
        "Gemini BAST leaked internal jargon."
      );
      console.log(`11. BAST for Gemini plan OK: ${bastLive.documentNumber} (${mdLive.length} chars)`);

      const rollbackLive = await runManualRollback({
        session: appliedLive,
        profile,
        userId: "eval-user",
        routerClient,
        store,
        lockStore,
      });
      assert(rollbackLive.ok, `Rollback Gemini plan failed: ${!rollbackLive.ok ? rollbackLive.error : ""}`);
      assert(rollbackLive.rollback.completed, "Gemini plan rollback incomplete.");
      await assertDnsRestored(routerClient, initialDns, "after Gemini plan Manual Rollback");
      const sweep = await runResetSandbox({ profile, userId: "eval-user", routerClient, lockStore });
      assert(sweep.ok && sweep.result.removedCount === 0, "CHR not clean after Gemini plan rollback.");
      console.log(
        `12. Rollback Gemini plan OK: ${rollbackLive.rollback.steps.length} steps, DNS restored, CHR 0 leftover.`
      );
    }

    console.log("\nALL LIVE CHR LOKAL E2E CHECKS PASSED 100%!\n");
  } finally {
    // Safety net: ensure live CHR never retains leaked agent:* objects or altered DNS on failure
    await runResetSandbox({
      profile,
      userId: "eval-user",
      routerClient,
      lockStore,
    }).catch(() => {});
    const currentDns = await readDnsSnapshot(routerClient).catch(() => null);
    if (
      currentDns &&
      (currentDns.servers !== initialDns.servers ||
        currentDns.allowRemoteRequests !== initialDns.allowRemoteRequests)
    ) {
      await routerClient
        .set("/ip/dns", {
          servers: initialDns.servers,
          "allow-remote-requests": initialDns.allowRemoteRequests,
        })
        .catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error("\nLIVE CHR LOKAL E2E FAILED:", err);
  process.exit(1);
});
