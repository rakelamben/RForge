import Image from "next/image";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { AuthCard } from "@/components/landing/auth-card";
import { RouterSetupGuideTrigger } from "@/components/landing/router-setup-guide";
import { ThemeToggleButton } from "@/components/theme-toggle-button";

export const dynamic = "force-dynamic";

const WORKFLOW_ITEMS = [
  {
    title: "Inspect router",
    description:
      "Membaca status interface, subnet, dan firewall secara otomatis.",
    image: "/illustrations/wf-1-inspect.png",
    alt: "Ilustrasi inspeksi router MikroTik dan topologi interface",
  },
  {
    title: "Validasi & review",
    description:
      "Memeriksa konflik jaringan dan meminta persetujuan sebelum eksekusi.",
    image: "/illustrations/wf-2-validate.png",
    alt: "Ilustrasi validasi konflik jaringan dan review diff",
  },
  {
    title: "Apply & rollback",
    description:
      "Menerapkan konfigurasi berurutan dan membatalkannya otomatis jika gagal.",
    image: "/illustrations/wf-3-apply.png",
    alt: "Ilustrasi penerapan konfigurasi berurutan dan auto-rollback",
  },
  {
    title: "Verifikasi & BAST",
    description:
      "Menguji koneksi aktif lalu mencetak dokumentasi serah terima.",
    image: "/illustrations/wf-4-verify.png",
    alt: "Ilustrasi pengujian koneksi dan cetak dokumen BAST",
  },
] as const;

// 6 exact FigCraft Frame 1 drafting rail intersection markers (x: 120, 420, 720, 846, 1020, 1320 on 1440px canvas)
const CROSSHAIR_POSITIONS = [
  "left-0",
  "left-1/4",
  "left-1/2",
  "left-[60.5%]",
  "left-3/4",
  "left-full",
] as const;

