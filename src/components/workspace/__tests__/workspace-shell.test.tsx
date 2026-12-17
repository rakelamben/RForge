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
});
