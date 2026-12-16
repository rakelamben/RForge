# Riset Sumber Primer: Frontend Tech Stack — RForge (Router Forge)

> **Status:** 📚 Dokumen Riset Pra-Desain Frontend (Input untuk Persetujuan Stack sebelum `docs/05-ui-design-system.md`)  
> **Tanggal Riset:** 16 Desember 2026  
> **Konteks Produk:** **RForge (Router Forge)** — Aplikasi web Fullstack Next.js App Router + TypeScript dengan estetika **3D Tactile Industrial Forge** (`#D8DBDA`, `#515558`, `#0D0D0D`, `#911100`, `#FF1E01`), tema *Light-First + Dark Toggle*, *Collapsible 2-Panel Agentic Networking Workspace*, SSE *live tool streaming*, halaman Login/Landing Better Auth, dan cetak PDF A4 **BAST Handover Pack**.  
> **Dasar Proyek:** [01-spec.md](./01-spec.md) · [02-system-architecture.md](./02-system-architecture.md) · [03-contracts-and-schemas.md](./03-contracts-and-schemas.md) · [05a-research-ui-design.md](./05a-research-ui-design.md)  
> **Prinsip Riset:** Seluruh versi stabil, kompatibilitas React 19, dan lisensi paket diverifikasi langsung dari dokumentasi resmi, rilis GitHub, dan registri npm (Desember 2026), dengan fokus **kecepatan build 21 hari (tim 3 orang)** dan **anti over-engineering**.

---

## Ringkasan Eksekutif: Rekomendasi Stack Terkunci (TL;DR)

Untuk target *feature freeze* 1 Januari dan submission **5 Januari 2027** (sprint 21 hari, tim 3 orang), stack frontend optimal RForge adalah stack yang **ramping, 100% kompatibel dengan React 19 & Vercel Fluid Compute, bebas *runtime bloat*, dan 100% *open-source permissive* (MIT / ISC / Apache-2.0 / OFL-1.1)**:

| Lapisan | Pilihan Utama (Rekomendasi) | Alternatif Layak | Alasan Singkat (21-Day Verdict) |
|---|---|---|---|
| **Framework & Runtime** | **Next.js `16.x` (`16.5.2`)** + **React `19.x` (`19.3.1`)** + TypeScript | Next.js `15.x` | Turbopack stabil sebagai bundler default (build 2–5× lebih cepat), dukungan native `proxy.ts` bersama Better Auth, siap Vercel Fluid Compute. |
| **Styling & Theming** | **Tailwind CSS v4 (`4.3.5`)** + `@tailwindcss/postcss` + **`next-themes` (`0.4.6`)** | — | CSS-first `@theme inline` + OKLCH + `@custom-variant dark` mendukung *Light-First + Dark Toggle* dan override `@media print` A4 secara bersih. |
| **UI Primitives** | **`shadcn/ui` (`--base radix`)** via paket tunggal **`radix-ui` (`1.8.4`)** | `shadcn/ui --base base` (`@base-ui/react`) | Sejak Feb 2026 `shadcn/ui` memakai paket tunggal `radix-ui` (nol *dependency bloat*). Paling stabil & familiar untuk `Collapsible`, `AlertDialog`, `Sheet`, dan `Dialog`. |
| **Icon Library** *(No hand-rolled SVG)* | **`lucide-react` (`1.92.x`, ISC)** | **`@phosphor-icons/react` (`2.1.x`, MIT)** | Default native `shadcn/ui`, RSC-safe tanpa konfigurasi ekstra, otomatis *tree-shaken* Next.js, cakupan ikon NetOps 100% lengkap (`Router`, `Network`, `Wifi`, `ShieldAlert`, `Terminal`, `RotateCcw`, `Server`, `Cpu`). |
| **2-Panel Collapsible Layout** | **Tailwind CSS Grid/Flex + React Toggle State** | `react-resizable-panels` (`4.13.3`) | Nol risiko *breaking change* API v4, jauh lebih mulus saat responsif 1366px & cetak PDF `@media print` A4 BAST. |
| **Micro-Interactions** | **Pure Tailwind CSS Transitions + `tw-animate-css` (`1.4.0`)** | `motion` (`15.0.2`) | Efek tekan 3D tactile (`active:translate-y-[2px]` + shadow drop) & `motion-reduce:*` jalan 60fps tanpa tambahan 20–35 KB JS. |
| **Toast & Feedback** | **`sonner` (`2.0.8`)** via `shadcn add sonner` | — | Standar resmi `shadcn/ui`, sinkron dengan `next-themes`, ideal untuk status non-blocking (*Copy Bootstrap*, `409 Lock`, *Reset Sandbox*). |
| **Safe Content Rendering** | **Structured React Components** (0 parser Markdown) | `react-markdown` + `remark-gfm` | Seluruh output agen (`answer`/`clarify`/`plan`) & BAST sudah berformat JSON tervalidasi Zod → 0 risiko XSS, 0 dependensi parser. |
| **Client State & SSE** | **`better-auth/react`** + **Custom Hook `useAgentSessionStream`** (`fetch` `ReadableStream` + `useReducer`) | TanStack Query / Zustand | Anti over-engineering: TanStack Query tidak cocok untuk `POST` SSE streaming; 2 endpoint GET sederhana cukup pakai `fetch`/RSC. |
| **Typography (`next/font`)** | **`IBM_Plex_Sans` + `JetBrains_Mono`** *(Opsi A — Industrial Forge)* atau **`Geist` + `Geist_Mono`** *(Opsi B — Precision Dev)* | `Inter` + `JetBrains_Mono` | Keduanya OFL-1.1, self-hosted via `next/font/google`, dan mendukung penuh **`tabular-nums`** (`IBM Plex Sans` bahkan tabular secara *native default*). |

