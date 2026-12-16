# Fase 1: Software Requirements Specification (SRS) — Ringkas

> **Status:** ✅ Disepakati & Dikunci (16 Desember 2026)  
> **Kompetisi:** Tech League 2026 — Software Development (GDG on Campus IPB)  
> **Deadline Submission:** 6 Januari 2027, 23.59 WIB (Target kirim: 5 Januari 2027)

---

## 1. Tujuan & Positioning Produk
- **Pengguna Utama:** Teknisi jaringan freelance/junior yang melayani klien UMKM (kos, kafe, kantor kecil).
- **Masalah yang Diselesaikan:** Setup MikroTik berulang tapi rawan *human error* (NAT conflict, lupa NAT masquerade, salah urutan firewall berujung *lockout*) serta minim dokumentasi serah-terima.
- **Posisi di SOP Industri:** Mempercepat & mengamankan 4 fase SOP instalator jaringan profesional — *Staging*, *Konfigurasi Logis & Hardening*, *Verifikasi & Cutover dengan Rollback*, serta *Handover Pack / BAST*.
- **Fokus Versi Lomba:** **Unified Flow** untuk **Setup MikroTik Baru dari Brief** (otomatis menangani pertanyaan status read-only, klarifikasi, maupun penyusunan rencana tulis dengan HITL), ditambah tombol **Health Check (Read-Only)**.

---

## 2. Keputusan Tech Stack & Infrastruktur
| Lapisan | Pilihan Final | Keterangan |
|---|---|---|
| **Web & API (1 Repo)** | **Next.js (App Router) + TypeScript** | Fullstack 1 repo, tipe data sinkron antara UI & server |
| **Kontrak Data** | **Zod** | Validasi output agen (`answer` / `clarify` / `plan`) dan 8 *intent* baku |
| **AI Agent** | **Gemini API (`@google/genai`)** | State machine & loop buatan sendiri (~200 baris, tanpa LangChain); API Key disediakan **server-side** untuk lomba (BYOK masuk roadmap) |
| **Database** | **Neon (PostgreSQL Serverless)** | State sesi, rencana (`JSONB`), *concurrency lock*, audit log |
| **Hosting Web** | **Vercel** | API Route dipisah per fase dengan `maxDuration = 60` detik |
| **Target Router** | **MikroTik RouterOS v7.1+ (HTTPS REST)** | `CHR` (VPS murah untuk sandbox juri; terverifikasi lokal di VirtualBox v7.25.3), `hAP` fisik (video demo & final), `MockRouterClient` (dev) |

---

## 3. Alur Inti (*Unified Plan-then-Execute Flow*)
1. **Read Before Ask:** Setiap sesi selalu menjalankan `INSPECT` (read-only) lebih dulu sebelum memutuskan respons.
2. **Tiga Tipe Output Agen (Zod Discriminated Union):**
   - `answer`: Jika prompt hanya menanyakan status/diagnosa → langsung tampilkan jawaban dan selesai (`DONE`), **tanpa Approval Gate**.
   - `clarify`: Jika prompt meminta setup tapi info bisnis krusial kurang → ajukan 1–3 pertanyaan singkat berdasarkan fakta router (+ tombol pakai rekomendasi default) → status `AWAIT_CLARIFY`.
   - `plan`: Jika prompt meminta setup dan info cukup → hasilkan rencana berisi 1+ *intent* tulis + daftar **Asumsi yang Dipakai** → validasi deterministik (`VALIDATE`) → berhenti di **Approval Gate (`AWAIT_APPROVAL`)**.
3. **Revisi Sebelum Commit:** Pada layar `AWAIT_APPROVAL`, teknisi dapat merevisi rencana, membatalkan, atau menyetujui (*Approve*).
4. **Eksekusi Deterministik:** Setelah disetujui, kode TypeScript (tanpa AI) menjalankan `APPLY` → `VERIFY` (atau `ORDERED ROLLBACK` bila gagal) → `REPORT`.

---

## 4. Functional Requirements (FR)

