# Fase 2 (Dokumen 4/4): UI Design System & UX Blueprint — RForge (Router Forge)

> **Status:** ✅ Final Fase 2 (16 Desember 2026 — Siap untuk Implementasi Next.js & Desain di Figcraft)
> **Dasar:** [01-spec.md](./01-spec.md) · [05a-research-ui-design.md](./05a-research-ui-design.md) · [05b-research-frontend-stack.md](./05b-research-frontend-stack.md) · Prinsip `/ux-principles`

---

## 1. Pernyataan Tugas Antarmuka (*Core Job Statement*)

> **Teknisi jaringan UMKM dan juri Tech League 2026 datang ke RForge untuk mengubah brief bahasa alami menjadi konfigurasi MikroTik RouterOS v7 yang tervalidasi, disetujui secara sadar lewat diff, dan terverifikasi aman; sukses berarti mereka dapat memantau setiap langkah agen secara transparan, mengonfirmasi risiko kritis tanpa salah klik, pulih instan saat gagal, dan mengunduh Handover Pack (BAST) siap cetak dalam hitungan menit.**

---

## 2. Frontend Tech Stack Terkunci

| Kategori                         | Pilihan Final                                                                     | Lisensi          | Aturan Teknis Wajib                                                                                                                                                                                                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core Web**               | Next.js `16.x` (App Router, Turbopack) + React `19.x` + TypeScript `5.x`    | MIT / Apache-2.0 | `proxy.ts` untuk optimistic redirect Better Auth                                                                                                                                                                                                                                                    |
| **Styling & Theme**        | Tailwind CSS v4 (`@theme inline`) + `next-themes`                             | MIT              | *Light-First* (`defaultTheme="light"`) + Dark Toggle; `suppressHydrationWarning` di `<html>`                                                                                                                                                                                                  |
| **UI Primitives**          | `shadcn/ui` (**`--base radix`**, paket tunggal `radix-ui`)            | MIT              | Bebas kustomisasi bevel 3D tanpa melawan CSS library                                                                                                                                                                                                                                                  |
| **Ikon (Zero Custom SVG)** | **`@phosphor-icons/react`**                                               | MIT              | **Dilarang bikin SVG ikon manual.** Wajib impor dari `@phosphor-icons/react/dist/ssr` di Server Components & daftarkan di `experimental.optimizePackageImports` pada `next.config.ts`. Gunakan `weight="bold"` untuk tombol 3D/badge dan `weight="duotone"` untuk kartu fitur/status. |
| **Tipografi**              | **`IBM Plex Sans`** + **`JetBrains Mono`** (`next/font/google`) | SIL OFL-1.1      | `IBM Plex Sans` (UI & heading, angka tabular native); `JetBrains Mono` (`tabular-nums`, wajib untuk IP, CIDR, port, `.id`, bandwidth, durasi)                                                                                                                                                 |
| **Layout & Motion**        | Tailwind CSS Grid/Flex (*collapsible* toggle) + `tw-animate-css`              | MIT              | Tanpa `react-resizable-panels` (aman `@media print`); tanpa `motion`/Framer Motion (transisi 3D murni CSS + `motion-reduce:transition-none`)                                                                                                                                                  |
| **Feedback & Auth**        | `sonner` + `better-auth/react` (`createAuthClient`)                         | MIT              | Toast `< 100ms` untuk copy/lock/reset; state SSE memakai 1 custom hook `useAgentSessionStream` (`useReducer` + `fetch().body.getReader()`)                                                                                                                                                    |
| **Rendering Output**       | Structured React Components (tanpa `react-markdown`)                            | —               | 0 risiko XSS karena output agen adalah JSON Zod terstruktur; ekspor `.md` via Blob serializer murni                                                                                                                                                                                                 |

---

## 3. Design Tokens: Palet 5 Warna Aksen 3D Tactile Forge + Semantik Risiko

### 3.1 Peran 5 Warna Aksen Industrial (`RForge`)

Lima warna palet utama **digunakan khusus sebagai kombinasi aksen 3D tactile / hardware (gaya Factorio / perangkat keras tempa)** — bukan warna latar netral halaman:

| Swatch | Hex                   | Nama Token                | Peran Spesifik di RForge                                                                                                               |
| ------ | --------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 🔥     | **`#FF1E01`** | `--forge-primary`       | **Muka (face) Primary 3D CTA** (dominan, maks 1 per tampilan — *Von Restorff Effect*) & indikator brand aktif                 |
| 🟥     | **`#911100`** | `--forge-primary-depth` | **Bibir bevel 3D bawah** Primary CTA (`4px` solid drop shadow) + **border kiri & teks status `HIGH RISK` / `ERROR`** |
| ⬜     | **`#D8DBDA`** | `--forge-alloy`         | **Muka Secondary 3D Control** (Reset Sandbox, Re-Test, Bootstrap Script, Hide/Show Panel) & *hairline border* Light Mode       |
| ⬛     | **`#515558`** | `--forge-gunmetal`      | **Bibir bevel 3D bawah** Secondary Control + teks sekunder teknis Light Mode                                                     |
| 🖤     | **`#0D0D0D`** | `--forge-obsidian`      | **Teks utama Light Mode**, **bezel/tombol taktis gelap**, dan **kanvas dasar Dark Mode**                             |

### 3.2 Permukaan Netral (Light-First & Dark Mode)