---

## 1. Core Framework, Styling & Kompatibilitas (Desember 2026)

### 1.1 Next.js 16.x vs 15.x + React 19 + Vercel Fluid Compute
Sumber primer: [Next.js 16 Release Blog](https://nextjs.org/blog) · [Next.js Installation & App Router Docs](https://nextjs.org/docs) · [npm `next`](https://www.npmjs.com/package/next) · [npm `react`](https://www.npmjs.com/package/react)

- **Versi Stabil (Desember 2026):** `next@16.5.2` (MIT) berpasangan dengan `react@19.3.1` & `react-dom@19.3.1` (MIT).
- **Keunggulan Next.js 16 dibanding 15.x untuk RForge:**
  1. **Turbopack Stabil sebagai Default Bundler** (baik `next dev` maupun `next build`): kompilasi produksi **2–5× lebih cepat** dan *Fast Refresh* hingga **10× lebih cepat**, ditambah *persistent disk cache* — sangat membantu iterasi cepat tim 3 orang dalam 21 hari.
  2. **Integrasi Penuh React 19.2+ / 19.3:** Mendukung `ref` langsung sebagai prop (tanpa `forwardRef`), `<Activity />`, `useEffectEvent()`, serta dukungan stabil React Compiler.
  3. **Konvensi `proxy.ts` menggantikan `middleware.ts`:** Next.js 16 meresmikan `proxy.ts` (fungsi `export async function proxy(request: NextRequest)`) untuk memperjelas batas jaringan (*network boundary*) sebelum rute dirender.
- **Kompatibilitas Better Auth (`better-auth@1.7.10`, MIT) pada Next.js 16:**
  Sumber primer: [Better Auth — Next.js Integration](https://www.better-auth.com/docs/integrations/next) · [npm `better-auth`](https://www.npmjs.com/package/better-auth)
  - Better Auth telah mendukung penuh Next.js 16 secara resmi:
    - **Server (`lib/auth.ts`):** Pasang plugin `nextCookies()` dari `better-auth/next-js` di urutan terakhir array `plugins` agar sinkronisasi cookie sesi pada Route Handlers & Server Actions bekerja otomatis.
    - **Optimistic Route Guard (`proxy.ts`):** Gunakan `getSessionCookie(request)` dari `better-auth/cookies` di dalam `proxy.ts` untuk redirect instan pengguna yang belum login dari `/workspace` → `/login` tanpa menembak database Neon di tiap navigasi. *(Validasi sesi sesungguhnya tetap dilakukan di Server Component & API Routes via `auth.api.getSession({ headers })` sesuai [03-contracts-and-schemas.md](./03-contracts-and-schemas.md)).*
    - **React Client (`lib/auth-client.ts`):** Gunakan `createAuthClient` dari `better-auth/react` (berbasis Nano Stores internal) untuk `signIn.email`, `signUp.email`, `signOut`, dan hook reaktif `useSession()`.

### 1.2 Tailwind CSS v4 + `next-themes` (Light-First + Dark Toggle)
Sumber primer: [Tailwind CSS v4 — Next.js Guide](https://tailwindcss.com/docs/guides/nextjs) · [Tailwind CSS v4 — Dark Mode (`@custom-variant`)](https://tailwindcss.com/docs/dark-mode) · [GitHub `pacocoursey/next-themes`](https://github.com/pacocoursey/next-themes) · [npm `tailwindcss`](https://www.npmjs.com/package/tailwindcss)

- **Versi Stabil:** `tailwindcss@4.3.5` (MIT) + `@tailwindcss/postcss` (MIT) + `next-themes@0.4.6` (MIT).
- **Arsitektur CSS-First (Tanpa `tailwind.config.js`):**
  - Gunakan `postcss.config.mjs` dengan plugin `"@tailwindcss/postcss": {}` (jalur resmi paling minim isu lintas Webpack/Turbopack & `shadcn/ui` CLI).
  - Di `app/globals.css`, deklarasikan `@import "tailwindcss";`, lalu ikat dark mode ke kelas `.dark` dari `next-themes` memakai direktif resmi v4:
    ```css
    @import "tailwindcss";
    @custom-variant dark (&:where(.dark, .dark *));
    ```
  - Petakan palet aksen industrial RForge (`#D8DBDA`, `#515558`, `#0D0D0D`, `#911100`, `#FF1E01`) serta token semantik diff/risk ke variabel OKLCH di `:root` (Light-First) dan `.dark`, lalu ekspos via `@theme inline { ... }` agar utilitas Tailwind dinamis saat toggle tema aktif.
- **Kompatibilitas `next-themes@0.4.6` dengan React 19 & App Router:**
  - Kompatibel penuh dengan React 19 & Next.js 16 App Router. Bungkus `children` pada `app/layout.tsx` menggunakan Client Component `<ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>` dan tambahkan `suppressHydrationWarning` pada tag `<html>` untuk mencegah *hydration mismatch* dan *flash of wrong theme*.
  - Pada komponen tombol Toggle Tema, gunakan state `mounted` (`useEffect`) sebelum merender ikon Sun/Moon agar SSR dan CSR sinkron 100%.

### 1.3 `shadcn/ui`: Radix UI (Unified Package) vs Base UI
Sumber primer: [shadcn/ui — Tailwind v4 & React 19](https://ui.shadcn.com/docs/tailwind-v4) · [shadcn/ui — CLI `init`](https://ui.shadcn.com/docs/cli) · [shadcn/ui — Changelog (Feb 2026 Unified Radix UI)](https://ui.shadcn.com/docs/changelog) · [npm `radix-ui`](https://www.npmjs.com/package/radix-ui) · [npm `@base-ui/react`](https://www.npmjs.com/package/@base-ui/react)

Per akhir 2026, `shadcn@latest init` mendukung **dua pilihan primitive headless** via flag `-b, --base`:

| Kriteria Evaluasi | **Radix UI (`--base radix`)** | **Base UI (`--base base`)** |
|---|---|---|
| **Paket npm & Lisensi** | **`radix-ui@1.8.4`** (MIT — paket tunggal sejak Feb 2026!) | **`@base-ui/react`** v1.6+ (MIT, dikembangkan tim MUI) |
| **Status di `shadcn/ui` (Des 2026)** | Didukung penuh secara paralel; *battle-tested* di jutaan produksi | Menjadi default baru di `shadcn init` untuk proyek baru, iterasi fitur cepat |
| **Kompatibilitas React 19 & `data-slot`** | Penuh (tanpa `forwardRef`, semua elemen memakai `data-slot`) | Penuh (tanpa `forwardRef`, dukungan render prop & state hooks modern) |
| **Kematangan untuk Sprint 21 Hari** | **Tertinggi:** 100% dokumentasi/contoh RForge (`Collapsible`, `AlertDialog`, `Dialog`, `Sheet`, `Tabs`) dan *muscle memory* developer/AI paling akurat; nol *dependency bloat* karena kini cukup 1 paket `radix-ui`. | Sangat baik, tetapi perbedaan API komposisi (mis. prop `render` vs `asChild` di Radix) bisa menambah waktu penyesuaian kecil bagi tim jika belum terbiasa. |

**Verdict 1:** Kunci **`Next.js 16.x + React 19 + Tailwind CSS v4 + next-themes + shadcn/ui (--base radix)`** dengan paket tunggal **`radix-ui`**. Ini memberi keseimbangan terbaik antara performa modern (Turbopack + Tailwind v4 CSS-first + 1 paket `radix-ui`) dan stabilitas nol-kejutan untuk deadline 5 Januari 2027.

---

## 2. Perbandingan Open-Source Icon Libraries (*Strictly NO Hand-Rolled SVGs*)

Sumber primer: [Lucide Icons Docs & GitHub](https://lucide.dev/guide/packages/lucide-react) · [Phosphor Icons React GitHub](https://github.com/phosphor-icons/react) · [Tabler Icons Docs & npm](https://tabler.io/icons) · [npm `lucide-react`](https://www.npmjs.com/package/lucide-react) · [npm `@phosphor-icons/react`](https://www.npmjs.com/package/@phosphor-icons/react) · [npm `@tabler/icons-react`](https://www.npmjs.com/package/@tabler/icons-react)

Seluruh ikon UI wajib bersumber dari pustaka ikon *open-source* standar (tidak menggambar `<svg>` manual untuk ikon). Berikut evaluasi 3 kandidat terbaik yang kompatibel dengan React 19:

### 2.1 Matriks Perbandingan Lengkap

| Dimensi Evaluasi | **`lucide-react`** | **`@phosphor-icons/react`** | **`@tabler/icons-react`** |
|---|---|---|---|
| **Versi Stabil (Des 2026)** | `~1.92.x` | `~2.1.x` | `~3.55.x` |
| **Lisensi Resmi** | **ISC** *(setara MIT, sangat permisif)* | **MIT** | **MIT** |
| **Jumlah Ikon** | ~1.500+ ikon (24×24 grid) | ~1.512 ikon × **6 weights** (>9.000 varian) | **~6.900+ ikon** (outline & filled, 24×24 grid) |
| **Coverage Ikon NetOps RForge** | ✅ **100% Lengkap:** `Router`, `Network`, `Wifi`, `WifiOff`, `ShieldAlert`, `ShieldCheck`, `Terminal`, `RotateCcw`, `Server`, `Cpu`, `SlidersHorizontal` | ✅ **100% Lengkap:** `Router`, `Graph`/`ShareNetwork`, `WifiHigh`/`WifiSlash`, `ShieldWarning`, `TerminalWindow`, `ArrowCounterClockwise`, `HardDrives`, `Cpu` | ✅ **100% Lengkap:** `IconRouter`, `IconNetwork`, `IconWifi`/`IconWifiOff`, `IconShieldExclamation`, `IconTerminal2`, `IconArrowBackUp`, `IconServer`, `IconCpu` |
| **Kecocokan dengan Tombol 3D Tactile Industrial Forge** | **Sangat Baik** — prop `strokeWidth` fleksibel (`2` default → `2.25` di tombol 3D tactile agar garis terasa "terukir/mantap" di atas warna `#D8DBDA`/`#0D0D0D`/`#FF1E01`). | **Terbaik secara Estetika** — prop `weight="bold"` dan `weight="duotone"` memberi karakter *hardware keycap / industrial switch* yang sangat kental. | **Sangat Baik** — stroke `2px` presisi dengan sudut sedikit lebih teknis/geometris; punya varian `Filled` terpisah. |
| **Kompatibilitas Next.js RSC (App Router)** | ✅ **Native RSC-safe** (tidak memakai `React.createContext`). | ⚠️ **Perlu Perhatian:** Impor root memakai `IconContext` → **gagal di RSC!** Wajib impor dari `@phosphor-icons/react/dist/ssr` di Server Components. | ✅ **Native RSC-safe** (komponen SVG fungsional murni). |
| **Tree-Shaking & Dev HMR Speed** | ✅ Otomatis dioptimasi Next.js (`optimizePackageImports` bawaan); *bundle* per ikon sangat kecil. | ⚠️ Wajib menambah `experimental.optimizePackageImports: ["@phosphor-icons/react"]` di `next.config.ts` agar HMR dev tidak melambat karena 9.000+ ekspor. | ✅ Otomatis dioptimasi Next.js; *tree-shaking* bersih. |
| **Integrasi `shadcn/ui` CLI** | ✅ **Default 100% out-of-the-box** (seluruh komponen shadcn langsung memakai Lucide tanpa ubah apa pun). | Perlu konfigurasi/migrasi ikon shadcn (`shadcn migrate icons`). | Perlu konfigurasi/migrasi ikon shadcn (`shadcn migrate icons`). |

### 2.2 Verdict Icon Library
- **Pilihan Utama (Rekomendasi Default):** **`lucide-react` (ISC)** — untuk sprint 21 hari, ini opsi tercepat, paling bersih di Next.js 16 RSC, zero-config dengan `shadcn/ui`, dan cakupan ikon jaringan/hardware MikroTik-nya sudah 100% lengkap. Untuk menyatu dengan **tombol 3D tactile industrial Forge**, cukup gunakan `strokeWidth={2.25}` pada tombol aksi utama dan `strokeWidth={1.75}` pada metadata sekunder.
- **Pilihan Alternatif (Jika Ingin Karakter Hardware Lebih Kuat):** **`@phosphor-icons/react` (MIT)** — sangat memukau jika tim secara sadar ingin memakai `weight="bold"` pada tombol 3D dan `weight="duotone"` pada *status cards*, asalkan tim disiplin mengaktifkan `optimizePackageImports: ["@phosphor-icons/react"]` dan memakai subpath `/dist/ssr` di Server Components.

---

## 3. Layout, Motion, Feedback & Safe Rendering Primitives

### 3.1 Collapsible 2-Panel Layout: `react-resizable-panels` vs Tailwind CSS Grid/Flex
Sumber primer: [shadcn/ui — Resizable (v4 update)](https://ui.shadcn.com/docs/components/resizable) · [npm `react-resizable-panels`](https://www.npmjs.com/package/react-resizable-panels)

| Kriteria | **Tailwind CSS Grid/Flex + Toggle State** | **`react-resizable-panels` (`4.13.3`, MIT)** |
|---|---|---|
| **Kebutuhan Inti RForge** | Panel kiri bisa di-*collapse* menjadi strip tipis / tersembunyi untuk memperluas Diff & BAST di kanan; responsif di 1366px–1440px. | Menambah fitur *drag-to-resize* bebas dengan handle pemisah antar panel. |
| **Risiko & Kompleksitas (21 Hari)** | **Sangat Rendah (0 dependency):** `grid-cols-[minmax(360px,40%)_1fr]` ↔ `grid-cols-1` pada desktop, otomatis bertumpuk rapi di mobile/tablet. | **Menengah:** `react-resizable-panels` v4 membawa *breaking changes* API (`Group`, `Separator`, prop `orientation`, ukuran string `"40%"`, atribut `aria-orientation`). Selain itu, *inline `flex-basis` style* yang disuntikkan JS sering harus di-override paksa saat **`@media print` A4 BAST** agar panel kanan melebar 100% kertas. |
| **Kualitas UX bagi Juri** | Bersih, deterministik, tombol *Collapse Panel Kiri* 1-klik langsung terlihat jelas (bahkan dapat memakai gaya tombol tactile). | Bagus jika juri suka menarik divider, namun hampir tidak pernah disentuh dalam demo 90 detik–3 menit. |

**Verdict 3.1:** Gunakan **Tailwind CSS Grid/Flex + React Toggle State** (dan simpan preferensi collapse di `localStorage` jika diinginkan). Nol dependensi ekstra, 100% aman untuk `@media print` A4 BAST (`print:block`), dan 0 risiko bug *hydration/resize* di layar laptop juri 1366×768.

### 3.2 Micro-Interactions: Pure Tailwind CSS vs `motion` (`motion/react`)
Sumber primer: [Tailwind CSS v4 — Transitions & `motion-reduce`](https://tailwindcss.com/docs/hover-focus-and-other-states#prefers-reduced-motion) · [npm `tw-animate-css`](https://www.npmjs.com/package/tw-animate-css) · [npm `motion`](https://www.npmjs.com/package/motion)

- **Kebutuhan Gerak RForge:**
  1. **3D Tactile Button Press:** Efek tombol fisik tertekan ke bawah (`active:translate-y-[2px]` + pengurangan ketebalan *bottom solid shadow* dari `4px` ke `1px`, durasi `100ms ease-out`).
  2. **Collapsible Tool-Call Pills & Panel Collapse:** Animasi buka/tutup halus menggunakan utilitas CSS + `tw-animate-css` (`1.4.0`, MIT — pengganti resmi `tailwindcss-animate` di Tailwind v4 + `shadcn/ui`).
  3. **Aksesibilitas `prefers-reduced-motion`:** Langsung dijamin secara deklaratif dengan varian bawaan Tailwind **`motion-reduce:transition-none motion-reduce:transform-none`**.
- **Perbandingan dengan `motion` (`15.0.2`, MIT):**
  - Meskipun `motion/react` sepenuhnya mendukung React 19, menambahkan ~20–35 KB (gzipped) *animation runtime* untuk antarmuka NetOps justru berisiko membuat UI terasa terlalu "playful/bouncy" (bertolak belakang dengan karakter presisi infrastruktur) dan memperlambat waktu build/testing.

**Verdict 3.2:** **Pure Tailwind CSS Transitions + `tw-animate-css` (tanpa `motion`)**. Efek tombol 3D tactile Forge berjalan di GPU compositor dengan latensi 0ms, 0 KB JS ekstra, dan patuh otomatis terhadap `prefers-reduced-motion`.

### 3.3 Notifikasi Toast: `sonner`
Sumber primer: [shadcn/ui — Sonner](https://ui.shadcn.com/docs/components/sonner) · [npm `sonner`](https://www.npmjs.com/package/sonner)

- **`sonner@2.0.8` (MIT)** adalah komponen toast standar resmi `shadcn/ui` (menggantikan komponen `toast` lama yang sudah *deprecated*), mendukung penuh React 19 dan sinkronisasi tema `next-themes`.
- **Peran di RForge:** Umpan balik cepat non-blocking untuk aksi sekunder (*"Skrip Bootstrap RouterOS disalin ke clipboard"*, *"Status 4 router diperbarui"*, *"Sandbox CHR berhasil di-reset"*, atau peringatan HTTP `409 Conflict` saat router sedang terkunci sesi lain). *(Catatan: error kritis sesi & validasi risiko tetap ditampilkan secara persisten di dalam kanvas panel kanan, bukan hanya toast sementara).*

### 3.4 Safe Rendering untuk Teks Agen & BAST: Structured React Components vs `react-markdown`
Sumber primer: [npm `react-markdown`](https://www.npmjs.com/package/react-markdown) · [npm `remark-gfm`](https://www.npmjs.com/package/remark-gfm) · [Kontrak Data RForge](./03-contracts-and-schemas.md)

- **Fakta Arsitektur RForge:** Merujuk [03-contracts-and-schemas.md](./03-contracts-and-schemas.md), **tidak ada satu pun respons inti agen atau BAST yang berbentuk Markdown bebas tak terstruktur**:
  - `answer` → `{ summary, findings[{ severity, title, detail }], recommendations[] }`
  - `clarify` → `{ contextSummary, questions[{ id, question, recommendedDefault }] }`
  - `plan` → `{ summary, assumptions[], unsupportedNotes[], steps[] }`
  - **BAST Handover Pack** → dibangun deterministik dari data sesi (`router_facts`, `plan`, `applied_resources`, `verification`). Fitur **Export Markdown** cukup berupa *pure TypeScript string serializer* (`generateBastMarkdown(session)`) yang memicu download file `.md` — tidak membutuhkan parser Markdown di browser!
- **Keamanan (OWASP LLM02 / XSS):** Merender field teks langsung sebagai *React text children* (`<p>{step.humanSummary}</p>`) secara otomatis di-escape oleh React — **0% risiko injeksi HTML/XSS**, bahkan jika field `comment` dari router mengandung payload berbahaya.

**Verdict 3.4:** Gunakan **Structured React Components murni (tanpa `react-markdown` / `remark-gfm`)**. Lebih cepat dibangun, lebih aman, tipografi tabel BAST terkendali 100% untuk cetak A4, dan memangkas *bundle size*. *(Tambahkan `react-markdown@10.1.0` + `remark-gfm@4.0.1` [keduanya MIT] hanya jika di kemudian hari tim memutuskan ingin mengizinkan markdown bebas di dalam teks `agent_answer`).*

---

## 4. Client State & Data Fetching (SSE + Better Auth + Router Status)

Sumber primer: [Better Auth — React Client (`createAuthClient`)](https://www.better-auth.com/docs/concepts/client) · [MDN — Using Readable Streams (`fetch().body.getReader()`)](https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams) · [npm `@tanstack/react-query`](https://www.npmjs.com/package/@tanstack/react-query) · [npm `zustand`](https://www.npmjs.com/package/zustand)

### 4.1 Peta Kebutuhan State Frontend RForge (Berdasarkan 12 Endpoint di `03-contracts-and-schemas.md`)

1. **Auth State (`/api/auth/[...all]`):** Sudah dikelola reaktif secara *built-in* oleh **`better-auth/react`** (`useSession()`, berbasis Nano Stores internal) — nol *state library* tambahan dibutuhkan.
2. **Active Agent Session & Live SSE Streaming (`POST /api/sessions`, `POST /api/sessions/[id]/reply`, `POST /api/sessions/[id]/approve`):**
   - **Mengapa wajib native `fetch()` + `ReadableStream` (bukan `EventSource`):** Ketiga endpoint SSE RForge memakai metode **`POST`** dengan *JSON request body* (`brief`, `routerTarget`, `secondConfirm`, `simulateFailureLastStep`), sedangkan API browser `EventSource` hanya mendukung `GET`.
   - **Mengapa TanStack Query tidak cocok di sini:** `@tanstack/react-query` (`5.108.7`, MIT) dirancang untuk *request-response caching/polling*, bukan untuk *imperative POST SSE event stream* yang memancarkan 9 jenis event inkremental (`session_created`, `phase_changed`, `tool_call_started`, `tool_call_done`, `self_correction`, `plan_ready`, `step_applied`, `rollback_step`, `session_finished`). Memaksakan TanStack Query di atas SSE justru menambah lapisan sinkronisasi ganda (`queryClient.setQueryData` di tiap chunk SSE) yang rawan *stale state*.
3. **Read Data Ringan (`GET /api/routers`, `GET /api/sessions`, `GET /api/sessions/[id]`):**
   - Hanya 3 endpoint baca sederhana: status daftar router (di-load awal + tombol manual *Refresh Status*), daftar riwayat sesi user di drawer/sidebar (di-refresh saat sesi baru dibuat/selesai), dan pemulihan state 1 sesi jika halaman di-refresh di tengah `APPLYING`.
4. **UI Ephemeral State:** Status collapse panel kiri, router target terpilih, tab aktif panel kanan (`Diff` / `Test` / `BAST`), modal *Bootstrap Script*, dan state checkbox konfirmasi kedua *High Risk* — seluruhnya cukup dikelola oleh `useState` / `useReducer` lokal pada Workspace Shell.

### 4.2 Verdict State Management (Objektif untuk 3 Orang / 21 Hari)
**Verdict 4:** **JANGAN tambahkan `@tanstack/react-query` maupun `zustand` di v1.**

Gunakan pola **Zero-Bloat Native React**:
- **Autentikasi:** `better-auth/react` (`authClient.useSession()`).
- **SSE + State Machine Sesi:** Satu *custom hook* teruji **`useAgentSessionStream`** berbasis **`useReducer`** + native **`fetch().body.getReader()`** + parser frame SSE (`event:` / `data:`) + `AbortController` (untuk pembersihan aman saat pindah sesi/unmount) + pemulihan otomatis lewat `GET /api/sessions/[id]`.
- **Router Status & Riwayat:** *Initial fetch* di Next.js Server Component (diteruskan sebagai `initialRouters` & `initialSessions` props → nol *loading spinner* awal!) + fungsi `fetch()` biasa saat klik *Refresh* atau setelah event `session_finished`.

> *Kapan baru layak menambah TanStack Query atau Zustand?* Hanya pada roadmap v2 jika RForge mendukung *background polling* puluhan router secara paralel, *infinite pagination* ratusan sesi, atau *multi-router bulk editor*.

---

## 5. Tipografi (`next/font`) & Tabel Paket/Lisensi Pitch Deck

### 5.1 Evaluasi Pasangan Font untuk Estetika *3D Tactile Industrial Forge* (`tabular-nums` Wajib)
Sumber primer: [Next.js Font Optimization (`next/font/google`)](https://nextjs.org/docs/app/getting-started/fonts) · [GitHub `IBM/plex`](https://github.com/IBM/plex) · [GitHub `vercel/geist-font`](https://github.com/vercel/geist-font) · [GitHub `rsms/inter`](https://github.com/rsms/inter) · [GitHub `JetBrains/JetBrainsMono`](https://github.com/JetBrains/JetBrainsMono) · [GitHub `floriankarsten/space-grotesk`](https://github.com/floriankarsten/space-grotesk)

Seluruh kandidat di bawah tersedia di `next/font/google` (di-self-host otomatis oleh Next.js tanpa *external network request* saat runtime dan nol *Cumulative Layout Shift*) serta berlisensi **SIL Open Font License 1.1 (`OFL-1.1`)**:

| Pasangan Font (`next/font/google`) | Dukungan `tabular-nums` (`tnum`) | Pembedaan `0`/`O` & `1`/`l` (IP/CIDR/WiFi) | Kecocokan dengan Palet 3D Tactile Industrial Forge | Keterbacaan Prosa ID & Cetak A4 BAST |
|---|---|---|---|---|
| **1. `IBM_Plex_Sans` + `JetBrains_Mono`** *(atau `IBM_Plex_Mono`)* | ✅ **Native Default!** Angka pada `IBM Plex Sans` secara bawaan sudah memiliki lebar tabular seragam (600 unit) bahkan sebelum kelas `tabular-nums` dipasang. | ✅ **Sangat Tinggi** (`JetBrains Mono` memiliki *x-height* besar, nol bertitik, dan pembedaan `1`/`l`/`I` terbaik untuk CIDR & passphrase WiFi). | ⭐ **Paling Selaras:** *Neo-grotesque* industrial dengan aura perangkat keras / instrumen laboratorium teknik — terasa menyatu sempurna dengan warna `#D8DBDA`, `#515558`, `#0D0D0D`, dan aksen Forge `#FF1E01`. | ✅ Sangat tajam dan profesional pada dokumen cetak resmi A4 BAST. |
| **2. `Geist` + `Geist_Mono`** | ✅ Penuh via `tabular-nums` (`tnum`, lebar seragam 600 unit). | ✅ **Sangat Tinggi** (dirancang khusus Vercel untuk konsol developer & tabel teknis). | **Sangat Baik:** Modern, minimalis, sangat presisi (*precision dev tool*); aura sedikit lebih "cloud SaaS" dibanding industrial-hardware. | ✅ Sangat bersih, variabel font penuh di Google Fonts. |
| **3. `Inter` + `JetBrains_Mono`** | ✅ Penuh via `tabular-nums` (`tnum`, lengkap dengan `zero` slashed zero). | ✅ **Sangat Tinggi** (berkat `JetBrains Mono`). | **Baik, tetapi agak generik:** Standar emas SaaS umum, namun kurang memberi diferensiasi visual "Forge/Industrial" saat dibandingkan dengan ratusan aplikasi web lain di lomba. | ✅ Sangat tinggi untuk teks panjang. |
| **4. `Space_Grotesk` + `JetBrains_Mono`** | ⚠️ Didukung pada master `tnum`, tetapi beberapa subset web Google Fonts perlu verifikasi konsistensi fitur OpenType; bentuk angka lebih ekspresif/display. | ✅ Sangat Tinggi (pada `JetBrains Mono`). | **Bagus hanya untuk Heading / Wordmark:** Sangat kuat untuk logo teks `RForge` dan judul hero Login, **kurang ideal** sebagai font body tabel padat & BAST. | ⚠️ Kurang nyaman dibaca pada paragraf Bahasa Indonesia ukuran 12–13px. |

**Verdict 5.1 (Rekomendasi Tipografi):**
- **Opsi #1 (Paling Karakteristik untuk 3D Tactile Industrial Forge):** **`IBM_Plex_Sans`** (UI & BAST, bobot `400, 500, 600, 700`) + **`JetBrains_Mono`** (IP, CIDR, port, interface, tool badge, `.rsc` bootstrap script).
- **Opsi #2 (Paling Ringkas & Ultra-Modern):** **`Geist`** + **`Geist_Mono`** (variable font bawaan Next.js/Vercel).
- *(Opsional jika ingin wordmark/heading lebih "industrial" tanpa mengorbankan keterbacaan tabel: cukup pakai `IBM_Plex_Sans` + `JetBrains_Mono` saja agar hanya memuat 2 keluarga font dan performa Lighthouse tetap maksimal).*

---

### 5.2 Tabel Paket Frontend & Lisensi Terverifikasi (Siap Pakai untuk Pitch Deck Tech League 2026)

Seluruh paket di bawah ini **100% open-source berlisensi permisif**, diverifikasi dari npm & repositori GitHub resmi per Desember 2026 (dapat langsung disalin ke slide *Tech Stack & Open-Source Compliance* Pitch Deck):

| Paket / Aset | Versi Stabil (Des 2026) | Peran di Frontend RForge | Lisensi Resmi | Sumber Primer |
|---|---|---|---|---|
| **`next`** | `16.5.2` | Fullstack React App Router, Turbopack, Route Handlers (SSE), `proxy.ts` | **MIT** | [npmjs.com/package/next](https://www.npmjs.com/package/next) |
| **`react` & `react-dom`** | `19.3.1` | Runtime UI, Server Components & Client Components | **MIT** | [npmjs.com/package/react](https://www.npmjs.com/package/react) |
| **`typescript`** | `5.x` | *End-to-end type safety* kontrak UI ↔ API ↔ Zod | **Apache-2.0** | [npmjs.com/package/typescript](https://www.npmjs.com/package/typescript) |
| **`tailwindcss` & `@tailwindcss/postcss`** | `4.3.5` | *CSS-first design tokens* (OKLCH), utility styling, 3D tactile buttons, `@media print` | **MIT** | [npmjs.com/package/tailwindcss](https://www.npmjs.com/package/tailwindcss) |
| **`radix-ui`** *(via `shadcn/ui`)* | `1.8.4` | Headless WAI-ARIA primitives tunggal (`Dialog`, `AlertDialog`, `Collapsible`, `Sheet`, `Tabs`, `Checkbox`, `Select`) | **MIT** | [npmjs.com/package/radix-ui](https://www.npmjs.com/package/radix-ui) |
| **`class-variance-authority`** | `0.7.1` | Varian komponen `shadcn/ui` (tombol 3D tactile, badge risk/diff) | **Apache-2.0** | [npmjs.com/package/class-variance-authority](https://www.npmjs.com/package/class-variance-authority) |
| **`clsx`** | `2.1.1` | Penggabungan kelas CSS kondisional | **MIT** | [npmjs.com/package/clsx](https://www.npmjs.com/package/clsx) |
| **`tailwind-merge`** | `3.7.3` | Resolusi konflik kelas Tailwind CSS v4 (pendamping `cn()`) | **MIT** | [npmjs.com/package/tailwind-merge](https://www.npmjs.com/package/tailwind-merge) |
| **`tw-animate-css`** | `1.4.0` | Animasi CSS ringan Tailwind v4 untuk komponen `shadcn/ui` | **MIT** | [npmjs.com/package/tw-animate-css](https://www.npmjs.com/package/tw-animate-css) |
| **`next-themes`** | `0.4.6` | Manajemen tema *Light-First + Dark Toggle* tanpa *flash* (App Router) | **MIT** | [npmjs.com/package/next-themes](https://www.npmjs.com/package/next-themes) |
| **`lucide-react`** | `1.92.x` | Pustaka ikon vektor NetOps & UI (*zero hand-rolled SVG*) | **ISC** | [npmjs.com/package/lucide-react](https://www.npmjs.com/package/lucide-react) |
| **`sonner`** | `2.0.8` | Notifikasi toast aksesibel & sinkron tema (`shadcn/ui` standard) | **MIT** | [npmjs.com/package/sonner](https://www.npmjs.com/package/sonner) |
| **`better-auth`** (`better-auth/react`) | `1.7.10` | Autentikasi fullstack (Register, Login, 1-Klik Demo, `useSession`, `proxy.ts`) | **MIT** | [npmjs.com/package/better-auth](https://www.npmjs.com/package/better-auth) |
| **`zod`** | `4.6.7` | Validasi skema bersama Frontend ↔ Backend ↔ LLM Structured Output | **MIT** | [npmjs.com/package/zod](https://www.npmjs.com/package/zod) |
| **`IBM Plex Sans` + `JetBrains Mono`** *(atau `Geist` + `Geist Mono`)* | via `next/font/google` | Tipografi UI & monospace jaringan (`tabular-nums`, self-hosted) | **SIL OFL-1.1** | [github.com/IBM/plex](https://github.com/IBM/plex) · [github.com/JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono) |

*(Paket opsional yang **sengaja tidak dipasang** demi kesederhanaan 21 hari: `@tanstack/react-query` [MIT], `zustand` [MIT], `motion` [MIT], `react-resizable-panels` [MIT], `react-markdown` [MIT]. Jika kelak diperlukan, seluruhnya juga berlisensi MIT).*

---

## 6. Keputusan Singkat Sebelum Menulis `docs/05-ui-design-system.md`

Hanya tersisa **3 preferensi final** yang perlu dikonfirmasi pengguna sebelum mengunci Design System:
1. **Pasangan Font Utama:** Pilih **`IBM Plex Sans` + `JetBrains Mono`** *(industrial hardware, native tabular numbers)* atau **`Geist` + `Geist Mono`** *(precision developer console)*?
2. **Icon Library:** Pilih **`lucide-react`** *(ISC — default `shadcn/ui`, tercepat & 0 konfigurasi)* atau **`@phosphor-icons/react`** *(MIT — dukungan `bold`/`duotone` untuk tombol 3D, perlu `/dist/ssr` di RSC)*?
3. **2-Panel Layout:** Pilih **Tailwind CSS Grid/Flex + Tombol Collapse** *(rekomendasi, 0 dependency, 100% aman untuk cetak A4 BAST)* atau tetap ingin *drag-to-resize* dengan **`react-resizable-panels` v4**?

---

## Daftar Sumber Primer

1. **Next.js Official Docs & Next.js 16 Release:** [nextjs.org/docs](https://nextjs.org/docs) · [nextjs.org/blog](https://nextjs.org/blog) · [npmjs.com/package/next](https://www.npmjs.com/package/next)
2. **React 19 Official Package:** [npmjs.com/package/react](https://www.npmjs.com/package/react)
3. **Tailwind CSS v4 (Next.js, Dark Mode `@custom-variant`, `prefers-reduced-motion`):** [tailwindcss.com/docs/guides/nextjs](https://tailwindcss.com/docs/guides/nextjs) · [tailwindcss.com/docs/dark-mode](https://tailwindcss.com/docs/dark-mode) · [npmjs.com/package/tailwindcss](https://www.npmjs.com/package/tailwindcss)
4. **shadcn/ui (Tailwind v4, CLI, Unified `radix-ui` Changelog, Resizable v4, Sonner):** [ui.shadcn.com/docs/tailwind-v4](https://ui.shadcn.com/docs/tailwind-v4) · [ui.shadcn.com/docs/cli](https://ui.shadcn.com/docs/cli) · [ui.shadcn.com/docs/changelog](https://ui.shadcn.com/docs/changelog) · [ui.shadcn.com/docs/components/resizable](https://ui.shadcn.com/docs/components/resizable) · [ui.shadcn.com/docs/components/sonner](https://ui.shadcn.com/docs/components/sonner)
5. **Radix UI & Base UI Packages:** [npmjs.com/package/radix-ui](https://www.npmjs.com/package/radix-ui) · [npmjs.com/package/@base-ui/react](https://www.npmjs.com/package/@base-ui/react)
6. **Better Auth (Next.js 16 `proxy.ts`, `nextCookies`, `createAuthClient`):** [better-auth.com/docs/integrations/next](https://www.better-auth.com/docs/integrations/next) · [better-auth.com/docs/concepts/client](https://www.better-auth.com/docs/concepts/client) · [npmjs.com/package/better-auth](https://www.npmjs.com/package/better-auth)
7. **`next-themes`:** [github.com/pacocoursey/next-themes](https://github.com/pacocoursey/next-themes) · [npmjs.com/package/next-themes](https://www.npmjs.com/package/next-themes)
8. **Open-Source Icon Libraries:** [lucide.dev/guide/packages/lucide-react](https://lucide.dev/guide/packages/lucide-react) · [github.com/phosphor-icons/react](https://github.com/phosphor-icons/react) · [tabler.io/icons](https://tabler.io/icons)
9. **UI Utility, Motion, Toast & Markdown Packages:** [npmjs.com/package/sonner](https://www.npmjs.com/package/sonner) · [npmjs.com/package/tw-animate-css](https://www.npmjs.com/package/tw-animate-css) · [npmjs.com/package/motion](https://www.npmjs.com/package/motion) · [npmjs.com/package/react-resizable-panels](https://www.npmjs.com/package/react-resizable-panels) · [npmjs.com/package/react-markdown](https://www.npmjs.com/package/react-markdown) · [npmjs.com/package/remark-gfm](https://www.npmjs.com/package/remark-gfm)
10. **State & Streams:** [MDN Readable Streams](https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams) · [npmjs.com/package/@tanstack/react-query](https://www.npmjs.com/package/@tanstack/react-query) · [npmjs.com/package/zustand](https://www.npmjs.com/package/zustand)
11. **Open-Source Typefaces (`next/font/google`, `OFL-1.1`):** [nextjs.org/docs/app/getting-started/fonts](https://nextjs.org/docs/app/getting-started/fonts) · [github.com/IBM/plex](https://github.com/IBM/plex) · [github.com/vercel/geist-font](https://github.com/vercel/geist-font) · [github.com/JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono) · [github.com/rsms/inter](https://github.com/rsms/inter) · [github.com/floriankarsten/space-grotesk](https://github.com/floriankarsten/space-grotesk)