| ID | Modul | Spesifikasi Kebutuhan |
|---|---|---|
| **FR-01** | Input & Target | Teknisi memilih target router (`CHR` / `hAP` / `Mock`) dan memasukkan *brief* teks (atau memilih preset contoh brief 1-klik). |
| **FR-02** | Inspeksi & Audit (`INSPECT`) | Agen memanggil *read-only tools* (`system/resource`, `interface`, `bridge`, `ip/address`, `dhcp`, `queue`, `firewall/filter`, `firewall/nat`, `ip/dns`, `ip/service`) yang tampil live di UI. Mendeteksi otomatis kondisi router, status **Double NAT / CGNAT** pada WAN, dan layanan rawan (`telnet`/`ftp`). |
| **FR-03** | Unified Response (`answer` / `clarify` / `plan`) | Berdasarkan hasil `INSPECT`, agen mengeluarkan salah satu dari 3 tipe output tervalidasi Zod. Pada tipe `plan`, wajib menyertakan daftar **Asumsi yang Dipakai** dan mendukung self-correction (maks 2x retry) bila ditolak Validator. |
| **FR-04** | Validasi Deterministik (`VALIDATE`) | Kode TS mengecek konflik subnet (termasuk **anti-NAT conflict** dengan WAN), mengabaikan `lo(loopback)`, memblokir aksi terlarang, dan menetapkan tier risiko (`normal` vs `high`). |
| **FR-05** | Diff Review, Revisi & HITL (`AWAIT_APPROVAL`) | Hanya muncul bila ada minimal 1 aksi tulis (`plan.steps.length > 0`). Menampilkan *diff* bahasa awam, badge risiko, opsi revisi rencana, tombol **Reject**, 1x **Approve** (risiko normal), dan **Konfirmasi Kedua** eksplisit (risiko tinggi). |
| **FR-06** | Eksekusi & Tagging (`APPLY`) | Compiler & Executor mengeksekusi request REST RouterOS v7 (`PUT`/`PATCH`) berurutan, memberi tag `comment="agent:<session_id>"`, dan mencatat setiap `.id` yang tercipta. |
| **FR-07** | Ordered Auto-Rollback (`ROLLBACK`) | Jika gagal pada `APPLY` atau `VERIFY`, Executor otomatis menghapus resource sesi tersebut dalam **urutan terbalik** (*Reverse Dependency Order*) berdasarkan `.id` dan menampilkan laporan rollback. |
| **FR-08** | Configuration Test & Re-Test (`VERIFY`) | Pasca-apply (dan kapan saja via tombol **Re-Test**), sistem menjalankan *read-back check*, cek status `running=true` & DHCP `invalid=false`, `POST /rest/ping` (dengan `count`), dan cek DNS → tampil sebagai **Verification Report (Pass/Fail)**. |
| **FR-09** | Handover Pack / BAST (`REPORT`) | Menghasilkan laporan serah-terima di UI (Matriks Segmen/IP, Ringkasan Firewall & Peringatan Keamanan, Hasil Uji UAT, Panduan Undo) dengan fitur **Export Markdown** dan **Print to PDF**. |
| **FR-10** | Health Check (Read-Only) | Tombol 1-klik **Health Check** untuk mendiagnosis kondisi router saat ini (NAT, DNS, ping, DHCP invalid, layanan rawan) dan memberi saran perbaikan tanpa mengubah konfigurasi. |
| **FR-11** | Sandbox Reset, Audit & Simulasi Gagal | Tombol **Reset Sandbox** (hapus semua resource `agent:*`), riwayat sesi & audit log di Neon, serta opsi terkontrol untuk memicu skenario kegagalan demi demo fitur Auto-Rollback. |

---

## 5. Daftar 8 Intent RouterOS v7 (v1)
1. `create_bridge` — membuat bridge & memasukkan port kosong (mengabaikan `lo` & `mgmt_interface`). *(Risiko: Normal)*
2. `add_ip_address` — memasang IP gateway pada bridge/interface. *(Risiko: Normal; Tinggi bila menyentuh interface aktif/manajemen)*
3. `setup_dhcp_server` — membuat `ip/pool` → `dhcp-server/network` → `dhcp-server`. *(Risiko: Normal)*
4. `add_nat_masquerade` — memasang `srcnat/masquerade` ke WAN (`ether1`) jika belum ada. *(Risiko: Tinggi)*
5. `set_dns_servers` — mengatur DNS router (`1.1.1.1, 8.8.8.8`) + `allow-remote-requests=yes`. *(Risiko: Normal)*
6. `add_simple_queue` — membatasi bandwidth download/upload per segmen/target. *(Risiko: Normal)*
7. `add_firewall_filter` — isolasi segmen (misal Tamu = *internet only*, blokir akses ke Penghuni/CCTV & port manajemen). *(Risiko: Tinggi)*
8. `configure_wifi` — mengatur SSID & password WiFi (**khusus hAP fisik**; otomatis *skipped* dengan keterangan jelas pada CHR). *(Risiko: Normal)*

---

## 6. Non-Functional Requirements (NFR)
- **NFR-01 Keamanan & Privasi Data:**
  - Kredensial router & API Key Gemini hanya hidup di server Next.js (`.env`).
  - **Redaksi & Masking sebelum dikirim ke Gemini:** buang field sensitif (`password`, `secret`, `mac-address`, `serial-number`) dan samarkan IP publik WAN menjadi `<WAN_PUBLIC_IP>` (hanya kirim tipe `PUBLIC`/`PRIVATE_NAT`/`CGNAT` + prefix subnet).
  - Data router dianggap *untrusted* (anti *prompt injection*); endpoint destruktif (`/system/reset-configuration`, `/user/*`, `/ip/service/*`, ubah/matikan `mgmt_interface`) diblokir keras di `Validator` & `RouterClient`.
- **NFR-02 Performa & Kuota:** Endpoint dipisah per fase (`maxDuration = 60` detik di Vercel); maks 8 *tool calls* di `INSPECT`, maks 2x retry di `PLAN`, dan *rate limit* ringan per IP.
- **NFR-03 Stateless & Concurrency Lock:** State sesi & kunci antrean (*lock*) per router disimpan di **Neon**, bukan di memori JS.
- **NFR-04 Aksesibilitas Juri:** Workspace 2-Panel ramah non-jaringan; akses langsung / 1-klik demo (tanpa registrasi/API key sendiri); live minimal sampai **19 Januari 2027**.
- **NFR-05 Kepatuhan Lomba:** Data klien 100% sintetis; deklarasi lengkap alat AI & lisensi library di Surat Pernyataan Orisinalitas dan Pitch Deck.

---

## 7. Batasan Cakupan (*Out of Scope* / Roadmap)
- *Auto-fix troubleshooting*, Multi-ISP Load Balancing (PCC/Failover), VLAN Trunking lintas Managed Switch, Hotspot Voucher/Mikhmon, WireGuard *dial-out* otomatis (arsitektur produksi di proposal), sistem registrasi/multi-tenant penuh, BYOK UI, dan MCP Server eksternal.