| Token                 | Light Mode (Default) | Dark Mode (Toggle) | `@media print` (BAST PDF) |
| --------------------- | -------------------- | ------------------ | --------------------------- |
| `--bg-canvas`       | `#F8F9FA`          | `#0D0D0D`        | `#FFFFFF`                 |
| `--bg-surface`      | `#FFFFFF`          | `#161719`        | `#FFFFFF`                 |
| `--bg-subtle`       | `#F1F3F4`          | `#1F2124`        | `#F8F9FA`                 |
| `--border-hairline` | `#D8DBDA`          | `#2E3136`        | `#CBD5E1`                 |
| `--text-primary`    | `#0D0D0D`          | `#F4F5F6`        | `#0D0D0D`                 |
| `--text-muted`      | `#515558`          | `#A0A6AC`        | `#334155`                 |

### 3.3 Token Status & Diff (Terpisah Tegas dari CTA `#FF1E01` + Non-Color Cues WCAG 2.2 AA)

| Status / Aksi                                       | Ikon Phosphor (`bold`)                      | Warna Teks / Border                           | Latar Tint                          | Aturan Anti-Salah-Baca                                                                                                                                                         |
| --------------------------------------------------- | --------------------------------------------- | --------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`+ CREATE` / `PASS` / `Online`**      | `PlusCircle` / `CheckCircle`              | `#047857` (Emerald)                         | `#ECFDF5` *(Dark: `#052E16`)* | Selalu disertai simbol `+` atau label `PASS`                                                                                                                               |
| **`~ MODIFY` / `WARNING`**                | `PencilSimple` / `Warning`                | `#B45309` (Amber)                           | `#FFFBEB` *(Dark: `#451A03`)* | Khusus `DONE_WITH_WARNING`, `Double NAT/CGNAT`, dan update singleton `/ip/dns`                                                                                           |
| **`⊘ SKIP (CHR)` / `Offline`**           | `Prohibit` / `WifiSlash`                  | `#515558` (Gunmetal)                        | `#F1F3F4` *(Dark: `#27292D`)* | Menandai langkah WiFi yang otomatis dilewati pada CHR                                                                                                                          |
| **`HIGH RISK` / `FAIL` / `- ROLLBACK`** | `ShieldWarning` / `ArrowCounterClockwise` | **`#911100`** *(Dark: `#FCA5A5`)* | `#FEF2F2` *(Dark: `#3B0A08`)* | **Tidak pernah berupa blok solid `#FF1E01`.** Selalu border kiri `4px solid #911100` + ikon perisai + label teks **`HIGH RISK`** / **`ROLLED BACK`** |

### 3.4 Resep Visual Komponen 3D Tactile (*Machined Keycap Style* — Siap Pakai di FigCraft & Tailwind CSS v4)

Mengadopsi gaya tombol 3D taktil presisi (*soft specular top-rim gradient stroke + dual layered drop shadow*):

- **Primary 3D CTA** *(mis. `Masuk sebagai Teknisi Demo`, `Send`, `Approve & Apply` — maks 1 per layar, Von Restorff)*:
  - **Fill:** Satin vertical gradient `#FF3314` (top) → `#E61B00` (bottom), sudut `rounded-[11px]`, tinggi minimal **`44px–48px`** untuk CTA halaman utama/approval (`Masuk sebagai Teknisi Demo`, `Approve & Apply`), dan **`36px`** (`h-9 rounded-[9px] px-5 text-[13.5px]`) khusus untuk tombol `Kirim` kompak di toolbar `CommandComposer` (sesuai FigCraft Frame 2).
  - **Specular Rim Stroke (Inside `1.5px`):** Linear gradient top `#FFB3A7` (80%) → bottom `#FF1E01` (0%).
  - **Dual Shadows + Inner Highlight:** `box-shadow: 0 3px 6px rgba(145,17,0,0.27), 0 0 0 1px rgba(145,17,0,0.80), inset 0 1px 1px rgba(255,255,255,0.30)`.
  - **Teks:** Putih `#FFFFFF`, `font-bold`, minimal `14px–15px`.
  - **Active/Pressed:** `active:translate-y-[1px]` + reduksi blur shadow `0 1px 2px rgba(145,17,0,0.35)`.
- **Secondary 3D Control** *(mis. `Masuk`, `Mode Gelap`, `Reset`, `Bootstrap`, `Reject`, `Re-Test`)*:
  - **Fill:** `#E3E3E3` (80%) / `#D8DBDA`, sudut `rounded-[10px]–rounded-[11px]`.
  - **Specular Rim Stroke (Inside `1.5px`):** Linear gradient top `#FDFDFD` (100%) → bottom `#F1F1F1` (0%).
  - **Dual Drop Shadows:** `box-shadow: 0 2px 4px rgba(0,0,0,0.10), 0 0 0 1px rgba(0,0,0,0.16)`.
  - **Teks:** `#0D0D0D`, `font-semibold`.
- **Dark Tactical Surface / Active Tab** *(mis. tab `Masuk` aktif)*:
  - **Fill:** `#0D0D0D`, stroke linear gradient top `#515558` → bottom transparan, shadow `0 2px 4px rgba(0,0,0,0.15)`, teks `#FFFFFF`.
- **Reduced Motion:** Semua kelas tekan wajib disertai `motion-reduce:transition-none motion-reduce:active:translate-y-0`.

---

## 4. Aturan Tipografi & Copywriting Mikro (Lugas, Non-Berbunga)

### 4.1 Skala Tipografi