export default async function LandingPage() {
  const dbReady = isDatabaseConfigured();
  let currentUser: { name: string; email: string } | null = null;

  if (dbReady) {
    try {
      const session = await auth.api.getSession({
        headers: await headers(),
      });
      if (session?.user) {
        currentUser = {
          name: session.user.name,
          email: session.user.email,
        };
      }
    } catch {
      currentUser = null;
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-canvas text-ink">
      {/* Ambient FigCraft Dual Radial Glows */}
      <div
        aria-hidden="true"
        className="landing-glow-warm pointer-events-none absolute top-[10px] right-[-60px] h-[540px] w-[740px] rounded-full"
      />
      <div
        aria-hidden="true"
        className="landing-glow-cool pointer-events-none absolute top-[120px] left-[-100px] h-[420px] w-[600px] rounded-full"
      />

      {/* Top Navbar (68px exact per FigCraft Frame 1) */}
      <header className="relative z-10 border-b border-nav-border bg-surface/92 backdrop-blur-sm">
        <div className="mx-auto flex h-[68px] w-full max-w-[1200px] items-center justify-between gap-3 px-6 xl:px-0">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/rforge-logo.png"
              alt="Logo RForge"
              width={34}
              height={34}
              loading="eager"
              className="shrink-0 rounded-[8px]"
            />
            <span className="text-[20px] font-bold tracking-[-0.025em] text-ink">
              RForge
            </span>
            <span className="hidden h-6 shrink-0 items-center whitespace-nowrap rounded-[6px] border border-hairline bg-subtle px-[9px] font-mono text-xs font-medium text-muted-ink sm:flex">
              RouterOS v7.1+
            </span>
          </div>

          <ThemeToggleButton />
        </div>
      </header>

      {/* Main Drafting Frame (448px upper + 324px workflow = 772px; +68 header +60 footer = 900px exact) */}
      <main className="relative z-10 flex-1">
        {/* Upper Split Hero + Auth Card Row (FigCraft y=68..516 -> 448px) */}
        <section className="border-b border-rail">
          <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 border-x border-rail lg:min-h-[448px] lg:grid-cols-[726fr_474fr]">
            {/* Left: Compact Hero (726px proportional width) */}
            <div className="flex flex-col justify-between px-6 py-7 lg:border-r lg:border-rail lg:px-[28px] lg:py-[24px]">
              <p
                aria-hidden="true"
                className="hidden select-none font-mono text-[10.5px] tracking-wide text-faint-ink/65 lg:block"
              >
                GET /rest/interface?.proplist=.id,name,type &nbsp;&middot;&nbsp;
                SANITIZE wan=&lt;WAN_PUBLIC_IP&gt; &nbsp;&middot;&nbsp; TLS v1.3
              </p>

              <div className="my-auto py-6 lg:py-0">
                <h1 className="max-w-[620px] text-[38px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[44px] lg:text-[50px]">
                  AI Agen untuk
                  <br className="hidden sm:inline" /> Konfigurasi MikroTik.
                </h1>
                <p className="mt-[18px] max-w-[540px] text-[17px] leading-[1.55] text-muted-ink">
                  Tulis kebutuhan jaringan, review diff-nya,
                  <br className="hidden sm:inline" /> dan terapkan dengan
                  auto-rollback.
                </p>
              </div>

              <p
                aria-hidden="true"
                className="hidden select-none font-mono text-[10.5px] tracking-wide text-faint-ink/65 lg:block"
              >
                192.168.10.1/24 &nbsp;&middot;&nbsp; DHCP .10-.250
                &nbsp;&middot;&nbsp; AUTO-ROLLBACK READY
              </p>
            </div>

            {/* Right: Auth Card 3D (474px proportional width) */}
            <div className="flex items-center justify-center border-t border-rail px-6 py-6 lg:border-t-0 lg:px-[27px] lg:py-5">
              <AuthCard
                currentUser={currentUser}
                databaseConfigured={dbReady}
              />
            </div>
          </div>
        </section>

        {/* Bottom 4-Column Horizontal Workflow Row (exact 900px fit including 1px borders) */}
        <section id="alur-kerja" className="bg-surface">
          <div className="relative mx-auto grid w-full max-w-[1200px] grid-cols-1 divide-y divide-rail border-x border-rail sm:grid-cols-2 sm:divide-y-0 lg:min-h-[320px] lg:grid-cols-4">
            {CROSSHAIR_POSITIONS.map((posClass) => (
              <span
                key={posClass}
                aria-hidden="true"
                className={`pointer-events-none absolute -top-[10px] ${posClass} hidden -translate-x-1/2 select-none font-mono text-[14px] leading-none text-faint-ink lg:block`}
              >
                +
              </span>
            ))}

            {WORKFLOW_ITEMS.map((item, idx) => (
              <div
                key={item.title}
                className={`flex flex-col justify-between gap-[10px] px-5 pt-6 pb-[22px] ${
                  idx < WORKFLOW_ITEMS.length - 1
                    ? "lg:border-r lg:border-rail"
                    : ""
                } ${
                  idx % 2 === 0
                    ? "sm:border-r sm:border-rail lg:border-r"
                    : ""
                } ${
                  idx >= 2 ? "sm:border-t sm:border-rail lg:border-t-0" : ""
                }`}
              >
                <div className="space-y-2">
                  <h2 className="text-[15px] font-bold tracking-[-0.015em] text-ink">
                    {item.title}
                  </h2>
                  <p className="min-h-[40px] text-[13px] leading-[1.48] text-muted-ink">
                    {item.description}
                  </p>
                </div>

                <div className="flex h-[172px] w-full items-center justify-center overflow-hidden rounded-[10px] border border-rail bg-illust px-2 py-2.5">
                  <Image
                    src={item.image}
                    alt={item.alt}
                    width={244}
                    height={152}
                    loading="eager"
                    className="max-h-[150px] w-auto object-contain dark:invert dark:contrast-125 dark:opacity-90 dark:mix-blend-screen"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* FooterBar (60px exact per FigCraft Frame 1) */}
      <footer className="relative z-10 border-t border-nav-border bg-surface/92">
        <div className="mx-auto flex min-h-[60px] w-full max-w-[1200px] flex-wrap items-center justify-between gap-3 px-6 py-3 text-xs font-medium xl:px-0">
          <p className="text-muted-ink">
            &copy; 2026 RForge (Router Forge) &middot; Lisensi MIT
          </p>
          <nav
            aria-label="Navigasi footer"
            className="flex flex-wrap items-center gap-6"
          >
            <RouterSetupGuideTrigger />
            <a
              href="#alur-kerja"
              className="text-ink underline-offset-4 transition-colors motion-reduce:transition-none hover:text-forge-primary hover:underline"
            >
              Dokumentasi
            </a>
            <a
              href="https://github.com/rakelamben/RForge"
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink underline-offset-4 transition-colors motion-reduce:transition-none hover:text-forge-primary hover:underline"
            >
              GitHub
            </a>
            <span className="text-muted-ink">Tech League 2026</span>
          </nav>
        </div>
      </footer>
    </div>
  );
}
