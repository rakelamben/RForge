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

    // Primary 3D CTA meets 44px height (h-11) & 14px text (text-sm)
    const sendBtn = screen.getByRole("button", { name: /^Kirim$/i });
    expect(sendBtn.className).toContain("h-11");
    expect(sendBtn.className).toContain("text-sm");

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
});