- **Heading Halaman:** `IBM Plex Sans` `24px–32px`, `font-bold`, `tracking-tight`.
- **Judul Panel / Kartu:** `IBM Plex Sans` `14px–16px`, `font-semibold`.
- **Body / Penjelasan Diff:** `IBM Plex Sans` `14px` (`leading-relaxed`), minimum teks UI `12px` (`text-xs`).
- **Data Teknis (WAJIB Monospace + `tabular-nums`):** `JetBrains Mono` `12px–13px` untuk seluruh IP (`192.168.10.1/24`), port (`ether3`, `8291`), nama bridge (`br-penghuni`), bandwidth (`10M/10M`), `.id` (`*5`), dan latency (`14ms`).

### 4.2 Pedoman Bahasa Copywriting (Selektif Bahasa Indonesia + Istilah Teknis Inggris)

Hindari kalimat marketing/berbunga. Tulis **singkat, faktual, langsung ke aksi atau dampak teknis**:

| ❌ Hindari (Berbunga / Terjemahan Kaku)                                                         | ✅ Pakai (Lugas + Istilah Teknis Standar)                                                                                                            |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| *"Mari bangun infrastruktur jaringan impian Anda bersama kecerdasan buatan yang luar biasa!"* | *"Setup MikroTik RouterOS v7 dari brief — dengan validasi kode, diff review, dan auto-rollback."*                                                 |
| *"Membuat jembatan jaringan dan kolam alamat protokol konfigurasi hos dinamis"*               | *"Buat bridge `br-penghuni` di `ether3` dan aktifkan DHCP pool `192.168.10.10-250`."*                                                        |
| *"Peringatan! Terdapat hal yang sangat berbahaya pada dinding api Anda!"*                     | *"`HIGH RISK` · Tambah firewall filter: isolasi subnet tamu `192.168.20.0/24` dari LAN & blokir port manajemen (`8291`, `443`, `22`)."* |
| *"Ups, sepertinya terjadi kendala kecil saat menghubungi internet."*                          | *"`WARNING` · Config router lulus read-back & DHCP aktif, tetapi ping `8.8.8.8` timeout. Jalankan Re-Test atau Rollback Manual."*             |

---

## 5. Information Architecture, Penerapan `/ux-principles` & Wireframe 2 Halaman Utama

### 5.1 Halaman 1 — Public Landing + Split Auth (`/`)

