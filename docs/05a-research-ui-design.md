# Riset Sumber Primer: UI Design, Agentic Workspace & Design System — RForge (Router Forge)

> **Status:** 📚 Dokumen Riset Pra-Desain UI (Input untuk `/grill-me` UI & Design System)  
> **Tanggal Riset:** 16 Desember 2026  
> **Konteks Produk:** **RForge (Router Forge)** — Agentic AI Setup MikroTik RouterOS v7 dengan alur `Inspect → Plan → Diff → HITL Approval → Apply → Verify/Rollback → BAST Handover Pack`  
> **Dasar Proyek:** [01-spec.md](./01-spec.md) · [03-contracts-and-schemas.md](./03-contracts-and-schemas.md) · [04-agent-safety-and-eval.md](./04-agent-safety-and-eval.md)  
> **Stack UI Terkunci:** Next.js (App Router) + TypeScript + Tailwind CSS v4 + `shadcn/ui` (Radix UI Primitives) + `@media print` A4 PDF Export  
> **Prinsip Riset:** Seluruh patokan UI/UX dan fondasi *design system* merujuk pada sumber primer resmi (dokumentasi vendor, sistem desain pihak pertama, dan standar W3C WCAG 2.2 AA).

---

## Ringkasan Eksekutif: 5 Pilar Bahasa Visual RForge

RForge melayani **dua audiens sekaligus** pada momen penjurian dan penggunaan lapangan: (1) **teknisi jaringan MikroTik** yang sangat skeptis terhadap AI karena risiko *lockout*, dan (2) **juri kompetisi non-spesialis jaringan** yang menilai kejelasan produk, keamanan, dan kematangan *software engineering* dalam < 3 menit. Dari studi lintas 14 sumber primer di bawah, ada 5 prinsip non-negosiasi untuk UI RForge:

1. **Estetika *Precision Infrastructure*, Bukan *"AI Purple-Gradient Slop"*:** Produk infrastruktur tepercaya (WinBox 4, Cloudflare, UniFi, HashiCorp HCP Terraform, Linear, Vercel Geist) menggunakan permukaan netral datar dengan *hairline border* 1px, kepadatan tabular rapi, font *monospace* untuk IP/CIDR/port, dan **warna kromatik murni sebagai sinyal status/risiko** — bukan gradasi ungu neon, *glow* dekoratif, atau ikon *sparkle* berlebihan yang menurunkan kredibilitas di mata teknisi jaringan.
2. **Pemisahan Tegas *Stream* vs *Artifact* (2-Panel Workspace):** Mengikuti pola **Anthropic Claude Artifacts** dan **Cursor**, panel kiri fokus pada kendali sesi, *brief*, status fase, dan *collapsible tool-call timeline*, sedangkan panel kanan menjadi kanvas artefak kontekstual (*Health Audit* → *Plan & Diff Review* → *Live Apply & Config Test* → *BAST Handover Pack*). Ini menghilangkan *scrolling wall* JSON mentah di dalam kolom chat sempit.
3. **Structured Diff & Dual-Layer Explanation:** Menggabungkan **HCP Terraform Structured Run Output** (`+ create`, `~ modify`, `⊘ skip`, `- rollback`) dengan **GitHub Primer Accessibility** (simbol + ikon + label teks, tidak pernah mengandalkan warna saja) dan penjelasan Bahasa Indonesia awam (`humanSummary`) berdampingan dengan parameter teknis *monospace* (`192.168.10.1/24`, `ether3`, `10M/10M`).
4. **Tiered Risk HITL Tanpa *Alert Fatigue*:** Mengikuti **Google PAIR (*Calibrated Trust*)**, **Microsoft HAX (`G1`, `G8`–`G11`)**, dan **Vercel AI Elements (`Confirmation`)**, langkah Tier 1 (*Normal*) cukup 1 klik *Approve*, sedangkan langkah Tier 2 (*High Risk* seperti firewall isolasi & NAT masquerade) memiliki eskalasi visual yang jelas dan **konfirmasi kedua eksplisit** (selaras dengan validasi keras `secondConfirm === true` di backend).
5. **Satu Sistem Token OKLCH + Print-Safe A4 BAST:** Menggunakan token semantik **OKLCH** di Tailwind v4 (`@theme` + `shadcn/ui`) dan aturan **CSS Paged Media (`@page` A4 + `@media print`)** yang selalu memaksa mode kertas terang (*light paper*), menyembunyikan *chrome* navigasi, serta mencegah tabel terpotong (`break-inside: avoid`) saat mencetak **BAST Handover Pack** ke PDF.

---

## 1. Benchmark UI NetOps, Infrastruktur & Plan/Diff

