import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { resolveAuthRedirect } from "@/lib/auth-guard";
import { DEMO_ACCOUNTS, PRIMARY_DEMO_ACCOUNT } from "@/lib/demo-accounts";
import { cn } from "@/lib/utils";
import { AuthCard } from "@/components/landing/auth-card";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/lib/auth-client", () => ({
  signIn: { email: vi.fn() },
  signUp: { email: vi.fn() },
  signOut: vi.fn(),
}));

describe("Ticket 01: Auth Guard & Foundation", () => {
  it("redirects unauthenticated visitors away from /workspace to /", () => {
    expect(resolveAuthRedirect("/workspace", false)).toBe("/");
    expect(resolveAuthRedirect("/workspace/abc-123", false)).toBe("/");
  });

  it("allows authenticated users into /workspace and keeps public routes open", () => {
    expect(resolveAuthRedirect("/workspace", true)).toBeNull();
    expect(resolveAuthRedirect("/workspace/abc-123", true)).toBeNull();
    expect(resolveAuthRedirect("/", false)).toBeNull();
    expect(resolveAuthRedirect("/", true)).toBeNull();
  });

  it("exposes both pre-seeded demo accounts matching the specification", () => {
    expect(DEMO_ACCOUNTS).toHaveLength(2);
    expect(PRIMARY_DEMO_ACCOUNT.email).toBe("demo@rforge.dev");
    expect(DEMO_ACCOUNTS[1].email).toBe("juri2@rforge.dev");
  });

  it("merges Tailwind classes deterministically via cn()", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("renders AuthCard with 1-click Demo CTA and validates form before submitting", () => {
    render(<AuthCard />);

    expect(
      screen.getByRole("button", { name: /Masuk sebagai Teknisi Demo/i })
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Nama Teknisi/i)).not.toBeInTheDocument();

    // Submitting empty form shows clear Indonesian client validation error
    fireEvent.click(screen.getByRole("button", { name: /^Masuk$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/email yang valid/i);
  });

  it("switches to Daftar tab via Radix Tabs and reveals Nama Teknisi field", () => {
    render(<AuthCard />);

    const daftarTab = screen.getByRole("tab", { name: /Daftar/i });
    fireEvent.mouseDown(daftarTab, { button: 0 });
    fireEvent.click(daftarTab);

    expect(screen.getByLabelText(/Nama Teknisi/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Daftar Akun/i })
    ).toBeInTheDocument();
  });
});
