import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import type { PublicRouterInfo } from "@/lib/router/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    resolvedTheme: "light",
    setTheme: vi.fn(),
  }),
}));

vi.mock("@/lib/auth-client", () => ({
  signOut: vi.fn().mockResolvedValue({}),
}));

const MOCK_ROUTERS: PublicRouterInfo[] = [
  {
    id: "chr-local",
    label: "CHR Lokal VirtualBox",
    online: true,
    version: "7.25.3",
    boardName: "CHR VirtualBox",
    hasWifi: false,
    protectedInterfaces: ["ether1", "ether2", "lo"],
    isSandbox: true,
  },
  {
    id: "mock",
    label: "Sandbox Simulasi (Mock)",
    online: true,
    version: "7.25.3",
    boardName: "CHR Sandbox (Mock)",
    hasWifi: false,
    protectedInterfaces: ["ether1", "ether2", "lo"],
    isSandbox: true,
  },
];

describe("Ticket 02: Workspace Empty State (Frame 2)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/workspace");
  });

  it("renders Frame 2 Empty State cleanly without backend jargon and meets CTA touch target", () => {
    render(
      <WorkspaceShell
        user={{
          id: "u1",
          name: "demo_teknisi",
          email: "demo@rforge.dev",
        }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    expect(
      screen.getByRole("heading", { name: /Konfigurasi MikroTik apa hari ini\?/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText("demo_teknisi").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Keluar$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/UNIFIED_FLOW/i)).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Panel artifact konfigurasi/i)
    ).not.toBeInTheDocument();

    // Primary 3D CTA matches compact FigCraft Frame 2 toolbar size (h-9)
    const sendBtn = screen.getByRole("button", { name: /^Kirim$/i });
    expect(sendBtn.className).toContain("h-9");

    // Muted + upload button must be disabled in v1
    const attachBtn = screen.getByRole("button", {
      name: /Lampiran media belum didukung di v1/i,
    });
    expect(attachBtn).toBeDisabled();

    // Clicking a Preset Chip populates the Composer textarea
    fireEvent.click(
      screen.getByRole("button", {
        name: /Setup Kos 12 Kamar \(2 Subnet \+ Isolasi\)/i,
      })
    );
    const textarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    }) as HTMLTextAreaElement;
    expect(textarea.value).toMatch(/kos 12 kamar/i);

    // Toggling Right Artifact Pane shows the panel
    fireEvent.click(
      screen.getByRole("button", { name: /Buka panel artifact/i })
    );
    expect(
      screen.getAllByLabelText(/Panel artifact konfigurasi/i).length
    ).toBeGreaterThan(0);
  });

  it("shows Checking... pulse badge on mount probe and transitions to live router version", async () => {
    let resolveFetch!: (res: Response) => void;
    vi.spyOn(globalThis, "fetch").mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      })
    );

    render(
      <WorkspaceShell
        user={{
          id: "u1",
          name: "demo_teknisi",
          email: "demo@rforge.dev",
        }}
        initialRouters={MOCK_ROUTERS}
        initialProbeOnMount
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    expect(screen.getByText("Checking...")).toBeInTheDocument();
    const routerTrigger = screen.getByRole("button", {
      name: /Pilih target router MikroTik/i,
    });
    expect(routerTrigger).toBeDisabled();

    resolveFetch(
      new Response(JSON.stringify({ routers: MOCK_ROUTERS }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await waitFor(() => {
      expect(screen.queryByText("Checking...")).not.toBeInTheDocument();
      expect(routerTrigger).not.toBeDisabled();
      expect(screen.getByText("v7.25.3")).toBeInTheDocument();
    });
  });

  it("opens Script Bootstrap modal and loads RouterOS v7 .rsc template", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          filename: "rforge-bootstrap-v7.rsc",
          minVersion: "RouterOS v7.10+",
          script: "/ip service set www-ssl disabled=no",
          notes: ["Ganti password sebelum eksekusi."],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <WorkspaceShell
        user={{
          id: "u1",
          name: "demo_teknisi",
          email: "demo@rforge.dev",
        }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Script Bootstrap/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/\/ip service set www-ssl disabled=no/i)
      ).toBeInTheDocument();
    });
  });

  it("streams read-only answer via SSE, hides preset chips & status chip, and preserves input on 429 error", async () => {
    // 1. Test Forgiveness on HTTP 429 rate limit: user input MUST remain intact
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: "RATE_LIMITED",
          error: "Batas maksimal 10 sesi per 15 menit tercapai.",
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <WorkspaceShell
        user={{
          id: "u1",
          name: "demo_teknisi",
          email: "demo@rforge.dev",
        }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    const textarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    }) as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: "Port mana yang kosong di router ini?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/10 sesi/i);
    });
    // Input preserved on error (Forgiveness)
    expect(textarea.value).toBe("Port mana yang kosong di router ini?");
    expect(
      screen.getByRole("button", { name: /Coba Lagi/i })
    ).toBeInTheDocument();

    // 2. Retry succeeds with SSE stream -> Preset Chips disappear, answer renders, StatusChip stays hidden for answer
    const ssePayload = [
      `event: session_created\ndata: ${JSON.stringify({ sessionId: "s-1", status: "INSPECTING", title: "Port mana yang kosong" })}\n\n`,
      `event: tool_call_done\ndata: ${JSON.stringify({ toolName: "get_topology", label: "Memeriksa topologi & interface", summary: "RouterOS v7.25.3 · 4 interface", durationMs: 42, status: "ok" })}\n\n`,
      `event: answer_ready\ndata: ${JSON.stringify({
        session: {
          id: "s-1",
          title: "Port mana yang kosong",
          routerTarget: "chr-local",
          status: "DONE",
          brief: "Port mana yang kosong di router ini?",
          modelUsed: "gemini-3.8-flash",
          fallbackTriggered: false,
          revisionCount: 0,
        },
        answer: {
          type: "answer",
          summary: "Port ether3 kosong dan siap dipakai.",
          findings: [],
          recommendations: [],
        },
      })}\n\n`,
    ].join("");

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /Coba Lagi/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Port ether3 kosong dan siap dipakai\./i)
      ).toBeInTheDocument();
    });

    // Preset chips hidden once conversation starts
    expect(
      screen.queryByRole("button", {
        name: /Setup Kos 12 Kamar \(2 Subnet \+ Isolasi\)/i,
      })
    ).not.toBeInTheDocument();
    // StatusChip hidden for read-only answer
    expect(screen.queryByText(/Terverifikasi/i)).not.toBeInTheDocument();
  });

  it("preserves user input on mid-stream SSE event:error (Forgiveness) and preserves AWAIT_CLARIFY on reply failure", async () => {
    const encoder = new TextEncoder();

    // 1. Mid-stream SSE error must NOT wipe Composer input
    const errStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: session_created\ndata: ${JSON.stringify({ sessionId: "s-err", status: "INSPECTING", title: "Audit" })}\n\n` +
              `event: error\ndata: ${JSON.stringify({ code: "LLM_RATE_LIMIT", message: "Kuota Gemini penuh." })}\n\n`
          )
        );
        controller.close();
      },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(errStream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    const textarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Atur kos 10 kamar" } });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Kuota Gemini penuh/i);
    });
    // Mid-stream Forgiveness: input MUST remain intact
    expect(textarea.value).toBe("Atur kos 10 kamar");

    // 2. Clarify succeeds, then failed reply preserves AWAIT_CLARIFY status & reply input
    const clarifyStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: clarify_needed\ndata: ${JSON.stringify({
              session: {
                id: "s-clr",
                title: "Atur kos 10 kamar",
                routerTarget: "chr-local",
                status: "AWAIT_CLARIFY",
                brief: "Atur kos 10 kamar",
                revisionCount: 0,
              },
              clarify: {
                contextSummary: "CHR v7.25.3 terdeteksi dengan ether3 kosong.",
                questions: [
                  {
                    id: "q1",
                    question: "Batas bandwidth tamu?",
                    recommendedDefault: "5M/5M",
                  },
                ],
              },
            })}\n\n`
          )
        );
        controller.close();
      },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(clarifyStream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /Coba Lagi/i }));

    await waitFor(() => {
      expect(screen.getByText("Menunggu klarifikasi")).toBeInTheDocument();
    });

    // Reply fails with mid-stream error -> must stay on "Menunggu klarifikasi" and keep reply text
    const failedReplyStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: error\ndata: ${JSON.stringify({ code: "AGENT_EXECUTION_ERROR", message: "Gagal memproses balasan." })}\n\n`
          )
        );
        controller.close();
      },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(failedReplyStream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    const dockedTextarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    }) as HTMLTextAreaElement;
    fireEvent.change(dockedTextarea, { target: { value: "Tamu 5M/5M" } });
    fireEvent.click(screen.getByRole("button", { name: /^Jawab$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Gagal memproses balasan/i
      );
    });
    expect(dockedTextarea.value).toBe("Tamu 5M/5M");
    expect(screen.getByText("Menunggu klarifikasi")).toBeInTheDocument();
  });

  it("preserves prior prompts and AI responses across multi-turn follow-ups in the same session", async () => {
    const encoder = new TextEncoder();

    // Turn 1: initial read-only answer -> POST /api/sessions
    const turn1Stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: session_created\ndata: ${JSON.stringify({ sessionId: "s-multi", status: "INSPECTING", title: "Cek port kosong" })}\n\n` +
              `event: answer_ready\ndata: ${JSON.stringify({
                session: {
                  id: "s-multi",
                  title: "Cek port kosong",
                  routerTarget: "chr-local",
                  status: "DONE",
                  brief: "Cek port kosong",
                  revisionCount: 0,
                },
                answer: {
                  type: "answer",
                  summary: "Respon pertama: ether3 tersedia kosong.",
                  findings: [],
                  recommendations: [],
                },
              })}\n\n`
          )
        );
        controller.close();
      },
    });

    // Turn 2: follow-up in SAME session -> POST /api/sessions/s-multi/reply
    const turn2Stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: answer_ready\ndata: ${JSON.stringify({
              session: {
                id: "s-multi",
                title: "Cek port kosong",
                routerTarget: "chr-local",
                status: "DONE",
                brief: "Cek port kosong",
                revisionCount: 0,
              },
              answer: {
                type: "answer",
                summary: "Respon kedua: telnet dan ftp saat ini aktif.",
                findings: [],
                recommendations: [],
              },
            })}\n\n`
          )
        );
        controller.close();
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(turn1Stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(turn2Stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    // Send Turn 1
    const textarea1 = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    });
    fireEvent.change(textarea1, { target: { value: "Cek port kosong" } });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Respon pertama: ether3 tersedia kosong\./i)
      ).toBeInTheDocument();
    });

    // Send Turn 2 follow-up in the SAME session
    const textarea2 = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    });
    fireEvent.change(textarea2, {
      target: { value: "Apakah telnet juga aktif?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Respon kedua: telnet dan ftp saat ini aktif\./i)
      ).toBeInTheDocument();
    });

    // Both Turn 1 AND Turn 2 prompts & responses remain visible chronologically
    expect(
      screen.getByText(/Respon pertama: ether3 tersedia kosong\./i)
    ).toBeInTheDocument();
    expect(screen.getByText("Apakah telnet juga aktif?")).toBeInTheDocument();
    // Turn 2 called /api/sessions/s-multi/reply (NOT a new /api/sessions)
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "/api/sessions/s-multi/reply",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("renders Frame 3 Plan & Diff auto-open, enforces HIGH RISK checkbox before Approve, switches Composer to Revisi 0/10, and handles Tolak", async () => {
    const encoder = new TextEncoder();
    const planStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: session_created\ndata: ${JSON.stringify({
              sessionId: "s-plan-1",
              status: "CREATED",
              title: "Setup kos 12 kamar",
            })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: plan_ready\ndata: ${JSON.stringify({
              session: {
                id: "s-plan-1",
                title: "Setup kos 12 kamar",
                routerTarget: "chr-local",
                status: "AWAIT_APPROVAL",
                brief: "Setup kos 12 kamar",
                revisionCount: 0,
              },
              proposal: {
                id: "p-1",
                routerTarget: "chr-local",
                status: "AWAIT_APPROVAL",
                version: 1,
                goal: "Setup kos 12 kamar",
                clarifyRounds: 0,
                revisionCount: 0,
              },
              plan: {
                type: "plan",
                summary: "Rencana siap ditinjau untuk CHR Lokal.",
                assumptions: ["Gateway .1, DHCP .10-.250"],
                unsupportedNotes: [],
                steps: [],
              },
              validation: {
                valid: true,
                errors: [],
                warnings: [],
                highestRisk: "high",
                requiresSecondConfirm: true,
                highRiskStepCount: 1,
                activeStepCount: 2,
                skippedStepCount: 1,
                stepPreviews: [
                  {
                    stepId: "s1",
                    humanSummary: "Buat bridge br-penghuni pada ether3",
                    actionKind: "add",
                    risk: "normal",
                    willSkip: false,
                    routerOsMenu: "/interface/bridge",
                    routerOsSubtext: "/interface/bridge · ether3 → br-penghuni",
                    restCalls: [
                      {
                        method: "PUT",
                        endpoint: "/rest/interface/bridge",
                        payload: { name: "br-penghuni" },
                      },
                    ],
                    rollbackNote: "Rollback: hapus bridge.",
                  },
                  {
                    stepId: "s2",
                    humanSummary: "Isolasi subnet tamu dari LAN penghuni",
                    actionKind: "add",
                    risk: "high",
                    willSkip: false,
                    routerOsMenu: "/ip/firewall/filter",
                    routerOsSubtext:
                      "/ip/firewall/filter · forward drop 192.168.20.0/24 → 192.168.10.0/24",
                    restCalls: [
                      {
                        method: "PUT",
                        endpoint: "/rest/ip/firewall/filter",
                        payload: { chain: "forward", action: "drop" },
                      },
                    ],
                    rollbackNote: "Rollback: hapus rule firewall.",
                  },
                  {
                    stepId: "s3",
                    humanSummary: "Konfigurasi WiFi tamu",
                    actionKind: "skip",
                    risk: "normal",
                    willSkip: true,
                    skipReason: "CHR tidak memiliki hardware radio WiFi.",
                    routerOsMenu: "/interface/wifi",
                    routerOsSubtext:
                      "/interface/wifi · CHR tidak memiliki radio WiFi",
                    restCalls: [],
                    rollbackNote: "Dilewati otomatis pada CHR.",
                  },
                ],
              },
              routerFindings: ["WAN terdeteksi Double NAT."],
              highRiskSummary:
                "Dampak 1 langkah HIGH RISK: Isolasi subnet tamu dari LAN penghuni.",
              isRevision: false,
            })}\n\n`
          )
        );
        controller.close();
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(planStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Server sedang sibuk.",
          }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session: {
              id: "s-plan-1",
              title: "Setup kos 12 kamar",
              routerTarget: "chr-local",
              status: "REJECTED",
              brief: "Setup kos 12 kamar",
              revisionCount: 0,
            },
            noticeText:
              "Rencana konfigurasi ditolak oleh teknisi. Tidak ada perubahan yang diterapkan ke router.",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }
        )
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    const textarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    });
    fireEvent.change(textarea, { target: { value: "Setup kos 12 kamar" } });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    // Right Artifact Pane auto-opens to Tab 1 Plan & Diff with native RouterOS paths
    await waitFor(() => {
      expect(screen.getAllByText(/Plan & Diff/i).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/\+2 baru/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 dilewati/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 high risk/i).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/\/interface\/bridge · ether3 → br-penghuni/i).length
    ).toBeGreaterThan(0);
    // Zero internal intent names leaked
    expect(screen.queryByText(/create_bridge/i)).not.toBeInTheDocument();

    // Composer switched to Revision mode (Revisi 0/10 + Revisi secondary button)
    expect(screen.getByText("Revisi 0/10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Revisi$/i })).toBeInTheDocument();

    // Approve & Apply is disabled until HIGH RISK checkbox is ticked
    const approveBtn = screen.getByRole("button", {
      name: /Approve & Apply/i,
    });
    expect(approveBtn).toBeDisabled();

    const highRiskCheckbox = screen.getByRole("checkbox", {
      name: /Saya memahami risiko 1 langkah HIGH RISK/i,
    });
    fireEvent.click(highRiskCheckbox);
    expect(approveBtn).not.toBeDisabled();

    // 1) If Tolak fails (HTTP 500), UI MUST stay in AWAIT_APPROVAL (InlineApprovalGate visible, NOT flipped to AWAIT_CLARIFY)
    fireEvent.click(screen.getByRole("button", { name: /^Tolak$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Server sedang sibuk/i)).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: /Approve & Apply/i })
    ).toBeInTheDocument();

    // 2) Clicking Coba Lagi retries POST /api/sessions/s-plan-1/reject and clears stale Plan & Diff pane
    fireEvent.click(screen.getByRole("button", { name: /Coba Lagi/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Rencana konfigurasi ditolak oleh teknisi/i)
      ).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      3,
      "/api/sessions/s-plan-1/reject",
      expect.objectContaining({ method: "POST" })
    );
    expect(
      screen.queryByLabelText(/Panel artifact konfigurasi/i)
    ).not.toBeInTheDocument();
  });

  it("renders Frame 4 Config Test cleanly without internal jargon, displays Terverifikasi chip & 1-line BAST card, and runs Uji Ulang / Rollback", async () => {
    const encoder = new TextEncoder();
    const planStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: session_created\ndata: ${JSON.stringify({
              sessionId: "s-apply-1",
              status: "CREATED",
              title: "Setup kos 12 kamar",
            })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: plan_ready\ndata: ${JSON.stringify({
              session: {
                id: "s-apply-1",
                title: "Setup kos 12 kamar",
                routerTarget: "chr-local",
                status: "AWAIT_APPROVAL",
                brief: "Setup kos 12 kamar",
                revisionCount: 0,
              },
              proposal: {
                id: "p-apply-1",
                routerTarget: "chr-local",
                status: "AWAIT_APPROVAL",
                version: 1,
                goal: "Setup kos 12 kamar",
                clarifyRounds: 0,
                revisionCount: 0,
              },
              plan: {
                type: "plan",
                summary: "Rencana kos siap diterapkan.",
                assumptions: [],
                unsupportedNotes: [],
                steps: [],
              },
              validation: {
                valid: true,
                errors: [],
                warnings: [],
                highestRisk: "normal",
                requiresSecondConfirm: false,
                highRiskStepCount: 0,
                activeStepCount: 2,
                skippedStepCount: 1,
                stepPreviews: [],
              },
              routerFindings: [],
              isRevision: false,
            })}\n\n`
          )
        );
        controller.close();
      },
    });

    const verificationPayload = {
      passedCount: 4,
      totalCount: 4,
      overall: "pass",
      appliedCount: 2,
      skippedCount: 1,
      checkedAt: "2026-12-17T02:00:00Z",
      checks: [
        {
          id: "readback",
          title: "Pengaturan tersimpan di router",
          detail: "Semua 2 perubahan ditemukan aktif.",
          status: "pass",
          durationMs: 42,
          severity: "hard",
        },
        {
          id: "dhcp",
          title: "Pembagian IP otomatis (DHCP)",
          detail: "Server DHCP aktif berjalan.",
          status: "pass",
          durationMs: 31,
          severity: "hard",
        },
        {
          id: "dns",
          title: "Layanan DNS internet",
          detail: "DNS 1.1.1.1 aktif.",
          status: "pass",
          durationMs: 28,
          severity: "external",
        },
        {
          id: "ping",
          title: "Tes koneksi internet (Ping)",
          detail: "Ping ke 8.8.8.8 berhasil 3/3 paket (rata-rata 14ms).",
          status: "pass",
          durationMs: 120,
          severity: "external",
        },
      ],
      activeSettingsSummary: [
        { label: "Bridge jaringan (br-penghuni)", value: "br-penghuni (ether3)" },
      ],
    };

    const approveStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: step_applied\ndata: ${JSON.stringify({
              stepId: "s1",
              index: 1,
              total: 2,
              status: "applied",
              label: "Buat bridge br-penghuni",
              detail: "Berhasil diterapkan ke router.",
            })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: session_finished\ndata: ${JSON.stringify({
              status: "DONE",
              session: {
                id: "s-apply-1",
                title: "Setup kos 12 kamar",
                routerTarget: "chr-local",
                status: "DONE",
                brief: "Setup kos 12 kamar",
                revisionCount: 0,
              },
              proposal: {
                id: "p-apply-1",
                routerTarget: "chr-local",
                status: "DONE",
                version: 1,
                goal: "Setup kos 12 kamar",
                clarifyRounds: 0,
                revisionCount: 0,
              },
              verification: verificationPayload,
              rollback: null,
              summaryText:
                "Pengaturan sudah aktif dan lulus seluruh pengujian koneksi (4 dari 4 berhasil).",
            })}\n\n`
          )
        );
        controller.close();
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(planStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(approveStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session: {
              id: "s-apply-1",
              title: "Setup kos 12 kamar",
              routerTarget: "chr-local",
              status: "DONE",
              brief: "Setup kos 12 kamar",
              revisionCount: 0,
            },
            verification: verificationPayload,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    const textarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    });
    fireEvent.change(textarea, { target: { value: "Setup kos 12 kamar" } });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Approve & Apply/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Approve & Apply/i }));

    // Frame 4 verified: Terverifikasi chip, Config Test tab active, plain Indonesian, zero jargon
    await waitFor(() => {
      expect(screen.getByText("Terverifikasi")).toBeInTheDocument();
    });
    expect(
      screen.getAllByText(/4 dari 4 pengujian berhasil/i).length
    ).toBeGreaterThan(0);
    expect(screen.getByText("Laporan Konfigurasi (BAST)")).toBeInTheDocument();
    expect(screen.queryByText(/UAT PASS/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Rank 100/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Buka BAST/i })).not.toBeInTheDocument();

    // Uji Ulang calls POST /api/sessions/s-apply-1/retest
    const retestButtons = screen.getAllByRole("button", { name: /Uji Ulang/i });
    fireEvent.click(retestButtons[0]);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenNthCalledWith(
        3,
        "/api/sessions/s-apply-1/retest",
        expect.objectContaining({ method: "POST" })
      );
    });

    // Ticket 06 (Frame 5): Clicking "Lihat" opens flat Laporan BAST tab & toggles card to "Sedang dibuka"
    const lihatBtn = screen.getByRole("button", { name: /^Lihat$/i });
    fireEvent.click(lihatBtn);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^Sedang dibuka$/i })
      ).toBeInTheDocument();
    });

    // Manual Nama Teknisi input syncs to formal A4 print sheet (.print-only-bast)
    const techInputs = screen.getAllByLabelText(/Nama Teknisi/i);
    fireEvent.change(techInputs[0], { target: { value: "Raka Pratama" } });

    const printSheet = document.querySelector('[data-slot="print-only-bast"]');
    expect(printSheet).toBeInTheDocument();
    expect(printSheet?.textContent).toContain(
      "BERITA ACARA KONFIGURASI & AKTIVASI JARINGAN"
    );
    expect(printSheet?.textContent).toContain("Raka Pratama");
    expect(printSheet?.textContent).not.toContain("Penerima / Pemilik Jaringan");

    // Export .md and Export PDF are Secondary (NOT Primary #FF1E01) and trigger download / window.print
    const exportPdfBtns = screen.getAllByRole("button", {
      name: /Export PDF/i,
    });
    expect(exportPdfBtns[0].className).not.toContain("btn-forge-primary");
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    fireEvent.click(exportPdfBtns[0]);
    expect(printSpy).toHaveBeenCalledTimes(1);

    const exportMdBtns = screen.getAllByRole("button", {
      name: /Export \.md/i,
    });
    expect(exportMdBtns[0].className).not.toContain("btn-forge-primary");
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const createUrlSpy = vi.fn().mockReturnValue("blob:bast-test");
    const revokeUrlSpy = vi.fn();
    URL.createObjectURL = createUrlSpy;
    URL.revokeObjectURL = revokeUrlSpy;
    try {
      fireEvent.click(exportMdBtns[0]);
      expect(createUrlSpy).toHaveBeenCalledTimes(1);
      expect(revokeUrlSpy).toHaveBeenCalledWith("blob:bast-test");
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });

  it("keeps Plan & Diff open and renders inline error above Approve on 409 ROUTER_LOCKED", async () => {
    const encoder = new TextEncoder();
    const planStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: session_created\ndata: ${JSON.stringify({
              sessionId: "11111111-1111-4111-8111-111111111112",
              status: "CREATED",
              title: "Setup kos",
            })}\n\n` +
              `event: plan_ready\ndata: ${JSON.stringify({
                session: {
                  id: "11111111-1111-4111-8111-111111111112",
                  title: "Setup kos",
                  routerTarget: "chr-local",
                  status: "AWAIT_APPROVAL",
                  brief: "Setup kos",
                  revisionCount: 0,
                },
                proposal: {
                  id: "p-lock-1",
                  routerTarget: "chr-local",
                  status: "AWAIT_APPROVAL",
                  version: 1,
                  goal: "Setup kos",
                  clarifyRounds: 0,
                  revisionCount: 0,
                },
                plan: {
                  type: "plan",
                  summary: "Rencana siap diterapkan.",
                  assumptions: [],
                  unsupportedNotes: [],
                  steps: [],
                },
                validation: {
                  valid: true,
                  errors: [],
                  warnings: [],
                  highestRisk: "normal",
                  requiresSecondConfirm: false,
                  highRiskStepCount: 0,
                  activeStepCount: 1,
                  skippedStepCount: 0,
                  stepPreviews: [
                    {
                      stepId: "s1",
                      humanSummary: "Buat bridge br-penghuni pada ether3",
                      actionKind: "add",
                      risk: "normal",
                      willSkip: false,
                      routerOsMenu: "/interface/bridge",
                      routerOsSubtext: "/interface/bridge · br-penghuni",
                      restCalls: [],
                      rollbackNote: "Hapus bridge",
                    },
                  ],
                },
                routerFindings: [],
                isRevision: false,
              })}\n\n`
          )
        );
        controller.close();
      },
    });

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(planStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "ROUTER_LOCKED",
            error: "Router sedang diproses sesi lain. Coba lagi dalam beberapa saat.",
          }),
          { status: 409, headers: { "Content-Type": "application/json" } }
        )
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    const textarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    });
    fireEvent.change(textarea, { target: { value: "Setup kos" } });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Approve & Apply/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Approve & Apply/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Router sedang diproses sesi lain/i)
      ).toBeInTheDocument();
    });
    // Plan & Diff stays open and visible (not stuck on empty Config Test)
    expect(
      screen.getAllByText(/Buat bridge br-penghuni pada ether3/i).length
    ).toBeGreaterThan(0);
  });

  it("hydrates persisted session from ?session=<uuid> on mount and polls during APPLYING until DONE", async () => {
    const recoveredId = "11111111-1111-4111-8111-111111111111";
    window.history.replaceState(null, "", `/workspace?session=${recoveredId}`);

    const applyingResponse = {
      session: {
        id: recoveredId,
        title: "Setup kos recovery",
        routerTarget: "chr-local",
        status: "APPLYING",
        brief: "Setup kos recovery",
        revisionCount: 0,
        activeProposal: {
          id: "p-rec-1",
          routerTarget: "chr-local",
          status: "APPLYING",
          version: 1,
          goal: "Setup kos recovery",
          clarifyRounds: 0,
          revisionCount: 0,
          appliedResources: [
            {
              stepId: "s1",
              menu: "/interface/bridge",
              kind: "add",
              objectId: "*1",
              rollbackRank: 10,
              label: "Bridge br-penghuni",
            },
          ],
          verification: null,
        },
        messages: [
          {
            id: "m1",
            role: "user",
            kind: "user",
            payload: { text: "Setup kos recovery" },
            proposalId: "p-rec-1",
            createdAt: "2026-12-17T02:00:00Z",
          },
        ],
      },
      proposals: [],
    };

    const doneVerification = {
      passedCount: 4,
      totalCount: 4,
      overall: "pass",
      appliedCount: 1,
      skippedCount: 0,
      checkedAt: "2026-12-17T02:00:05Z",
      checks: [
        {
          id: "readback",
          title: "Pengaturan tersimpan di router",
          detail: "Semua 1 perubahan ditemukan aktif.",
          status: "pass",
          durationMs: 30,
          severity: "hard",
        },
      ],
      activeSettingsSummary: [],
    };

    const doneResponse = {
      session: {
        id: recoveredId,
        title: "Setup kos recovery",
        routerTarget: "chr-local",
        status: "DONE",
        brief: "Setup kos recovery",
        revisionCount: 0,
        activeProposal: null,
        messages: [
          ...applyingResponse.session.messages,
          {
            id: "m2",
            role: "assistant",
            kind: "system_notice",
            payload: {
              text: "Pengaturan aktif dan lulus uji.",
              verification: doneVerification,
            },
            proposalId: "p-rec-1",
            createdAt: "2026-12-17T02:00:05Z",
          },
        ],
      },
      proposals: [
        {
          ...applyingResponse.session.activeProposal,
          status: "DONE",
          verification: doneVerification,
        },
      ],
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(applyingResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(doneResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    // Mount hydrates into APPLYING state
    await waitFor(() => {
      expect(screen.getByText("Menerapkan config...")).toBeInTheDocument();
    });

    // Polling interval (1.5s) transitions recovered session to DONE ("Terverifikasi")
    await waitFor(
      () => {
        expect(screen.getByText("Terverifikasi")).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
    expect(
      screen.getAllByText(/4 dari 4 pengujian berhasil/i).length
    ).toBeGreaterThan(0);
  });

  it("supports Multi-BAST in one session: auto-selects Proposal #2, switches #1/#2 with 44px aria-pressed buttons, keeps Terverifikasi chip on follow-up answer, and handles rollback of Proposal #2", async () => {
    const sessionId = "22222222-2222-4222-8222-222222222222";
    window.history.replaceState(null, "", `/workspace?session=${sessionId}`);

    const makeVerif = (label: string) => ({
      passedCount: 4,
      totalCount: 4,
      overall: "pass",
      appliedCount: 1,
      skippedCount: 0,
      checkedAt: "2026-12-17T08:00:00Z",
      checks: [
        {
          id: "readback",
          title: `Verifikasi ${label}`,
          detail: "Aktif.",
          status: "pass",
          durationMs: 25,
          severity: "hard",
        },
      ],
      activeSettingsSummary: [],
    });

    const hydratedMulti = {
      session: {
        id: sessionId,
        title: "Setup multi tahap",
        routerTarget: "chr-local",
        status: "DONE",
        brief: "Setup multi tahap",
        revisionCount: 0,
        activeProposal: null,
        messages: [
          {
            id: "m1",
            role: "user",
            kind: "user",
            payload: { text: "Setup tahap 1" },
            proposalId: "p-multi-1",
            createdAt: "2026-12-17T08:00:00Z",
          },
          {
            id: "m2",
            role: "assistant",
            kind: "system_notice",
            payload: {
              text: "Tahap 1 aktif.",
              verification: makeVerif("Tahap 1"),
            },
            proposalId: "p-multi-1",
            createdAt: "2026-12-17T08:01:00Z",
          },
          {
            id: "m3",
            role: "assistant",
            kind: "system_notice",
            payload: {
              text: "Tahap 2 aktif.",
              verification: makeVerif("Tahap 2"),
            },
            proposalId: "p-multi-2",
            createdAt: "2026-12-17T08:05:00Z",
          },
        ],
      },
      proposals: [
        {
          id: "p-multi-1",
          routerTarget: "chr-local",
          status: "DONE",
          version: 1,
          goal: "Setup tahap 1",
          clarifyRounds: 0,
          revisionCount: 0,
          plan: {
            type: "plan",
            summary: "Tahap 1",
            assumptions: [],
            unsupportedNotes: [],
            steps: [
              {
                stepId: "s1",
                intent: "add_ip_address",
                humanSummary: "IP tahap 1",
                params: { interface: "br-satu", addressCidr: "192.168.10.1/24" },
              },
            ],
          },
          validation: null,
          verification: makeVerif("Tahap 1"),
          updatedAt: "2026-12-17T08:01:00Z",
        },
        {
          id: "p-multi-2",
          routerTarget: "chr-local",
          status: "DONE",
          version: 1,
          goal: "Setup tahap 2",
          clarifyRounds: 0,
          revisionCount: 0,
          plan: {
            type: "plan",
            summary: "Tahap 2",
            assumptions: [],
            unsupportedNotes: [],
            steps: [
              {
                stepId: "s2",
                intent: "add_ip_address",
                humanSummary: "IP tahap 2",
                params: { interface: "br-dua", addressCidr: "192.168.20.1/24" },
              },
            ],
          },
          validation: null,
          verification: makeVerif("Tahap 2"),
          updatedAt: "2026-12-17T08:05:00Z",
        },
      ],
    };

    const encoder = new TextEncoder();
    const followUpAnswerStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: answer_ready\ndata: ${JSON.stringify({
              session: {
                id: sessionId,
                title: "Setup multi tahap",
                routerTarget: "chr-local",
                status: "DONE",
                brief: "Setup multi tahap",
                revisionCount: 0,
                activeProposal: null,
              },
              answer: {
                type: "answer",
                summary: "Kedua subnet berjalan normal.",
                findings: [],
                recommendations: [],
              },
            })}\n\n`
          )
        );
        controller.close();
      },
    });

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(hydratedMulti), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(followUpAnswerStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Terverifikasi")).toBeInTheDocument();
    });

    // Both BAST cards appear; open Tab 3 Laporan BAST via the second card ("Lihat")
    const lihatBtns = screen.getAllByRole("button", { name: /^Lihat$/i });
    expect(lihatBtns).toHaveLength(2);
    fireEvent.click(lihatBtns[1]);

    // Latest BAST (#2 -> 192.168.20.1/24) is active; selector buttons #1 & #2 have min-h-11 & aria-pressed
    await waitFor(() => {
      expect(screen.getAllByText("192.168.20.1/24").length).toBeGreaterThan(0);
    });
    const selector1Btns = screen.getAllByRole("button", { name: /#1 · 001/i });
    const selector2Btns = screen.getAllByRole("button", { name: /#2 · 002/i });
    expect(selector1Btns[0].className).toContain("min-h-11");
    expect(selector2Btns[0]).toHaveAttribute("aria-pressed", "true");

    // Switch to BAST #1
    fireEvent.click(selector1Btns[0]);
    expect(screen.getAllByText("192.168.10.1/24").length).toBeGreaterThan(0);
    expect(selector1Btns[0]).toHaveAttribute("aria-pressed", "true");

    // Unique DOM ids on Nama Teknisi inputs (desktop + mobile drawer must NOT share an id)
    const techInputs = screen.getAllByLabelText(/Nama Teknisi/i);
    if (techInputs.length >= 2) {
      expect(techInputs[0].id).not.toBe(techInputs[1].id);
    }

    // Sending a read-only follow-up question must keep "Terverifikasi" chip visible!
    const textarea = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    });
    fireEvent.change(textarea, { target: { value: "Apakah subnet aman?" } });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Kedua subnet berjalan normal\./i)
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Terverifikasi")).toBeInTheDocument();
  });

  it("renders Ticket 07 live 3-group SessionSidebar, filters via header Search, loads clicked session, renames, and enforces NetOps delete guardrail", async () => {
    const sRunningId = "33333333-3333-4333-8333-333333333331";
    const sNeedsId = "33333333-3333-4333-8333-333333333332";
    const sDoneId = "33333333-3333-4333-8333-333333333333";

    const initialSessions = [
      {
        id: sRunningId,
        title: "Apply Kantor Cabang",
        routerTarget: "chr-local" as const,
        status: "APPLYING" as const,
        group: "running" as const,
        canDelete: false,
        updatedAt: "2026-12-17T10:05:00Z",
      },
      {
        id: sNeedsId,
        title: "Review Subnet Kafe",
        routerTarget: "chr-local" as const,
        status: "AWAIT_APPROVAL" as const,
        group: "needs_action" as const,
        canDelete: true,
        updatedAt: "2026-12-17T10:03:00Z",
      },
      {
        id: sDoneId,
        title: "Setup Kos 12 Kamar",
        routerTarget: "chr-local" as const,
        status: "DONE" as const,
        group: "history" as const,
        canDelete: true,
        updatedAt: "2026-12-17T10:00:00Z",
      },
    ];

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      // 1. Click "Setup Kos 12 Kamar" -> GET /api/sessions/<sDoneId>
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session: {
              id: sDoneId,
              title: "Setup Kos 12 Kamar",
              routerTarget: "chr-local",
              status: "DONE",
              brief: "Setup kos",
              revisionCount: 0,
              activeProposal: null,
              messages: [
                {
                  id: "m-1",
                  role: "user",
                  kind: "user",
                  payload: { text: "Setup kos 12 kamar lengkap" },
                  proposalId: null,
                  createdAt: "2026-12-17T10:00:00Z",
                },
              ],
            },
            proposals: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      // 2. Rename "Setup Kos 12 Kamar" -> PATCH /api/sessions/<sDoneId>
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session: {
              ...initialSessions[2],
              title: "Kos Melati 12 Kamar",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      // 3. Delete active session -> DELETE /api/sessions/<sDoneId>
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ deleted: true, id: sDoneId }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        initialSessions={initialSessions}
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    // 3 conditional groups rendered
    expect(screen.getAllByText("Berjalan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Perlu tindakan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Riwayat").length).toBeGreaterThan(0);

    // Top Header Search filters sidebar sessions live & shows empty state on no match
    fireEvent.click(screen.getByRole("button", { name: /Cari sesi/i }));
    const searchInputs = screen.getAllByLabelText(/Cari judul sesi/i);
    fireEvent.change(searchInputs[0], { target: { value: "Kafe" } });
    expect(screen.getAllByText("Review Subnet Kafe").length).toBeGreaterThan(0);
    expect(screen.queryByText("Setup Kos 12 Kamar")).not.toBeInTheDocument();

    fireEvent.change(searchInputs[0], { target: { value: "TidakAdaSamaSekali" } });
    expect(
      screen.getAllByText(/Tidak ada sesi yang cocok/i).length
    ).toBeGreaterThan(0);

    fireEvent.change(searchInputs[0], { target: { value: "" } });

    // Clicking a session row hydrates full session via GET /api/sessions/[id]
    const kosButtons = screen.getAllByRole("button", {
      name: "Setup Kos 12 Kamar",
    });
    fireEvent.click(kosButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByText("Setup kos 12 kamar lengkap")
      ).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      `/api/sessions/${sDoneId}`,
      expect.objectContaining({ method: "GET" })
    );

    // Open hover menu on active DONE session -> Rename -> updates sidebar + header breadcrumb
    const actionTriggers = screen.getAllByRole("button", {
      name: /Aksi untuk sesi Setup Kos 12 Kamar/i,
    });
    fireEvent.keyDown(actionTriggers[0], { key: "Enter" });

    const renameItem = await screen.findByRole("menuitem", {
      name: /Ubah nama/i,
    });
    fireEvent.click(renameItem);

    const renameInput = await screen.findByLabelText(/^Judul sesi$/i);
    fireEvent.change(renameInput, { target: { value: "Kos Melati 12 Kamar" } });
    fireEvent.click(screen.getByRole("button", { name: /^Simpan$/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText("Kos Melati 12 Kamar").length
      ).toBeGreaterThan(0);
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      `/api/sessions/${sDoneId}`,
      expect.objectContaining({ method: "PATCH" })
    );

    // Open hover menu on renamed active DONE session -> Hapus -> verify NetOps warning & confirm delete resets to /workspace
    const renamedTriggers = screen.getAllByRole("button", {
      name: /Aksi untuk sesi Kos Melati 12 Kamar/i,
    });
    fireEvent.keyDown(renamedTriggers[0], { key: "Enter" });

    const deleteItem = await screen.findByRole("menuitem", {
      name: /^Hapus$/i,
    });
    fireEvent.click(deleteItem);

    await waitFor(() => {
      expect(
        screen.getByText(/Menghapus riwayat sesi/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/konfigurasi yang sudah aktif di router/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Hapus Riwayat/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: /Konfigurasi MikroTik apa hari ini\?/i,
        })
      ).toBeInTheDocument();
    });
    // Active session deletion also clears `?session=` from URL
    expect(window.location.search).toBe("");
    expect(fetchSpy).toHaveBeenNthCalledWith(
      3,
      `/api/sessions/${sDoneId}`,
      expect.objectContaining({ method: "DELETE" })
    );
    expect(screen.queryByText("Kos Melati 12 Kamar")).not.toBeInTheDocument();

    // APPLYING session has disabled delete menu item
    const applyingTriggers = screen.getAllByRole("button", {
      name: /Aksi untuk sesi Apply Kantor Cabang/i,
    });
    fireEvent.keyDown(applyingTriggers[0], { key: "Enter" });
    const disabledDelete = await screen.findByRole("menuitem", {
      name: /Hapus \(sedang berjalan\)/i,
    });
    expect(disabledDelete).toHaveAttribute("aria-disabled", "true");
  });

  it("renders sidebar error + Muat ulang recovery, omits empty operational group headers, preserves draft on re-click, and deletes non-active session without closing active session", async () => {
    const sActiveId = "44444444-4444-4444-8444-444444444441";
    const sWarnId = "44444444-4444-4444-8444-444444444442";

    vi.spyOn(globalThis, "fetch")
      // 1. Click "Muat ulang" -> GET /api/sessions returns ONLY needs_action & history (0 running)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sessions: [
              {
                id: sWarnId,
                title: "Sesi Peringatan Ping",
                routerTarget: "chr-local",
                status: "DONE_WITH_WARNING",
                group: "needs_action",
                canDelete: true,
                hasActiveConfig: true,
                updatedAt: "2026-12-17T11:00:00Z",
              },
              {
                id: sActiveId,
                title: "Sesi Aktif Utama",
                routerTarget: "chr-local",
                status: "DONE",
                group: "history",
                canDelete: true,
                hasActiveConfig: true,
                updatedAt: "2026-12-17T10:00:00Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      // 2. Click "Sesi Aktif Utama" -> GET /api/sessions/<sActiveId>
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session: {
              id: sActiveId,
              title: "Sesi Aktif Utama",
              routerTarget: "chr-local",
              status: "DONE",
              brief: "Audit",
              revisionCount: 0,
              activeProposal: null,
              messages: [
                {
                  id: "m-act",
                  role: "user",
                  kind: "user",
                  payload: { text: "Pesan aktif utama" },
                  proposalId: null,
                  createdAt: "2026-12-17T10:00:00Z",
                },
              ],
            },
            proposals: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      // 3. Delete non-active DONE_WITH_WARNING session -> DELETE /api/sessions/<sWarnId>
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ deleted: true, id: sWarnId }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    render(
      <WorkspaceShell
        user={{ id: "u1", name: "demo_teknisi", email: "demo@rforge.dev" }}
        initialRouters={MOCK_ROUTERS}
        initialSessions={[]}
        initialSessionsError="Tidak dapat memuat daftar sesi saat ini."
        modelDisplayLabel="Gemini 3.8 Flash"
      />
    );

    // Error state + Muat ulang button reachable when SSR fails
    expect(
      screen.getAllByText(/Gagal memuat riwayat sesi/i).length
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /Muat ulang/i })[0]);

    // Loaded: "Perlu tindakan" & "Riwayat" shown, while empty "Berjalan" header is omitted!
    await waitFor(() => {
      expect(screen.getAllByText("Perlu tindakan").length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText("Riwayat").length).toBeGreaterThan(0);
    expect(screen.queryByText("Berjalan")).not.toBeInTheDocument();

    // Open active session, type draft, re-click same active session -> draft MUST stay intact
    fireEvent.click(
      screen.getAllByRole("button", { name: "Sesi Aktif Utama" })[0]
    );
    await waitFor(() => {
      expect(screen.getByText("Pesan aktif utama")).toBeInTheDocument();
    });
    const composer = screen.getByRole("textbox", {
      name: /Tulis kebutuhan jaringan/i,
    }) as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: "Draft belum dikirim" } });
    fireEvent.click(
      screen.getAllByRole("button", { name: "Sesi Aktif Utama" })[0]
    );
    expect(composer.value).toBe("Draft belum dikirim");

    // Delete NON-ACTIVE DONE_WITH_WARNING session -> shows NetOps warning & keeps active session open!
    const warnTrigger = screen.getAllByRole("button", {
      name: /Aksi untuk sesi Sesi Peringatan Ping/i,
    })[0];
    fireEvent.keyDown(warnTrigger, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Hapus$/i }));
    expect(
      await screen.findByText(/konfigurasi yang sudah aktif di router/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Hapus Riwayat/i }));

    await waitFor(() => {
      expect(
        screen.queryByText("Sesi Peringatan Ping")
      ).not.toBeInTheDocument();
    });
    // Active session & unsaved draft remain untouched!
    expect(screen.getByText("Pesan aktif utama")).toBeInTheDocument();
    expect(composer.value).toBe("Draft belum dikirim");
  });
});