### 1.1 Juniper Mist / Marvis Actions — Model Kepercayaan AIOps & Verifikasi Pasca-Aksi
Sumber primer: [Juniper Mist — Marvis Actions Documentation](https://www.mist.com/documentation/marvis-actions/) · [Juniper Networks — Marvis VNA](https://www.juniper.net/us/en/products/cloud-services/marvis-virtual-network-assistant.html)

Juniper Mist adalah salah satu benchmark industri paling matang dalam menjembatani AI dengan operasional jaringan produksi. Pola UX kuncinya:
- **Pemisahan Tegas *Driver-Assist* (HITL) vs *Self-Driving*:** Marvis membedakan aksi yang cukup direkomendasikan dan butuh persetujuan manusia (*Driver-Assist*) dari aksi rutin yang boleh berjalan otonom berdasarkan batas kebijakan (*policy-based boundaries*). RForge v1 secara sadar memosisikan seluruh aksi mutasi (Tier 1 & Tier 2) di mode *Driver-Assist* penuh, sementara hanya aksi *read-only* (Tier 0) yang berjalan otomatis.
- **Kategorisasi Temuan Berbasis Dampak & Akar Masalah (*Root Cause Card*):** Pada *Marvis Actions Dashboard*, setiap temuan tidak dilempar sebagai paragraf panjang, melainkan dikelompokkan berdasarkan domain (Layer 1, Connectivity, Switch, WAN Edge) dengan **cakupan terdampak**, **akar masalah**, dan **rekomendasi remediasi** konkret. Pola ini langsung cocok untuk output `answer` (mode *Health Check / Audit Kesehatan Router*) di RForge yang memiliki `findings[{ severity, title, detail }]` dan `recommendations[]`.
- **Verifikasi Pasca-Remediasi & Jejak Audit Bertimestamp:** Marvis tidak berhenti saat perintah dikirim; ia memvalidasi ulang telemetri untuk membuktikan anomali benar-benar hilang, lalu menyimpan *audit history* (apa yang dijalankan, siapa yang menyetujui, dan bukti hasil verifikasi). Ini memvalidasi langsung fase `VERIFY` + tabel `audit_logs` + laporan UAT di BAST milik RForge.

### 1.2 MikroTik WinBox 4, Ubiquiti UniFi & Cloudflare — Bahasa Visual yang Dipercaya Teknisi Jaringan
Sumber primer: [MikroTik Documentation — WinBox 4](https://help.mikrotik.com/docs/spaces/WIN/pages/328155/WinBox) · [Ubiquiti UniFi Network](https://ui.com/us/en/cloud-gateways) · [Cloudflare Design / Dashboard Patterns](https://cloudflare.design/)

Bagaimana tampilan UI langsung terasa *"dibuat untuk engineer jaringan betulan"* dan bukan template SaaS generik?

| Referensi Produk | Pola Visual Kunci | Pelajaran Langsung untuk RForge |
|---|---|---|
| **MikroTik WinBox 4** | Transisi dari 3D bevel lawas ke **flat design system** modern, permukaan abu-abu netral/dingin, dukungan native **Dark Mode**, kepadatan baris tabel tinggi, serta pemakaian *expandable sections* agar form panjang tetap terstruktur. | Pertahankan *hairline border* 1px dan kepadatan informatif yang akrab bagi pengguna WinBox, namun tingkatkan jauh keterbacaannya dengan hierarki tipografi modern dan bahasa awam pendamping. |
| **Ubiquiti UniFi Network** | Konsol pemantauan bersih (mendukung *light* & *dark*) dengan **status dots melingkar kecil** (hijau = sehat/online, amber = peringatan/warning, merah = offline/kritis) di daftar perangkat, disertai *metadata* perangkat (versi OS, model board) yang langsung terlihat tanpa klik tambahan. | Pada **Router Target Selector** RForge (`CHR Sandbox`, `CHR Local`, `hAP Fisik`, `Mock`), gunakan indikator titik status *live* + label teks (`Online · v7.25.3`, `Offline`, `Terkunci`) dan badge kapabilitas perangkat (`No WiFi` pada CHR vs `WiFi Ready` pada hAP). |
| **Cloudflare Dashboard** | Disiplin kontras tinggi, permukaan kanvas monokrom yang tenang, **1 warna aksen fungsional yang tegas** untuk CTA primer, *border radius* rapat/tajam (tidak terlalu membulat/kartunis), dan penggunaan **monospace** konsisten untuk rute, CIDR, token, serta log. | Hindari *AI purple-gradient slop* (latar ungu-biru gelap, *neon glow*, animasi *shimmer* murahan). Gunakan palet netral presisi dengan aksen terukur dan *monospace* untuk seluruh primitif jaringan. |

### 1.3 HashiCorp HCP Terraform (Helios Design System) & GitHub Primer Diff — Standar Emas *Plan → Diff → Apply*
Sumber primer: [HashiCorp Helios Design System](https://helios.hashicorp.design/) · [HCP Terraform — Structured Run Output & Run UI](https://developer.hashicorp.com/terraform/cloud-docs/run/ui) · [GitHub Primer Design System — Color & Accessibility](https://primer.style/foundations/color)

Alur inti RForge (`PLAN → DIFF → APPROVE → APPLY`) secara konseptual identik dengan **Terraform Plan & Apply** dan **GitHub PR Diff**:

1. **Structured Run Output (HCP Terraform):**
   - HashiCorp mengganti log terminal mentah dengan **object-based structured rows** yang bisa diperluas (*expandable*). Operator langsung melihat *summary bar* jumlah perubahan sebelum membaca detail.
   - Simbol siklus hidup yang sudah menjadi standar industri DevOps/Infra:
     - **`+` Create** (hijau semantik) — untuk intent baru (`create_bridge`, `add_ip_address`, `setup_dhcp_server`, `add_simple_queue`, `add_nat_masquerade`, `isolate_subnet`, `block_mgmt_from_subnet`).
     - **`~` Modify** (amber/biru semantik) — untuk objek *singleton/existing* yang di-snapshot & diubah (`set_dns_servers`, radio master `configure_wifi`).
     - **`⊘` Skip** (netral/muted) — khusus RForge saat `configure_wifi` otomatis dilewati pada CHR (`willSkip: true`, alasan transparan *"CHR tidak memiliki hardware radio WiFi"*).
     - **`-` Delete / Rollback** (merah semantik) — saat *Ordered Auto-Rollback* atau *Manual Rollback* menghapus objek `agent:<id>` dalam urutan Rank 100 → 10.
   - Tombol gerbang persetujuan HCP Terraform menggunakan kontras label tegas: **"Confirm & Apply"** vs **"Discard Plan"** — langsung diterjemahkan ke RForge sebagai **"Setujui & Terapkan (Approve & Apply)"** vs **"Tolak Rencana (Reject)"**.
   - Saat fase `APPLY` berlangsung, setiap baris langkah berubah status secara *real-time* (SSE `step_applied`: *pending → running → applied / skipped / failed*) tanpa memaksa pengguna menatap aliran *raw log* JSON.

2. **Semantic Diff Tokens & Non-Color Cues (GitHub Primer):**
   - Primer memisahkan **Base Tokens** (skala warna mentah) dari **Functional/Semantic Tokens** (`--bgColor-success-muted`, `--fgColor-success`, `--borderColor-danger-emphasis`, dll.) agar diff tetap terbaca sempurna di Light, Dark, maupun High Contrast.
   - **Aturan Emas Primer (WCAG 1.4.1):** Warna diff **tidak pernah berdiri sendiri**. Setiap baris perubahan wajib menggabungkan **tiga penanda sekaligus**: (a) rona latar/border tipis, (b) simbol prefiks atau ikon (`+`, `~`, `⊘`, `-`, ikon *shield/alert*), dan (c) teks label eksplisit (`CREATE`, `MODIFY`, `SKIP`, `HIGH RISK`).

---

## 2. Pola Modern Agentic AI Workspace & HITL UI

### 2.1 Ergonomi 2-Panel Split Workspace (Claude Artifacts, Cursor & Linear)
Sumber primer: [Anthropic — Introducing Claude 3.5 Sonnet & Artifacts](https://www.anthropic.com/news/claude-3-5-sonnet) · [Linear — How We Redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui)

- **Pola *Conversation + Live Workbench* (Claude Artifacts & Cursor):**
  - **Panel Kiri (~36%–42% lebar desktop, min ~360px):** Area interaksi berurutan (*temporal stream*) — pemilihan router target + status live, 3 *preset brief* cepat (tampil rapi saat sesi kosong/baru), input brief / jawaban klarifikasi, *phase stepper* ringkas (`Inspect → Plan → Approve → Apply → Verify`), dan **timeline tool-call** yang terus hidup via SSE.
  - **Panel Kanan (~58%–64% lebar desktop):** Area **artefak kanonik (*spatial workbench*)** yang stabil dan mudah dipindai tanpa ikut tergulung oleh riwayat pesan. Pada RForge, panel kanan bertransformasi sesuai state `agent_sessions.status`:
    1. `CREATED` / Empty → *Router Snapshot & Quick Onboarding* (ringkasan profil router terpilih + akses 1-klik *Bootstrap Script Generator*).
    2. `DONE` (jalur `answer`) → *Health Audit / Answer Card* (ringkasan, daftar `findings` ber-severity, dan `recommendations`).
    3. `AWAIT_CLARIFY` → *Router Facts Summary* (fakta hasil `INSPECT` yang sudah dibaca, membuktikan *Read Before Ask*) sementara form pertanyaan klarifikasi + tombol rekomendasi default muncul interaktif di panel kiri/kanan.
    4. `AWAIT_APPROVAL` → *Plan & Diff Review* lengkap dengan kotak **"Asumsi yang Dipakai"**, banner **"Di Luar Cakupan v1"** (jika `unsupportedNotes` terisi), kartu/daftar langkah bertingkat risiko, input **Revisi Canonical State** (*"Ubah limit jadi 15M..."* lengkap dengan counter `Revisi 1/10`), dan **Approval Gate Bar** (*Approve* + *2nd Confirm* bila *High Risk* + *Reject* + toggle terpisah simulasi gagal rollback).
    5. `APPLYING` / `VERIFYING` / `ROLLING_BACK` → *Live Execution & Config Test Timeline* (progres per langkah + hasil *read-back* + log *Ordered Rollback* Rank 100 → 10 jika gagal).
    6. `DONE` / `DONE_WITH_WARNING` → *Config Test Report* + **Handover Pack / BAST** siap *Export Markdown* & *Print to PDF*.
- **Pelajaran Presisi dari Linear:** Linear menunjukkan bahwa rasa "cepat dan profesional" lahir dari kontras permukaan bertingkat tipis (bukan *drop shadow* berat), tipografi rapat yang konsisten, *keyboard-friendly ergonomics*, dan komputasi warna perseptual (**LCH/OKLCH**) sehingga batas antar panel dan teks sekunder tidak pernah terlihat "kotor" atau kabur.

### 2.2 Tool-Call Transparency — Menghindari *Raw JSON Walls*
Sumber primer: [Vercel AI SDK — AI Elements (`Tool`, `Plan`, `Chain of Thought`, `Task`)](https://ai-sdk.dev/elements) · [Radix UI — Collapsible Primitive (WAI-ARIA Disclosure)](https://www.radix-ui.com/primitives/docs/components/collapsible)

Menampilkan JSON mentah RouterOS secara terbuka di panel kiri akan membanjiri layar dan membingungkan juri non-jaringan; sebaliknya, menyembunyikan proses `INSPECT` di balik *spinner* *"Sedang berpikir..."* membuat juri tidak bisa melihat kecerdasan *selective tool calling* agen.

Solusi standar industri (mengadopsi komponen `Tool` & `Chain of Thought` dari Vercel AI Elements di atas Radix `Collapsible`):
- **Default Tertutup (*Collapsed Pill/Row*):** Setiap pemanggilan dari 4 *grouped tools* (`get_topology`, `get_ip_and_dhcp`, `get_security_and_qos`, `run_ping_check`) dan fase `Validator` / *self-correction* ditampilkan sebagai **1 baris ringkas** berisi:
  1. **Status Icon:** Spinner halus (running) · Centang hijau (ok) · Segitiga amber (warning, mis. *Double NAT/CGNAT* atau *telnet aktif* terdeteksi) · Silang merah (error/retry Validator).
  2. **Label Manusia + Tool Badge Monospace:** Mis. *"Memeriksa topologi & port"* · `get_topology`.
  3. **Ringkasan 1 Baris (`summary`):** Mis. *"5 interface ditemukan (ether3–5 kosong), WAN ether1 · PRIVATE_NAT"*.
  4. **Metadata Mikro (opsional kanan):** Durasi (`320ms`) dan indikator halus jika *Model Fallback Chain* aktif (`fallback_triggered: true`, mis. badge netral `fallback model`).
- **Expandable On-Demand (`aria-expanded`):** Klik baris membuka panel `Collapsible.Content` berisi detail ringkas terstruktur (atau blok JSON ter-sanitasi ber-scroll kecil) untuk juri teknis yang ingin memverifikasi langsung bahwa IP publik sudah di-mask menjadi `<WAN_PUBLIC_IP>` dan password sudah dibuang.
- **Self-Correction Transparency:** Jika `Validator` menolak rencana (mis. subnet bentrok WAN) dan memicu *self-correction* (event SSE `self_correction`), tampilkan 1 baris khusus ber-ikon *refresh/wrench* amber: *"Validator mendeteksi konflik subnet WAN (192.168.1.0/24) → Agen memperbaiki otomatis (Percobaan 1/2)"* — ini adalah salah satu momen demo paling impresif bagi juri!

### 2.3 Tiered Risk HITL Gates — Tegas Tanpa *Alert Fatigue*
Sumber primer: [Vercel AI Elements — Confirmation Component](https://ai-sdk.dev/elements/components/confirmation) · [Google PAIR — People + AI Guidebook (Explainability + Trust, Feedback + Control)](https://pair.withgoogle.com/guidebook/) · [Microsoft HAX Toolkit — 18 Guidelines for Human-AI Interaction](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/) · [Radix UI — AlertDialog Primitive](https://www.radix-ui.com/primitives/docs/components/alert-dialog)

Penerapan langsung pedoman Google PAIR & Microsoft HAX ke mekanisme persetujuan RForge:

| Pedoman Primer | Makna UX | Penerapan Konkret di RForge |
|---|---|---|
| **PAIR: *Calibrated Trust*** | Pengguna harus percaya secara proporsional — tahu kapan AI yakin, apa asumsinya, dan di mana batasnya. | Kotak **"Asumsi yang Dipakai"** (`assumptions[]`) wajib tampil eksplisit di bagian atas *Plan Review*, dan blok **"Di Luar Cakupan v1"** (`unsupportedNotes[]`) tampil jujur jika brief menyebut fitur di luar 8 intent (mis. Mikhmon/PCC). |
| **HAX `G1`:** *Make clear what the system can do* | Tetapkan ekspektasi realistis sejak awal. | 3 preset brief mewakili 3 kapabilitas utama; modal *Bootstrap Script* jujur menyatakan keterbatasan web (tanpa auto-scan MNDP). |
| **HAX `G8`:** *Support efficient dismissal* | Mudah menolak/membatalkan tanpa rasa bersalah atau hambatan. | Tombol **Tolak Rencana (Reject)** selalu sejajar jelas di bar persetujuan (`variant="outline"` / `ghost`), 1 klik membatalkan ke `REJECTED` tanpa menyentuh router. |
| **HAX `G9`:** *Support efficient correction* | Mudah merevisi kesalahan AI tanpa mulai dari nol. | Input **Revisi Rencana** langsung tertanam di layar `AWAIT_APPROVAL` (menggunakan *Canonical State Replacement*, menampilkan `Revisi ke-X/10`) sehingga teknisi bisa mengetik *"ganti limit ke 15M"* dan diff langsung terbarui. |
| **HAX `G10`:** *Scope services when in doubt* | Turunkan otonomi saat brief ambigu. | Alur `AWAIT_CLARIFY` menampilkan 1–3 pertanyaan singkat **lengkap dengan tombol/chip rekomendasi default** yang bisa diklik 1x agar teknisi tidak perlu mengetik panjang. |
| **HAX `G11`:** *Make clear why the system did what it did* | Jelaskan alasan di balik tiap tindakan AI. | Setiap langkah diff wajib menampilkan `humanSummary` berbahasa Indonesia + alasan risiko (*"Memblokir akses WinBox/SSH dari segmen tamu agar penyewa tidak bisa membuka admin router"*). |

**Membedakan Tier 1 (Normal) vs Tier 2 (High Risk) tanpa *Alert Fatigue*:**
- **Jangan mewarnai seluruh layar menjadi merah.** Jika semua langkah terlihat seperti peringatan bahaya, pengguna menjadi kebal (*alert fatigue*).
- **Tier 1 (Normal):** Kartu ber-border netral (`--border`), badge `+ CREATE` / `~ MODIFY` ber-rona lembut, cukup **1 klik** tombol primer `Setujui & Terapkan`.
- **Tier 2 (High Risk — dihitung deterministik oleh `Validator`):**
  1. **Pada level kartu langkah:** Border kiri tegas 3px warna `danger/high-risk`, badge `HIGH RISK` dengan ikon perisai/peringatan (`ShieldAlert`), dan 1 baris catatan dampak konkret.
  2. **Pada level *Approval Gate*:** Banner ringkasan risiko menampilkan jumlah langkah kritis (*"Rencana ini memuat 2 langkah Berisiko Tinggi (NAT & Firewall)"*) dan **mengunci tombol `Approve & Apply`** sampai pengguna mencentang **Konfirmasi Kedua Eksplisit** (atau menyelesaikan Radix `AlertDialog` dengan `role="alertdialog"` yang menjebak fokus dan mewajibkan konfirmasi sadar) — yang secara langsung mengirim `secondConfirm: true` ke `POST /api/sessions/[id]/approve`.
  3. **Pemisahan Visual Toggle Demo Rollback:** Checkbox *"Simulasikan kegagalan pada langkah terakhir"* (`simulateFailureLastStep`) harus diletakkan dalam blok kecil tersendiri berlabel **"Mode Pengujian Rollback (Demo)"** (gaya netral/dashed) terpisah dari checkbox *High Risk*, agar juri tidak salah mengira fitur simulasi sebagai peringatan produksi.

### 2.4 *Graceful Recovery* (`DONE_WITH_WARNING` vs `ROLLED_BACK`) & Halaman Login dengan 1-Klik Demo
Sumber primer: [Google PAIR — Errors + Graceful Failure](https://pair.withgoogle.com/guidebook/chapter#errors-graceful-failure)

1. **Membedakan `DONE_WITH_WARNING` vs `ROLLED_BACK` secara Psikologis & Visual:**
   - **`DONE_WITH_WARNING` (Konfigurasi Lokal Sukses, Uji Ping/DNS Eksternal Peringatan):**
     - **Warna & Nada:** Gunakan **Amber/Warning**, *bukan* Merah/Error. Jelaskan dengan tenang dua fakta terpisah: *"✅ 6/6 konfigurasi router terpasang & terverifikasi valid"* berdampingan dengan *"⚠️ Uji ping eksternal (8.8.8.8) gagal — kemungkinan modem ISP sedang terputus atau diblokir ICMP."*
     - **Aksi Pemulihan Terkendali:** Tampilkan 2 tombol aksi berdampingan yang jelas — **Uji Ulang (`Re-Test`)** sebagai tombol primer dan **Rollback Manual** sebagai tombol sekunder *destructive outline* — plus tetap mengizinkan teknisi melihat/mencetak BAST (dengan stempel status *Lulus dengan Peringatan Eksternal*).
   - **`ROLLED_BACK` (Hard Failure atau Simulasi Gagal → *Ordered Auto-Rollback*):**
     - **Fokus pada Bukti Keselamatan (*Safety Proof*):** Alih-alih menampilkan kotak error menakutkan, jadikan layar ini **panggung pembuktian keunggulan RForge**. Tampilkan 2 bagian jelas: (a) titik kegagalan langkah terakhir, diikuti (b) **Daftar Eksekusi Rollback Berurutan (Rank 100 → 10)** dengan centang pembersihan setiap resource (`Firewall → Queue → NAT → DNS snapshot restored → DHCP → Pool → IP → Bridge`) dan banner hijau-netral penutup: *"Router berhasil dipulihkan ke kondisi awal. Tidak ada konfigurasi setengah jadi tertinggal."*
2. **Halaman Login SaaS Kredibel + 1-Klik Demo (Nol Friksi Juri):**
   - Meniru pola aplikasi *developer/infra SaaS* modern (Vercel, Linear, Supabase): tampilan form **Login & Register** Better Auth yang bersih dan profesional (membuktikan aplikasi multi-user nyata dengan riwayat terisolasi), **namun** menempatkan satu tombol **CTA 1-Klik *"Masuk sebagai Teknisi Demo"*** (`demo@rforge.dev`) yang mencolok (beserta catatan kecil kredensial cadangan `juri2@rforge.dev` / `rforge2026` bila 2 juri ingin menguji bersamaan). Dengan demikian, juri tidak merasakan *friction* login sedikit pun (< 2 detik masuk Workspace) sambil tetap melihat kualitas aplikasi web utuh.

---

## 3. Fondasi Design System Pragmatis (Tailwind v4 + `shadcn/ui` + Print BAST)

### 3.1 Strategi Tema: Light-First Precision vs Dark-First NOC vs Toggle
Sumber primer: [shadcn/ui — Tailwind v4 Documentation](https://ui.shadcn.com/docs/tailwind-v4) · [Vercel Geist Design System — Colors & Surfaces](https://vercel.com/geist/colors)

| Opsi Tema | Kelebihan untuk RForge | Kekurangan / Risiko |
|---|---|---|
| **Light-First Precision (Default Terang)** | Paling tajam di proyektor ruang sidang/final; langsung ramah bagi juri non-jaringan; transisi mulus ke dokumen **BAST A4**; terasa modern & bersih ala Vercel/Cloudflare Light. | Sebagian teknisi NOC terbiasa dengan layar gelap (WinBox 4 Dark / Terminal). |
| **Dark-First NOC (Default Gelap)** | Langsung memancarkan aura *network engineering console* (ala Linear/WinBox 4 Dark); titik status hijau/amber/merah sangat kontras. | Risiko pantulan/kurang terbaca pada proyektor ruangan terang; **wajib** menimpa seluruh variabel CSS saat `@media print` agar BAST PDF tidak mencetak blok hitam. |
| **Light-First + Dark Toggle (`next-themes`)** | Memenuhi dua dunia: default terang untuk keterbacaan presentasi/juri, tombol 1-klik ganti Dark Mode di topbar bagi teknisi/juri yang menyukai mode NOC; Tailwind v4 + `shadcn/ui` OKLCH mendukung ini hampir *out-of-the-box*. | Perlu disiplin menguji kontras WCAG AA pada kedua mode (`:root` dan `.dark`) sebelum *feature freeze*. |

> **Catatan Arsitektur Kritis (Print BAST):** Apa pun tema layar yang dipilih, blok **Handover Pack / BAST** pada `@media print` **wajib dipaksa ke palet kertas putih + tinta gelap** (`background: #ffffff`, `color: #09090b`) agar cetakan PDF kepada klien UMKM selalu profesional dan hemat tinta.

### 3.2 Tipografi & `tabular-nums` untuk Data Jaringan
Sumber primer: [Vercel Geist — Typography & Web Interface Guidelines](https://vercel.com/geist/typography)

- **Pasangan Font (via `next/font/google`, nol *layout shift*):**
  - **UI & Prosa Bahasa Indonesia:** `Geist` (`Geist Sans`) atau `Inter` — keterbacaan sangat tinggi pada ukuran kecil (`12px–14px`), angka tegas, dan dukungan tanda baca lengkap.
  - **Primitif Jaringan & Kode:** `Geist Mono` atau `JetBrains Mono` — pembedaan visual jelas antara `0` (nol) vs `O`, `1` vs `l` vs `I` (krusial saat membaca IP, CIDR, nama interface, dan password WiFi).
- **Aturan Wajib `font-variant-numeric: tabular-nums` (`tabular-nums` di Tailwind v4):**
  - Sesuai panduan resmi **Vercel Geist**, setiap nilai numerik yang dibandingkan secara vertikal di tabel, matriks subnet BAST, kolom port firewall, bandwidth (`10M/10M`), durasi eksekusi (`0.4s`), dan counter (`3/6`) **wajib** memakai `tabular-nums` (atau *monospace*). Ini mencegah kolom IP seperti `192.168.10.1/24` dan `192.168.100.1/24` bergeser/bergetar saat disejajarkan.

### 3.3 Arsitektur Token Semantik OKLCH (Tailwind v4 + `shadcn/ui`) & Kepatuhan WCAG 2.2 AA
Sumber primer: [shadcn/ui — Tailwind v4 & OKLCH](https://ui.shadcn.com/docs/tailwind-v4) · [W3C — WCAG 2.2 Specification](https://www.w3.org/TR/WCAG22/)

Tailwind CSS v4 dan `shadcn/ui` menggunakan ruang warna **OKLCH** (*Lightness, Chroma, Hue*) yang seragam secara perseptual (prinsip yang sama dengan mesin tema LCH milik Linear), sehingga perubahan *lightness* antar token menghasilkan kontras yang konsisten dan mudah diaudit terhadap WCAG 2.2 AA.

**Skema Token Semantik Tambahan Khusus Domain RForge (di atas token standar `shadcn/ui` di `app/globals.css`):**

| Kategori Token | Nama Variabel CSS (`@theme`) | Peran Domain RForge | Syarat WCAG 2.2 AA |
|---|---|---|---|
| **Surface Hierarchy** | `--background`, `--card`, `--muted`, `--border` | Pemisahan kanvas, panel kiri/kanan, kartu diff, dan *hairline border* 1px | SC `1.4.11`: Border kontrol interaktif & focus ring ≥ **3:1** |
| **Diff: Create (`+`)** | `--diff-create-bg`, `--diff-create-fg`, `--diff-create-border` | Intent baru (`create_bridge`, `setup_dhcp_server`, dll.) | SC `1.4.3`: Teks di atas bg ≥ **4.5:1** + simbol `+` (SC `1.4.1`) |
| **Diff: Modify (`~`)** | `--diff-modify-bg`, `--diff-modify-fg`, `--diff-modify-border` | Mutasi singleton/existing (`/ip/dns`, radio master WiFi) | Teks ≥ **4.5:1** + simbol `~` + label `MODIFY` |
| **Diff: Skip (`⊘`)** | `--diff-skip-bg`, `--diff-skip-fg` | `configure_wifi` pada CHR (`willSkip: true`) | Teks muted tetap ≥ **4.5:1** + ikon `Ban`/`SkipForward` + label `SKIPPED` |
| **Risk Tier 2 / Rollback** | `--risk-high-bg`, `--risk-high-fg`, `--risk-high-border` | Firewall isolasi, NAT masquerade, active IP, dan aksi `- ROLLBACK` | Teks ≥ **4.5:1**, border aksen ≥ **3:1**, ikon `ShieldAlert` + label `HIGH RISK` |
| **Status Router & UAT** | `--status-online`, `--status-warning`, `--status-offline` | Status dot router target, warning *Double NAT/CGNAT*, `DONE_WITH_WARNING` | Titik status selalu ditemani teks label eksplisit (`Online`, `Warning`, `Offline`) |

**Checklist Ringkas WCAG 2.2 AA yang Wajib Lulus:**
- **SC 1.4.1 (*Use of Color* — Level A):** Tidak satu pun status router, jenis diff, tier risiko, atau hasil uji UAT (`PASS`/`WARNING`/`FAIL`) hanya dibedakan oleh warna — selalu gabungkan **warna + ikon/simbol + teks**.
- **SC 1.4.3 (*Contrast Minimum* — Level AA):** Rasio kontras minimal **4.5:1** untuk teks normal dan **3:1** untuk teks besar (≥ 18pt atau 14pt bold).
- **SC 1.4.11 (*Non-text Contrast* — Level AA):** Rasio minimal **3:1** untuk batas input form, checkbox konfirmasi kedua, *focus ring*, dan grafik/indikator status aktif.
- **WAI-ARIA via Radix Primitives (`shadcn/ui`):** Gunakan `Collapsible` untuk *tool-call timeline* (dukungan keyboard `Enter`/`Space` + `aria-expanded`), dan `AlertDialog` (`role="alertdialog"`, *focus trap*, `Esc` untuk batal) bila memakai modal konfirmasi untuk aksi kritis seperti *Reset Sandbox* atau *Manual Rollback*.

### 3.4 Fondasi CSS Print-to-PDF untuk BAST Handover Pack (A4)
Sumber primer: [MDN Web Docs — CSS `@page`](https://developer.mozilla.org/en-US/docs/Web/CSS/@page) · [MDN — `break-inside`](https://developer.mozilla.org/en-US/docs/Web/CSS/break-inside) · [MDN — `print-color-adjust`](https://developer.mozilla.org/en-US/docs/Web/CSS/print-color-adjust)

Agar fitur **Cetak PDF / Print to PDF** pada **Handover Pack / BAST** tampil seperti dokumen resmi siap tanda tangan (tanpa perlu library PDF berat di server Vercel):
1. **Ukuran Kertas & Margin Resmi (`@page`):** Tetapkan `@page { size: A4 portrait; margin: 15mm; }` untuk tata letak standar dokumen Indonesia.
2. **Isolasi Dokumen Cetak (`@media print`):** Sembunyikan seluruh topbar, sidebar riwayat, panel kiri, dan tombol aksi menggunakan utilitas Tailwind `print:hidden`, serta bebaskan *scroll container* (`overflow: visible; height: auto`) agar seluruh halaman BAST tercetak penuh (tidak terpotong di 1 layar *viewport*).
3. **Paksa Palet Kertas Terang:** Di dalam `@media print`, override variabel `--background: #ffffff`, `--foreground: #09090b`, `--border: #d4d4d8` sehingga walaupun teknisi sedang mengaktifkan Dark Mode, PDF tetap putih bersih.
4. **Cegah Potongan Canggung (`break-inside: avoid`):** Pasang `break-inside: avoid` pada setiap blok kartu ringkasan, baris tabel matriks subnet (`tr`), kotak hasil UAT, panduan Undo, dan blok tanda tangan serah-terima.
5. **Pertahankan Badge Status (`print-color-adjust: exact`):** Terapkan `print-color-adjust: exact; -webkit-print-color-adjust: exact;` khusus pada badge `PASS` / `WARNING` / `FAIL` dan header tabel agar tidak luntur menjadi teks polos saat dicetak browser.

---

## 4. Keputusan Desain UI Terbuka (Input untuk `/grill-me`)

Berdasarkan temuan di atas, fondasi teknis (2-panel split, *collapsible tool-call pills*, *non-color accessibility*, *monospace + tabular-nums*, *print-safe A4 BAST*) sudah jelas dan tidak perlu diperdebatkan lagi. Namun, terdapat **7 keputusan desain UI/UX yang memiliki *trade-off* nyata** dan perlu diputuskan bersama tim melalui sesi `/grill-me`:

1. **Tema Default & Dukungan Toggle Mode:**
   - **Opsi A:** *Light-First Precision* + tombol **Dark Mode Toggle** di topbar (aman untuk proyektor & juri, tetap punya mode NOC untuk teknisi).
   - **Opsi B:** *Light-Only Precision* (mengunci 1 tema terang saja agar tidak membuang waktu audit kontras 2 tema menjelang deadline 5 Januari).
   - **Opsi C:** *Dark-First NOC* (langsung bernuansa WinBox 4 / Linear Dark) + Toggle ke Light.
2. **Kepribadian Visual & Warna Aksen Brand RForge:**
   - **Opsi A:** *Monochrome Precision + Infra Amber/Orange* (ala Vercel/Cloudflare — abu-abu netral dingin + aksen oranye-amber tegas, kuat dengan metafora *"Forge"* / tempaan).
   - **Opsi B:** *Technical Slate + Cobalt/Electric Blue* (ala UniFi / Stripe Infra — terasa sangat korporat, stabil, dan netral untuk dokumen BAST).
   - **Opsi C:** *Neutral Zinc + Emerald-Teal* (terasa modern, tenang, dan menekankan *"safe / verified networking"*).
3. **Penempatan Riwayat Sesi (*Session History*) & Selektor Router:**
   - **Opsi A:** **2-Panel Murni + Slide-Over Drawer** untuk Riwayat Sesi (tombol *"Riwayat"* di topbar) + Router Selector di topbar — memaksimalkan lebar kerja pada laptop 1366×768 / 1440px agar diff & BAST lega.
   - **Opsi B:** **3-Kolom (Collapsible Sidebar Kiri sempit ~220px + Panel Brief/Log + Panel Artefak)** — langsung memperlihatkan bukti visual isolasi riwayat Better Auth ke juri tanpa perlu klik membuka drawer, tetapi menyempitkan ruang pada layar kecil.
4. **Format Visual *Plan & Diff Review* di Panel Kanan:**
   - **Opsi A:** *Structured Action Cards* (kartu bernomor 1..N dengan judul & penjelasan awam Bahasa Indonesia besar, parameter teknis *monospace* di bawahnya, dan *expandable* pratinjau REST RouterOS) — paling ramah bagi juri non-jaringan.
   - **Opsi B:** *Compact Terraform-Style Diff List* (daftar baris padat ber-simbol `+` / `~` / `⊘` dengan bar ringkasan `+6 create, ~1 modify, ⊘1 skip` dan detail *expandable*) — paling terasa *"DevOps/NetOps pro"* dan cepat dipindai tanpa banyak scroll.
5. **Mekanisme Konfirmasi Kedua untuk *Tier 2 High Risk*:**
   - **Opsi A:** **Inline Risk Checkbox** tepat di *Approval Gate Bar* (memeriksa kotak *"Saya memahami dampak firewall/NAT di atas"* membuka tombol *Approve & Apply* — seluruh diff tetap terlihat di layar saat mencentang).
   - **Opsi B:** **Radix `AlertDialog` Modal Konfirmasi Kedua** saat tombol *Approve* diklik (interupsi sadar ala konfirmasi destruktif GitHub, memfokuskan perhatian penuh pada daftar langkah *High Risk* saja sebelum eksekusi).
6. **Layout Halaman Login & Presentasi 1-Klik Demo:**
   - **Opsi A:** **Split-Screen SaaS** (kiri: identitas RForge + ringkasan visual 3 pilar keamanan *Plan-Diff-Rollback*; kanan: card Login/Register Better Auth + tombol prominen 1-klik *"Masuk sebagai Teknisi Demo"*).
   - **Opsi B:** **Minimal Centered Card** (ala Linear/Vercel — satu kartu di tengah dengan tombol 1-klik Demo di bagian paling atas, form email/password di bawah divider, super cepat dibangun & langsung to-the-point).
7. **Navigasi Transisi Artefak di Panel Kanan (`Diff` → `Apply/Test` → `BAST`):**
   - **Opsi A:** **Segmented Step Tabs di Header Panel Kanan** (otomatis berpindah mengikuti fase aktif, namun setelah `DONE`, juri tetap bisa mengklik balik tab *Rencana & Diff*, *Uji Konfigurasi*, dan *Handover BAST* untuk mengaudit sesi secara utuh).
   - **Opsi B:** **Single Contextual View** (panel kanan hanya menampilkan 1 tampilan sesuai state saat ini, dengan link kecil untuk mengintip diff sebelumnya — UI paling minimalis).

---

## Daftar Sumber Primer

1. **Juniper Mist — Marvis Actions:** [mist.com/documentation/marvis-actions](https://www.mist.com/documentation/marvis-actions/) · [juniper.net — Marvis VNA](https://www.juniper.net/us/en/products/cloud-services/marvis-virtual-network-assistant.html)
2. **MikroTik WinBox 4 Official Docs:** [help.mikrotik.com — WinBox](https://help.mikrotik.com/docs/spaces/WIN/pages/328155/WinBox)
3. **Ubiquiti UniFi Network:** [ui.com/us/en/cloud-gateways](https://ui.com/us/en/cloud-gateways)
4. **Cloudflare Design:** [cloudflare.design](https://cloudflare.design/)
5. **HashiCorp Helios Design System & HCP Terraform Run UI:** [helios.hashicorp.design](https://helios.hashicorp.design/) · [developer.hashicorp.com/terraform/cloud-docs/run/ui](https://developer.hashicorp.com/terraform/cloud-docs/run/ui)
6. **GitHub Primer Design System (Color, Diff & Accessibility):** [primer.style/foundations/color](https://primer.style/foundations/color)
7. **Vercel AI SDK — AI Elements (`Tool`, `Plan`, `Chain of Thought`, `Confirmation`):** [ai-sdk.dev/elements](https://ai-sdk.dev/elements) · [ai-sdk.dev/elements/components/confirmation](https://ai-sdk.dev/elements/components/confirmation)
8. **Anthropic — Claude 3.5 Sonnet & Artifacts Workspace:** [anthropic.com/news/claude-3-5-sonnet](https://www.anthropic.com/news/claude-3-5-sonnet)
9. **Linear — UI Redesign & Perceptual LCH Theming:** [linear.app/now/how-we-redesigned-the-linear-ui](https://linear.app/now/how-we-redesigned-the-linear-ui)
10. **Google PAIR — People + AI Guidebook:** [pair.withgoogle.com/guidebook](https://pair.withgoogle.com/guidebook/)
11. **Microsoft Research — Guidelines for Human-AI Interaction (HAX Toolkit):** [microsoft.com/en-us/haxtoolkit/ai-guidelines](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/)
12. **Vercel Geist Design System (Colors, Surfaces, Typography & `tabular-nums`):** [vercel.com/geist/colors](https://vercel.com/geist/colors) · [vercel.com/geist/typography](https://vercel.com/geist/typography)
13. **shadcn/ui (Tailwind v4 & OKLCH) & Radix UI Primitives:** [ui.shadcn.com/docs/tailwind-v4](https://ui.shadcn.com/docs/tailwind-v4) · [radix-ui.com — AlertDialog](https://www.radix-ui.com/primitives/docs/components/alert-dialog) · [radix-ui.com — Collapsible](https://www.radix-ui.com/primitives/docs/components/collapsible)
14. **W3C WCAG 2.2 & MDN CSS Paged Media:** [w3.org/TR/WCAG22](https://www.w3.org/TR/WCAG22/) · [MDN `@page`](https://developer.mozilla.org/en-US/docs/Web/CSS/@page) · [MDN `break-inside`](https://developer.mozilla.org/en-US/docs/Web/CSS/break-inside) · [MDN `print-color-adjust`](https://developer.mozilla.org/en-US/docs/Web/CSS/print-color-adjust)
