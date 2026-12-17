import { describe, expect, it } from "vitest";
import { AGENT_SESSION_STATUSES } from "@/db/schema";
import { InMemoryRouterClient } from "@/lib/router/in-memory-client";
import { ScriptedLlmGateway } from "@/lib/llm/scripted-gateway";
import { InMemorySessionStore } from "@/lib/agent/session-store";
import {
  computeFactsFingerprint,
  deriveSidebarGroup,
} from "@/lib/agent/facts-fingerprint";
import { matchDeterministicTurnRoute } from "@/lib/agent/turn-router";
import {
  runClarifyReply,
  runInspectAndDecide,
  runSessionTurn,
} from "@/lib/agent/orchestrator";
import type { RouterProfile } from "@/lib/router/types";
import type {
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

describe("Orthogonal 3-Region State Machine & Edge Cases", () => {
  it("E1: greeting 'halo' on a fresh session replies directly with 0 RouterOS tool calls and 0 LLM calls", async () => {
    const router = new InMemoryRouterClient();
    const llm = new ScriptedLlmGateway({ decideQueue: [] });
    const store = new InMemorySessionStore();
    const { events, emit } = createEventCollector();

    const session = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "halo",
      routerClient: router,
      llmGateway: llm,
      store,
      emit,
    });

    expect(session.status).toBe("DONE");
    expect(events.some((e) => e.event === "tool_call_started")).toBe(false);
    expect(events.some((e) => e.event === "answer_ready")).toBe(true);
    expect(llm.recordedDecideInputs).toHaveLength(0);
    expect(llm.recordedClassifyInputs).toHaveLength(0);

    // Persisted in append-only session_messages
    const msgs = await store.listMessages(session.id);
    expect(msgs.map((m) => m.kind)).toEqual(["user", "answer"]);
  });

  it("E1b: non-technical concept question uses Layer-2 Turn Router with 0 RouterOS calls, while 'ping' never falsely matches greeting", async () => {
    expect(
      matchDeterministicTurnRoute("ping", {
        activeProposalStatus: null,
        routerLabel: CHR_PROFILE.label,
      })
    ).toBeNull();

    const router = new InMemoryRouterClient();
    const llm = new ScriptedLlmGateway({
      classifyQueue: [
        {
          intent: "general_chat",
          directReply:
            "Subnet /24 menyediakan 254 host IP, sedangkan /25 menyediakan 126 host IP.",
        },
      ],
      decideQueue: [],
    });
    const store = new InMemorySessionStore();
    const { events, emit } = createEventCollector();

    const session = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "bedanya /24 dan /25 apa?",
      routerClient: router,
      llmGateway: llm,
      store,
      emit,
    });

    expect(session.status).toBe("DONE");
    expect(events.some((e) => e.event === "tool_call_started")).toBe(false);
    expect(llm.recordedClassifyInputs).toHaveLength(1);
    expect(llm.recordedDecideInputs).toHaveLength(0);
  });

  it("E2a: sending 'halo' during AWAIT_CLARIFY answers the greeting without touching LLM and preserves CLARIFYING proposal", async () => {
    const router = new InMemoryRouterClient();
    const llm = new ScriptedLlmGateway({
      decideQueue: [
        {
          type: "clarify",
          contextSummary: "Router CHR mendeteksi ether3 kosong.",
          questions: [
            {
              id: "q1",
              question: "Berapa rentang CIDR IP untuk penghuni dan tamu?",
              recommendedDefault: "192.168.10.0/24 dan 192.168.20.0/24",
            },
          ],
        },
      ],
    });
    const store = new InMemorySessionStore();
    const firstTurn = createEventCollector();

    const s1 = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "atur router buat kos saya",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: firstTurn.emit,
    });
    expect(s1.status).toBe("AWAIT_CLARIFY");

    const secondTurn = createEventCollector();
    const s2 = await runClarifyReply({
      session: s1,
      profileLabel: CHR_PROFILE.label,
      message: "halo",
      llmGateway: llm,
      store,
      emit: secondTurn.emit,
    });

    expect(secondTurn.events.some((e) => e.event === "answer_ready")).toBe(true);
    expect(secondTurn.events.some((e) => e.event === "clarify_needed")).toBe(
      false
    );
    expect(s2.status).toBe("AWAIT_CLARIFY");

    const activeProposal = await store.getActiveProposalForSession(s2.id);
    expect(activeProposal?.status).toBe("CLARIFYING");
  });

  it("E2b: sending 'batal' or clicking Cancel during AWAIT_CLARIFY marks proposal CANCELLED with 0 LLM calls", async () => {
    const router = new InMemoryRouterClient();
    const llm = new ScriptedLlmGateway({
      decideQueue: [
        {
          type: "clarify",
          contextSummary: "Router CHR mendeteksi ether3 kosong.",
          questions: [
            {
              id: "q1",
              question: "Berapa rentang CIDR IP untuk penghuni dan tamu?",
              recommendedDefault: "192.168.10.0/24 dan 192.168.20.0/24",
            },
          ],
        },
      ],
    });
    const store = new InMemorySessionStore();
    const t1 = createEventCollector();

    const s1 = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "atur router buat kos saya",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: t1.emit,
    });

    const t2 = createEventCollector();
    const s2 = await runClarifyReply({
      session: s1,
      profileLabel: CHR_PROFILE.label,
      message: "batal",
      llmGateway: llm,
      store,
      emit: t2.emit,
    });

    expect(s2.status).toBe("DONE");
    expect(t2.events.some((e) => e.event === "answer_ready")).toBe(true);
    expect(llm.recordedDecideInputs).toHaveLength(1);
    expect(await store.getActiveProposalForSession(s2.id)).toBeNull();
    const proposals = await store.listProposalsForSession(s2.id);
    expect(proposals[0]?.status).toBe("CANCELLED");
  });

  it("E2c: switching topics during CLARIFYING supersedes old proposal, emits system_notice, and runs fresh INSPECT", async () => {
    const router = new InMemoryRouterClient();
    const llm = new ScriptedLlmGateway({
      classifyQueue: [{ intent: "read_only_diagnose" }],
      decideQueue: [
        {
          type: "clarify",
          contextSummary: "Router CHR mendeteksi ether3 kosong.",
          questions: [
            {
              id: "q1",
              question: "Subnet berapa?",
              recommendedDefault: "192.168.10.0/24",
            },
          ],
        },
        {
          type: "answer",
          summary: "Saat ini belum ada aturan firewall kustom yang aktif.",
          findings: [],
          recommendations: [],
        },
      ],
    });
    const store = new InMemorySessionStore();
    const t1 = createEventCollector();

    const s1 = await runInspectAndDecide({
      userId: "u1",
      profile: CHR_PROFILE,
      brief: "atur router buat kos saya",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: t1.emit,
    });

    const t2 = createEventCollector();
    const s2 = await runSessionTurn({
      session: s1,
      profile: CHR_PROFILE,
      message: "lupakan dulu, cek status firewall sekarang",
      routerClient: router,
      llmGateway: llm,
      store,
      emit: t2.emit,
    });

    expect(s2.status).toBe("DONE");
    expect(t2.events.some((e) => e.event === "system_notice")).toBe(true);
    expect(t2.events.some((e) => e.event === "tool_call_started")).toBe(true);
    expect(t2.events.some((e) => e.event === "answer_ready")).toBe(true);

    const proposals = await store.listProposalsForSession(s2.id);
    expect(proposals[0]?.status).toBe("SUPERSEDED");

    // Full multi-turn history persisted cleanly
    const msgs = await store.listMessages(s2.id);
    expect(msgs.map((m) => m.kind)).toEqual([
      "user",
      "tools",
      "clarify",
      "user",
      "system_notice",
      "tools",
      "answer",
    ]);
  });

  it("E3: asking a question during AWAIT_APPROVAL answers from plan+facts with 0 RouterOS calls and preserves AWAIT_APPROVAL", async () => {
    const store = new InMemorySessionStore();
    const session = await store.createSession({
      userId: "u1",
      title: "Setup Kos",
      routerTarget: "chr-local",
      brief: "Setup kos 12 kamar",
      status: "AWAIT_APPROVAL",
    });
    const proposal = await store.createProposal({
      sessionId: session.id,
      routerTarget: "chr-local",
      status: "AWAIT_APPROVAL",
      goal: "Setup kos 12 kamar",
      plan: {
        type: "plan",
        summary: "Konfigurasi 2 segmen kos.",
        assumptions: [],
        unsupportedNotes: [],
        steps: [
          {
            stepId: "s1",
            intent: "add_nat_masquerade",
            humanSummary: "Aktifkan NAT masquerade pada ether1.",
            params: { outInterface: "ether1" },
          },
        ],
      },
    });

    const router = new InMemoryRouterClient();
    const llm = new ScriptedLlmGateway({
      classifyQueue: [
        {
          intent: "ask_about_plan",
          directReply:
            "NAT masquerade pada ether1 diperlukan agar klien LAN bisa keluar ke internet lewat port WAN.",
        },
      ],
    });
    const { events, emit } = createEventCollector();

    const updated = await runSessionTurn({
      session,
      profile: CHR_PROFILE,
      message: "kenapa langkah 1 pakai masquerade di ether1?",
      routerClient: router,
      llmGateway: llm,
      store,
      emit,
    });

    expect(updated.status).toBe("AWAIT_APPROVAL");
    expect(events.some((e) => e.event === "tool_call_started")).toBe(false);
    expect(events.some((e) => e.event === "answer_ready")).toBe(true);
    expect((await store.getProposalById(proposal.id))?.status).toBe(
      "AWAIT_APPROVAL"
    );
  });

  it("E6: run lease blocks concurrent runs and self-heals after TTL expiration", async () => {
    const store = new InMemorySessionStore();
    const session = await store.createSession({
      userId: "u1",
      title: "Test Lease",
      routerTarget: "chr-local",
      brief: "Audit",
      status: "DONE",
    });

    const first = await store.acquireRunLease(session.id, "READ", 5000);
    expect(first.acquired).toBe(true);

    const blocked = await store.acquireRunLease(session.id, "READ", 5000);
    expect(blocked.acquired).toBe(false);
    expect(blocked.conflictingKind).toBe("READ");

    // Simulate expired lease (crashed serverless function)
    const raw = store.sessions.get(session.id)!;
    raw.activeRunExpiresAt = new Date(Date.now() - 1000);

    const recovered = await store.acquireRunLease(session.id, "READ", 5000);
    expect(recovered.acquired).toBe(true);
    await store.releaseRunLease(session.id, recovered.runId!);
  });

  it("E7: computeFactsFingerprint is order-invariant, ignores volatile running/ping, and detects real config drift", () => {
    const baseFacts: RouterFacts = {
      topology: {
        resource: { version: "7.25.3", boardName: "CHR" },
        interfaces: [
          { name: "ether1", type: "ether", running: "true", disabled: "false" },
          { name: "ether3", type: "ether", running: "false", disabled: "false" },
        ],
        bridges: [],
        bridgePorts: [],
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
        ],
        pools: [],
        dhcpNetworks: [],
        dhcpServers: [],
        dns: { servers: "1.1.1.1", allowRemoteRequests: "true" },
      },
      pingCheck: {
        target: "8.8.8.8",
        sent: 2,
        received: 2,
        packetLossPercent: 0,
        reachable: true,
        avgRtt: "15ms",
      },
    };

    const reorderedWithFlap: RouterFacts = {
      ...baseFacts,
      topology: {
        ...baseFacts.topology!,
        interfaces: [
          // Reordered + volatile `running` flipped
          { name: "ether3", type: "ether", running: "true", disabled: "false" },
          { name: "ether1", type: "ether", running: "true", disabled: "false" },
        ],
      },
      pingCheck: {
        target: "8.8.8.8",
        sent: 2,
        received: 2,
        packetLossPercent: 0,
        reachable: true,
        avgRtt: "92ms",
      },
    };

    const driftedFacts: RouterFacts = {
      ...baseFacts,
      ipAndDhcp: {
        ...baseFacts.ipAndDhcp!,
        addresses: [
          ...baseFacts.ipAndDhcp!.addresses,
          {
            address: "192.168.10.1/24",
            network: "192.168.10.0",
            interface: "ether3",
          },
        ],
      },
    };

    const fpBase = computeFactsFingerprint(baseFacts);
    const fpVolatile = computeFactsFingerprint(reorderedWithFlap);
    const fpDrifted = computeFactsFingerprint(driftedFacts);

    expect(fpBase).toBe(fpVolatile);
    expect(fpDrifted).not.toBe(fpBase);
  });

  it("E10: deriveSidebarGroup maps every AGENT_SESSION_STATUSES value deterministically", () => {
    for (const status of AGENT_SESSION_STATUSES) {
      const group = deriveSidebarGroup({ status });
      expect(["running", "needs_action", "history"]).toContain(group);
    }
    expect(deriveSidebarGroup({ status: "ROLLING_BACK" })).toBe("running");
    expect(deriveSidebarGroup({ status: "VALIDATING" })).toBe("running");
    expect(deriveSidebarGroup({ status: "STALE" })).toBe("needs_action");
    expect(deriveSidebarGroup({ status: "CANCELLED" })).toBe("history");
  });
});