*Tujuan UX (Peak-End, Fitts's Law & `unslop-ui`):* Seluruh pesan produk, alur kerja 4 tahap, dan akses demo tampil utuh dalam **1 layar `1440×900`** tanpa *scroll* dan tanpa dekorasi *AI slop* (nol *eyebrow*, nol pill `Step 1–4`, nol kartu marketing generik). Kanvas terang `#F7F8F8` dipadukan dengan *drafting rail* arsitektural (`120 / 420 / 720 / 1020 / 1320`), titik potong `+`, tekstur monospace teknis ber-kontras rendah, tombol 3D *machined keycap*, serta **4 kolom horizontal** berilustrasi *isometric monochrome line-art* (`design/illustrations/wf-1..4.png`, gunakan `dark:invert` di Dark Mode).

```text
+-------------------------------------------------------------------------------------+
| [RF] RForge  [RouterOS v7.1+]                                    [ Mode Gelap (3D) ]  |
+-------------------------------------------+-----------------------------------------+
| KIRI: HERO RINGKAS (Factory/WorkOS)       | KANAN: AUTH CARD 3D (Better Auth)       |
|                                           |                                         |
| AI Agen untuk                             | [ Masuk ]  [ Daftar ]                   |
| Konfigurasi MikroTik.                     | Email     [ teknisi@contoh.id         ] |
|                                           | Password  [ ••••••••••••              ] |
| Tulis kebutuhan jaringan, review diff-nya,| [ Masuk (Machined Keycap 3D)          ] |
| dan terapkan dengan auto-rollback.        | -------------- atau ------------------- |
|                                           | [ Masuk sebagai Teknisi Demo (#FF1E01)] |
|                                           | Akun demo: demo@rforge.dev / juri2@...  |
+-------------------+-------------------+---+---------------+-------------------------+
| Inspect router    | Validasi & review | Apply & rollback  | Verifikasi & BAST       |
| Membaca status    | Memeriksa konflik | Menerapkan konf.  | Menguji koneksi aktif   |
| interface, subnet | jaringan dan minta| berurutan & batal | lalu mencetak dokumen   |
| & firewall otom.  | persetujuan dulu. | otomatis jika err.| serah terima.           |
| [Isometric Art 1] | [Isometric Art 2] | [Isometric Art 3] | [Isometric Art 4]       |
+-------------------+-------------------+-------------------+-------------------------+
| © 2026 RForge (Router Forge) · Lisensi MIT    Panduan Setup · Dok · GitHub · TL26  |
+-------------------------------------------------------------------------------------+
```

### 5.2 Halaman 2 — Workspace Terpusat ala Antigravity (`/workspace`)

*Penerapan `/ux-principles`:*

- **Jakob's Law & Signal-to-Noise:** Mengadopsi pola *centered agentic workspace* ala Antigravity dengan **Header Bar ramping `48px`** (`[RF] RForge`, toggle Sidebar, Cari sesi | Breadcrumb `<Router> / <Judul Sesi>` + **1 Status Chip Kontekstual** | Badge `RouterOS v7.1+`, toggle Right Artifact Pane) di atas **3 zona yang 2 di antaranya *collapsible***:
  1. **Slim Left Sidebar (`252px`, *Collapsible*):** `+ Sesi Baru` (3D *Machined Keycap*), riwayat sesi Better Auth per user (kosong murni saat belum ada sesi), **Theme Switcher Pill** (`Sun / Moon`), serta baris akun ringkas (avatar + username langsung + ikon `SignOut` tanpa teks sekunder).
  2. **Main Center Canvas (Proses Utama — Tanpa `StepperBar` Linear):**
     - Saat **Empty State:** terpusat optis (pola *Lovable*): Logo → Sapaan 5 kata → **3 chip preset full-pill tepat di bawah sapaan** (otomatis hilang saat percakapan mulai) → **Command Composer + Context Ribbon**.
     - Saat **Sesi Aktif:** alur percakapan kronologis yang jelas hierarkinya (ala Antigravity): **Chat User bubble rata kanan** (`#EAECEF`, rounded `16px`) → **1 baris *collapsible* ringkasan inspeksi & validasi** (`✓ Memeriksa router & validasi · 3 tools · 0 konflik · 597ms ›`) → **Respon teks AI langsung di kanvas tanpa kotak** (memuat temuan Double NAT/CHR, asumsi default, & dampak `HIGH RISK`) → **Kartu Approval murni untuk aksi** (checkbox + Mode Uji Demo + `Tolak` / `Approve & Apply`), dengan **Composer Revisi** *docked* di bawah (`Revisi N/10`, tombol `Revisi` bergaya *secondary*).
  3. **Right Artifact Side-Pane (`500px`, *Collapsible*):** Khusus menampilkan **Artifact** (`Plan & Diff` · `Config Test` · `Handover BAST`). Tertutup default saat *Empty State* / `answer` / `clarify`, otomatis terbuka saat `plan_ready` / `APPLYING` / `DONE`, dan selalu dapat di-*hide/show* manual dari ikon kanan header.
- **Fitts's Law & Hierarki Visual Context Ribbon:** Kontrol router menempel tepat sebagai **Context Ribbon** di atas kotak input, tetapi dengan hierarki visual yang tegas berbeda dari Preset Chips: hanya `Router Selector` (`● CHR VPS Sandbox v7.25.3 ⌄`) yang berbentuk selector pill, didampingi ikon refresh `↻` (*icon-only*), sementara `>_ Script Bootstrap` dan `↺ Reset Sandbox` tampil sebagai *borderless ghost controls* yang tenang dan langsung jelas fungsinya.
- **Occam's Razor (1 Kotak Input Terpadu):** Tidak ada duplikasi kotak *"Brief"* vs *"Revisi"*; 1 composer di bawah melayani brief awal, jawaban klarifikasi, sekaligus revisi *Canonical State* (`Revisi N/10`).
- **Hick's, Miller's & Doherty (< 400ms):** 3 chip preset cepat tampil tepat di bawah sapaan pada *Empty State* (dan otomatis hilang begitu percakapan dimulai); tombol `+` di toolbar composer dicadangkan untuk upload media gambar/PDF (*disabled* / *coming soon* di v1); SSE langsung mengirim *tool calls* real-time; *Model Badge* (bukan dropdown) menampilkan model Gemini aktif (+ tanda bila fallback aktif).

```text
+----------------------------------------------------------------------------------------------------------+
| [RF] RForge  [◧] [🔍] | CHR VPS Sandbox / Kos 12 Kamar [Menunggu persetujuan]  | [RouterOS v7.1+] [◨]   |
+-------------------+---------------------------------------------+----------------------------------------+
| LEFT SIDEBAR 252p | MAIN CENTER CANVAS 688p (Kronologis)        | RIGHT ARTIFACT PANE 500p (Collapsible) |
|                   |                                             | [Plan & Diff] Config Test Handover BAST|
| [+ Sesi Baru (3D)]|                    +----------------------+ |----------------------------------------|
|                   |                    | Setup kos 12 kamar...| | +5 baru · ~1 ubah · 1 dilewati · 2 HR  |
| Riwayat sesi      |                    +----------------------+ |----------------------------------------|
| • Kos 12 Kamar    | ✓ Memeriksa router & validasi (3 tools) ›   | + Buat bridge br-penghuni pada ether3 ⌄|
|   Menunggu perset.|                                             |   /interface/bridge · ether3→br-pengh..|
|                   | Rencana konfigurasi siap ditinjau:          |----------------------------------------|
|                   | • Temuan router: WAN Double NAT, CHR no WiFi| + Isolasi tamu dari LAN [HIGH RISK] ⌃  |
|                   | • Asumsi default: gw .1, DHCP .10-.250, DNS |   /ip/firewall/filter · action=drop    |
|                   | • Dampak 2 HIGH RISK: blokir tamu & port... |   +----------------------------------+ |
|                   |                                             |   | PUT /rest/ip/firewall/filter     | |
|                   | +--- KARTU APPROVAL (Aksi Murni) ---------+ |   | chain: forward · action: drop    | |
|                   | | [✓] Saya memahami risiko 2 HIGH RISK    | |   | Rollback: hapus rule via .id #1  | |
|                   | | [ ] Mode Uji Demo (border putus-putus)  | |   +----------------------------------+ |
|                   | | [ Tolak (3D) ]   [ Approve & Apply (3D) ] |----------------------------------------|
|                   | +-----------------------------------------+ | ⊘ Konfigurasi WiFi tamu (dilewati) CHR |
|                   |                                             |   /interface/wifi · CHR tanpa radio    |
|                   | +-- DOCKED REVISION COMPOSER -------------+ |                                        |
| [ ☀  |  ☾ ]       | | ● CHR VPS v7.25.3 | Revisi 0/10  >_  ↺  | |                                        |
| ───────────────── | | Tulis revisi rencana...                 | |----------------------------------------|
| (TD) demo_teknisi | | [+] Gemini 3.8 Flash          [Revisi]  | | comment=agent:ses-84a2 | Rank 100→10   |
+-------------------+---------------------------------------------+----------------------------------------+
```

### 5.3 Kontrak Perilaku UI/UX (Wajib Dipatuhi di Fase 3 — Next.js)

Aturan perilaku interaksi berikut sudah dikunci bersama pengguna saat review mockup FigCraft dan **wajib menjadi kontrak kode frontend di Fase 3**:

1. **Tidak Ada `StepperBar` Linear:** Jangan merender bar wizard 5 langkah di puncak feed (karena alur agen mendukung loop `clarify` dan `revisi`). Ganti dengan **1 Status Chip Kontekstual** di sebelah kanan Breadcrumb Header:
   - `INSPECTING` → `Memeriksa router...` · `AWAIT_CLARIFY` → `Menunggu klarifikasi` · `PLANNING` → `Menyusun rencana...` / `Merevisi rencana...` · `AWAIT_APPROVAL` → `Menunggu persetujuan` *(amber)* · `APPLYING` → `Menerapkan config...` · `VERIFYING` → `Memverifikasi...` · `DONE` (setup) → **`Terverifikasi`** *(hijau — JANGAN pakai kata `"Selesai"` agar tidak menyesatkan seolah sesi chat ditutup!)* · `DONE_WITH_WARNING` → `Aktif · Peringatan` *(amber)* · `ROLLED_BACK` → `Di-rollback` *(merah `#911100`)* · `DONE` (read-only `answer`) → **chip disembunyikan**.
2. **Pemisahan Visual Jelas di Feed Tengah:**
   - **Pesan User:** Selalu bubble **rata kanan** (`align-right`, `max-width ~78%`, rounded `16px`, latar lembut).
   - **Tool Calls & Validator:** Ringkas dalam **1 baris *collapsible* tanpa kotak kartu** (`✓ Memeriksa router & validasi · N tools · 0 konflik · XXXms ›`); detail per tool muncul hanya jika diklik.
   - **Respon Teks AI:** Render **langsung di atas kanvas tanpa kotak kartu**, berisi temuan router (termasuk peringatan *Double NAT* / *CHR no WiFi*), daftar asumsi default, catatan `unsupportedNotes` (jika > 0), dan penjelasan dampak `HIGH RISK`.
   - **Kartu Approval:** Murni komponen aksi (**tanpa badge header, tanpa kotak penjelasan panjang di dalam checkbox**): 1 baris checkbox konfirmasi *HIGH RISK* (hanya tampil jika `requiresSecondConfirm === true`), 1 baris *Mode Uji Demo* berborder putus-putus, serta tombol `Tolak` (Secondary 3D) dan `Approve & Apply` (Primary 3D `#FF1E01` — satu-satunya CTA merah dominan di layar).
3. **Right Artifact Pane (`Plan & Diff`) Bebas Clutter & Jargon Internal:**
   - Header Artifact cukup **1 baris counter ringkas** (`+N baru · ~N ubah · N dilewati · N high risk`). **Jangan** tampilkan banner kuning WAN permanen atau pill dropdown `Asumsi` / `Di luar cakupan v1 (0)` yang kosong.
   - Daftar diff menggunakan **Unified Structured Diff List** (garis pemisah `1px #ECEEEF`, bukan kartu mengambang terpisah).
   - Subteks tiap baris menampilkan **jalur menu RouterOS v7 asli** (`/interface/bridge`, `/ip/address`, `/ip/dhcp-server`, `/queue/simple`, `/ip/dns`, `/ip/firewall/filter`, `/interface/wifi`) — **bukan** nama intent/tool internal backend (`create_bridge`, `block_mgmt_from_subnet`).
   - Saat baris di-expand (`⌄`), tampilkan: (a) **Endpoint & Payload REST RouterOS v7 persis yang akan dikirim**, (b) khusus `~ MODIFY` tampilkan diff **Sebelum → Sesudah**, dan (c) **1 baris info rencana Rollback**.
4. **Preset Chips vs Tombol `+`:**
   - 3 Preset Quick-Start Chips (`cornerRadius: 999`) tampil tepat di bawah sapaan pada *Empty State* dan **otomatis hilang begitu percakapan dimulai**.
   - Tombol `+` di toolbar Composer dicadangkan untuk upload media gambar/PDF (*muted/disabled* dengan tooltip `"Lampiran media belum didukung di v1"`).
5. **Context Ribbon & Footer Sidebar:**
   - Di *Context Ribbon*, hanya `Router Selector` yang berbentuk selector pill + ikon refresh `↻` (*icon-only*), sedangkan `>_ Script Bootstrap` dan `↺ Reset Sandbox` tampil sebagai *borderless ghost links*.
   - Di bawah Left Sidebar: **Theme Switcher Pill (`Sun / Moon`)** + baris akun **avatar + username langsung + ikon `SignOut`** (tanpa teks sekunder & tanpa tulisan `"Keluar"`).
6. **Left Sidebar — Pengelompokan 3 Grup, Baris Title-Only, & Aksi Hapus Sesi (`⋮`):**
   - **3 Grup Operasional (*Conditional Header* — hanya dirender jika berisi ≥ 1 sesi; saat kosong total tampilkan blok `Belum ada sesi`):**
     - `Berjalan`: `INSPECTING`, `PLANNING`, `APPLYING`, `VERIFYING`.
     - `Perlu tindakan`: `AWAIT_CLARIFY`, `AWAIT_APPROVAL`, `DONE_WITH_WARNING`.
     - `Riwayat`: `DONE`, `ROLLED_BACK`, `REJECTED`, `FAILED`.
   - **Tampilan Baris Sesi:** **Hanya judul sesi (1 baris, *truncate ellipsis*)**, tanpa informasi sekunder di bawah judul dan tanpa kotak border tebal (cukup highlight `#F3F4F5` saat aktif/hover).
   - **Menu Aksi Hover (`⋮` — `DotsThreeVertical`):** Muncul saat hover/aktif pada ujung kanan baris sesi, berisi 2 aksi ringkas v1: **`Ubah nama`** (`PATCH /api/sessions/[id]`) dan **`Hapus`** (`DELETE /api/sessions/[id]`, warna `#911100`).
   - **Guardrail Hapus Sesi NetOps:**
     - Dinonaktifkan (*disabled*) selama sesi berada di state `APPLYING` atau `VERIFYING`.
     - Wajib menampilkan dialog konfirmasi ringkas; jika sesi berstatus `DONE` / `DONE_WITH_WARNING`, dialog menegaskan bahwa **menghapus riwayat sesi tidak menghapus konfigurasi yang sudah aktif di router** (gunakan *Rollback* bila ingin mencabut config).
     - Backend wajib memverifikasi kepemilikan akun Better Auth (`userId === currentUser.id`); bila sesi aktif yang dihapus, UI otomatis kembali ke `/workspace`.
7. **Bebas Jargon Internal Backend di UI & Bahasa Lugas Sehari-hari:**
   - **Sembunyikan kode internal** (`ses-84a2`, `comment="agent:..."`, `Rank 100→10`, ID objek MikroTik `*12, *13`, serta singkatan `UAT PASS`) dari tampilan utama user. Gunakan bahasa lugas: `6 diterapkan · 1 dilewati`, `4 dari 4 pengujian berhasil`, `Pengaturan tersimpan di router`, `Perangkat di jaringan tamu tidak bisa mengakses jaringan penghuni.`
   - **Tab `Config Test`:** Hapus tabel urutan rollback internal (`Rank 100→10`) dari tampilan utama; ganti dengan 4 baris hasil pengujian koneksi + ringkasan 6 pengaturan aktif yang mudah dibaca. Footer cukup berisi **`Uji Ulang`** (Secondary 3D) dan **`Batalkan Konfigurasi (Rollback)`** (teks sekunder/ghost) — tanpa tombol CTA `Buka BAST` karena tab `Laporan BAST` sudah terlihat di atas.
   - **Kartu Pintas di Feed Tengah:** Tanpa secondary text teknis — cukup 1 baris bersih **`Laporan Konfigurasi (BAST)`** + tombol **`Lihat`** / **`Sedang dibuka`**.
8. **Tab `Laporan BAST` Datar di UI & Penempatan Primary CTA `#FF1E01`:**
   - Di antarmuka layar, **`Laporan BAST`** dirender sebagai **halaman laporan UI datar yang seragam dengan tab lainnya** (bukan kotak kertas A4 mengambang) dengan input manual **`Nama Teknisi`** untuk dicetak di PDF, tanpa warna hijau/merah status, dan tanpa kolom tanda tangan penerima.
   - Tombol **`Export .md`** dan **`Export PDF`** memakai gaya **Secondary** (BUKAN Primary CTA merah). Pada state `Terverifikasi`, satu-satunya **Primary CTA 3D `#FF1E01`** berada pada tombol **`Kirim`** di Command Composer.

---

## 6. Katalog 7 Komponen *Reusable* & Pemetaan Ikon `@phosphor-icons/react`

| Komponen | Ikon Phosphor (`bold` / `duotone`) | Fungsi & Perilaku Utama |
|---|---|---|
| **1. `CommandComposer`** *(+ Context Ribbon)* | `HardDrives`, `WifiHigh`, `WifiSlash`, `ArrowsClockwise`, `TerminalWindow`, `Trash`, `Plus`, `Sparkle`, `PaperPlaneRight` | Input terpadu (terpusat optis saat *Empty State*, *docked* di bawah saat aktif): **Context Ribbon** di atasnya (`Router v` status online/offline + refresh, modal **Bootstrap Script**, **Reset Sandbox**), textarea adaptif (brief / klarifikasi / revisi *Canonical State* dengan indikator `Revisi N/10`), tombol `+` (*placeholder* upload gambar/PDF — non-aktif di v1 dengan tooltip), **Model Badge** (read-only, tampilkan status bila *fallback* aktif), dan tombol Primary 3D **`Kirim`**. |
| **2. `ToolCallSummary`** | `MagnifyingGlass`, `Network`, `ShieldCheck`, `Pulse`, `CaretRight` | Baris ringkasan *borderless* & *collapsible* (Radix `Collapsible`) pada feed tengah (`✓ Memeriksa router & validasi · 3 tools · 0 konflik · 597ms ›`); rincian per tool + output ter-sanitasi terbuka saat diklik. |
| **3. `InlineApprovalGate`** | `CheckCircle`, `XCircle`, `ShieldWarning`, `Flask` | Kartu aksi HITL murni di bawah respon teks AI (tanpa badge header & tanpa kotak penjelasan panjang): 1 baris checkbox Konfirmasi Kedua (`HIGH RISK`), 1 baris *Mode Uji Demo* berborder putus-putus, tombol **Tolak** (Secondary 3D), dan Primary 3D CTA **Approve & Apply**. |
| **4. `PlanDiffRow`** *(Right Artifact Tab 1)* | `Plus`, `PencilSimple`, `Prohibit`, `CaretDown`, `Code` | Baris diff dalam **Unified Structured Diff List** (garis pemisah `1px #ECEEEF`): simbol aksi (`+`/`~`/`⊘`), judul manusiawi + tag `HIGH RISK` bila Tier 2, subteks **jalur menu RouterOS v7 asli** (`/interface/bridge`, `/ip/firewall/filter`), serta panel *expandable* berisi **Payload REST persis**, diff *Before → After* (`~ MODIFY`), dan **rencana Rollback**. |
| **5. `ConfigTestPanel`** *(Right Artifact Tab 2)* | `ListChecks`, `CheckCircle`, `Warning`, `ArrowCounterClockwise`, `Play` | Progres live `APPLY` dan 4 hasil pengujian otomatis berbahasa lugas (`Pengaturan tersimpan`, `DHCP`, `DNS`, `Ping`) + ringkasan pengaturan aktif (tanpa jargon `Rank 100→10` atau `.id` internal), serta footer **`Uji Ulang`** & **`Batalkan Konfigurasi (Rollback)`** (plus banner `DONE_WITH_WARNING` bila ping/DNS gagal). |
| **6. `HandoverBastReport`** *(Right Artifact Tab 3)* | `FileText`, `DownloadSimple`, `Printer`, `Table`, `User` | Di layar: laporan UI datar seragam (info perangkat, input manual **`Nama Teknisi`**, tabel Ringkasan Jaringan & IP, Keamanan & Hasil Pengujian dalam bahasa sederhana formal monokrom, serta tombol secondary **`Export .md`** & **`Export PDF`**). Saat `Export PDF` (`@media print`): diformat otomatis ke dokumen resmi A4 bergaya Berita Acara ICONNET ber-header Orange `#FF1E01`. |
| **7. `SessionSidebar`** *(Left Collapsible)* | `SidebarSimple`, `Plus`, `ClockCounterClockwise`, `Sun`, `Moon`, `SignOut`, `UserCircle` | Slim sidebar kiri *collapsible* (ala Antigravity): tombol `+ New Session`, daftar `agent_sessions` milik user Better Auth aktif dengan status pill, serta *Theme Toggle* dan profil/Logout di bagian bawah. |

---

## 7. Matriks Siklus State Interaksi Lengkap (*Full Interaction-State Cycle*)

Sesuai `/ux-principles` Bagian 3, setiap permukaan wajib mendesain seluruh state berikut (tidak hanya *happy path*):

| Permukaan | Empty | Loading / Streaming | Success | Warning / Partial | Error / Recovery | Disabled |
|---|---|---|---|---|---|---|
| **Context Ribbon (`Router v`)** | Minimal `mock` selalu ada | Badge status skeleton *pulse* (`Checking...`) | `● Online · v7.25.3` | `● Online · No WiFi (CHR)` | `○ Offline` (Send diblokir + saran cek VM/VPS) | Terkunci saat sesi sedang `APPLYING` |
| **Command Composer** | Greeting tengah + 3 preset di tombol `+` | Input terkunci, tombol berubah `Inspecting...` | Log 4 read tools muncul di feed tengah | Model badge berubah label jika *fallback* aktif | `429 Rate Limit` / Gemini error (input **tidak dihapus** — *Forgiveness!* + tombol Coba Lagi) | Disabled bila kosong, router offline, atau `revision_count >= 10` |
| **Inline Approval Gate** | Tidak muncul (termasuk saat `answer` read-only) | Skeleton transisi menuju `AWAIT_APPROVAL` | Siap Approve + pintas buka Artifact kanan | — | `409 Router Locked` tampil inline di atas tombol Approve | Tombol **Approve** disabled sampai checkbox `HIGH RISK` dicentang |
| **Right Artifact Pane** | **Collapsed** default saat belum ada artifact | Skeleton 3 kartu sejajar bentuk `PlanDiffCard` / progres live `APPLY` (**tahan refresh** via `GET /api/sessions/[id]`) | Tab 1 Diff → Tab 2 Test Pass → Tab 3 BAST | `unsupportedNotes` (Tab 1) & `DONE_WITH_WARNING` (Tab 2 + **Re-Test** & **Rollback Manual**) | `ROLLED_BACK` menampilkan tabel pembersihan terbalik Rank 100→10 | Tab belum tercapai berstatus disabled |
| **Left Session Sidebar** | *"Belum ada sesi. Pilih preset `+` untuk mulai."* | 4 baris skeleton list | Daftar sesi milik user Better Auth aktif | — | Pesan inline + tombol Muat Ulang | — |

---

## 8. Spesifikasi `@media print` A4 — Format Export PDF Berita Acara (Gaya Referensi ICONNET)

Di layar web (`screen`), Tab **`Laporan BAST`** tampil datar seragam dengan komponen UI aplikasi. Begitu teknisi mengklik **`Export PDF`**, blok khusus `.print-only-bast` (disembunyikan di layar, ditampilkan di `@media print`) otomatis merender dokumen formal A4 yang mengadaptasi struktur standar Berita Acara Instalasi **ICONNET**:

1. **Kop Dokumen Formal:** Logo **RForge** di kiri + judul **`BERITA ACARA KONFIGURASI & AKTIVASI JARINGAN`** di tengah (tanpa warna hijau/merah status).
2. **Blok Metadata 2 Kolom (`key : value` sejajar):**
   - Kiri: `No. Dokumen` (`BAST/YYYY/MM/NNN`), `Perangkat Router`, `Versi RouterOS`
   - Kanan: `Tanggal Konfigurasi`, `Port WAN`, **`Nama Teknisi`** *(diambil dari input manual pada Tab `Laporan BAST`)*
3. **Tabel 1 — Ringkasan Jaringan & Alamat IP:** Header solid **Orange Brand `#FF1E01`** teks putih (`No | Nama Jaringan | Port / Bridge | Gateway | Rentang IP / Batas Kecepatan`), isi hitam-putih formal.
4. **Tabel 2 — Pengaturan Keamanan & Pengujian Koneksi:** Header solid **Orange Brand `#FF1E01`** teks putih, isi bahasa Indonesia lugas hitam-putih formal (tanpa badge warna hijau/merah status).
5. **Footer Formal (Tanpa Kolom Tanda Tangan Penerima):** Hanya menampilkan label **`Nama Teknisi : <isian manual>`** dan catatan kaki kecil `Dokumen dihasilkan oleh RForge · Halaman 1/1`.

```css
@page {
  size: A4 portrait;
  margin: 15mm;
}

@media screen {
  .print-only-bast { display: none !important; }
}

@media print {
  /* Paksa palet kertas putih formal meski layar sedang Dark Mode */
  html, body { background: #FFFFFF !important; color: #0D0D0D !important; }
  /* Sembunyikan seluruh chrome workspace dan tampilan UI datar */
  .no-print { display: none !important; }
  /* Tampilkan dokumen formal Berita Acara A4 penuh */
  .print-only-bast { display: block !important; width: 100% !important; }
  /* Header tabel solid Orange Brand RForge (#FF1E01), isi hitam-putih formal */
  .bast-print-th { background: #FF1E01 !important; color: #FFFFFF !important; }
  table, tr, .bast-section { break-inside: avoid; page-break-inside: avoid; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
```

---

## 9. Audit Checklist `/ux-principles` & Catatan Handoff ke Figcraft

### Verifikasi 11 Poin `/ux-principles`

- [X] **Core Job Statement** dinyatakan dalam 1 kalimat (Bagian 1).
- [X] **Visual Hierarchy:** Feed proses di tengah, Artifact detail di kanan, Primary CTA teratas/terisolasi; detail teknis sekunder dapat di-expand.
- [X] **Chunking & Signal-to-Noise:** Tanpa Top Bar ramai; Right Artifact Pane *collapsed* saat kosong; *tool calls* ringkas di dalam pills.
- [X] **Gestalt Grouping:** Context Ribbon menempel langsung pada Composer (*Proximity & Uniform Connectedness*); `Mode Uji Demo` terpisah border putus-putus (*Common Region*).
- [X] **Bounded Cognitive Load (Hick/Miller/Tesler):** 1 kotak input terpadu, maks 3 preset di `+`, 3 tab artifact, 1–3 klarifikasi; kompleksitas RouterOS diserap backend.
- [X] **Fitts / Jakob / Von Restorff:** Mengikuti mental model Antigravity (*Jakob*); kontrol router dekat tangan (*Fitts*); Primary 3D CTA `#FF1E01` ukuran ≥44px dan maks 1 aktif per tampilan (*Von Restorff*).
- [X] **Doherty & Immediate Feedback:** SSE event <400ms, 3D active press <100ms, toast `sonner`.
- [X] **Full Interaction-State Cycles:** Empty, Loading Skeleton, Success, Warning, Error, Disabled terdefinisi (Bagian 7).
- [X] **Forgiveness & Error Recovery:** Input tidak dihapus saat error; *Ordered Auto-Rollback* + *Manual Rollback* + *Re-Test*.
- [X] **Accessibility Floor (WCAG 2.2 AA):** Kontras AA (teks bold ≥14px pada `#FF1E01`), tidak pernah mengandalkan warna saja (ikon Phosphor + simbol `+`/`~`/`⊘` + teks), touch target ≥44px, navigasi keyboard & `:focus-visible`, `prefers-reduced-motion`, dan Light/Dark toggle.
- [X] **Scalability:** Struktur 3-zona *collapsible* (Left Sidebar + Center Feed + Right Artifact) siap menampung v2 (multi-router bulk, WireGuard, BYOK) tanpa rombak layout.

### Catatan Siap Pakai untuk Figcraft / Figma (Saat Diminta Nanti)

- **Artboard Utama (4 Frame):**
  1. Desktop `1440×900` — **Landing + Split Auth (`/`)**
  2. Desktop `1440×900` — **Workspace Empty State (`/workspace`)** *(Left Sidebar + Centered Greeting + Docked Composer + Right Artifact collapsed)*
  3. Desktop `1440×900` — **Workspace `AWAIT_APPROVAL` (`/workspace`)** *(Left Sidebar + Center Feed dengan Tool Log & Inline Approval Gate + Right Artifact Pane terbuka pada Tab Plan & Diff)*
  4. Desktop `1440×900` & Mobile `390×844` — **Workspace `DONE` (Tab Handover BAST)** + tampilan mobile responsif.
- **Komponen Wajib di Library Figcraft:** 3 varian tombol 3D (`Primary #FF1E01/#911100`, `Secondary #D8DBDA/#515558`, `Tactical #0D0D0D/#515558`), `CommandComposer` (Context Ribbon + Input + `+` Preset + Model Badge + `Send`), `SessionSidebar`, `ToolCallPill`, `InlineApprovalGate`, `PlanDiffCard` (Normal / High Risk / Skipped CHR), `ConfigTestPanel`, dan `HandoverBastSheet`.
