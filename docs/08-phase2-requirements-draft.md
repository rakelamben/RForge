# RForge Phase 2 — Draft Requirements & Analysis (Sementara)

- **Status Dokumen:** `DRAFT — SEMENTARA` *(terbuka untuk peninjauan, penambahan tool/intent baru, dan fitur troubleshooting oleh pemilik proyek)*
- **Tanggal:** 18 Desember 2026
- **Baseline Kode:** RForge v1 (`ba36935`, 78/78 unit test PASS, Live CHR `v7.25.3` E2E PASS)
- **Sumber Temuan:**
  1. Audit log percakapan nyata Neon (29 sesi total, termasuk sesi panjang `969bd71c`, `c22572dd`, `1c3c1db2`, dan 20 sesi riwayat).
  2. Loop diagnostik semantik deterministik (`diagnose-semantic-bugs.ts`).
  3. Backlog rinci di `.scratch/rforge-v1/phase2-bug-backlog.md` (`BUG-01` s/d `BUG-20` & `FEAT-P2-01`).

---

## 1. Tujuan Phase 2

Meningkatkan keandalan, kejujuran data, kecerdasan percakapan multi-turn, dan cakupan operasi RouterOS v7 pada RForge sebelum memasuki tahap deployment akhir (**Ticket 09** tetap ditangguhkan ke akhir Phase 2):

1. **Memisahkan tanggung jawab desain vs pengaman secara bersih:** Validator deterministik bertindak sebagai *pelapor fakta & pengaman keselamatan*, sedangkan model AI yang melakukan analisis dan memberi rekomendasi (termasuk lewat `clarify`).
2. **Menghilangkan halusinasi hardware & rekomendasi berbahaya** yang ditemukan di log percakapan nyata.
3. **Membuat percakapan multi-turn terasa natural, kontekstual, dan efisien** tanpa *amnesia*, tanpa *silent failure*, tanpa memaksa format laporan audit di setiap jawaban, dan tanpa re-inspect berulang.
4. **Memperluas cakupan tool/intent** dari pola *create-only* v1 menuju operasi pembaruan konfigurasi eksisting & troubleshooting (slot fitur tambahan disiapkan di §3).

---

## 2. Draft Kebutuhan Fungsional (Hasil Konversi Backlog Bug)

### Grup A — Semantik Validator & Batas Tanggung Jawab Model vs Deterministik

| ID | Prioritas | Requirement | Asal Temuan | Kriteria Penerimaan (Acceptance Criteria) |
| --- | --- | --- | --- | --- |
| **FR-P2-01** | **P0** | **Pemisahan Tanggung Jawab Validator vs Model:** Hapus resep preskriptif (`ports: []`) dari prompt & validator. Validator hanya melaporkan fakta konflik/keterbatasan hardware; model yang menganalisis & merekomendasikan opsi ke teknisi via `clarify`. Sertakan daftar port fisik kosong secara eksplisit dalam data inspeksi. | `BUG-01` | Brief *"2 subnet terpisah di router ber-1 port kosong"* tidak lagi menghasilkan bridge tanpa port yang lolos ke Approve; AI otomatis masuk `clarify` menyajikan opsi (mis. tambah port fisik, 1 AP 2 SSID, atau VLAN). |
| **FR-P2-02** | **P0** | **Validasi Semantik L2/L3 RouterOS v7:** Validator menolak rencana jika: (a) `create_bridge` tanpa anggota L2 (`ports: []`) pada router non-WiFi; (b) `setup_dhcp_server` pada interface baru tanpa `add_ip_address`; (c) `add_ip_address` atau `setup_dhcp_server` dipasang langsung pada port slave bridge (`ether3` yang sudah di-bridge); (d) dua `add_ip_address` berbeda subnet pada 1 bridge yang sama. | `BUG-01`, `BUG-02`, `BUG-03`, `BUG-07` | Keempat skenario di `diagnose-semantic-bugs.ts` (`P1`, `P2`, `P3`, `P9`) ditolak Validator (`valid: false`) dengan pesan fakta yang lugas. |
| **FR-P2-03** | **P1** | **Validasi Referensi & Keunikan Objek Rencana:** Validator menolak/memperingatkan jika: (a) `isolate_subnet` / `add_simple_queue` menargetkan subnet hantu yang tidak ada di router maupun rencana; (b) dua `add_simple_queue` memakai `name` identik; (c) dua `add_nat_masquerade` memakai `outInterface` identik dalam 1 rencana. | `BUG-04`, `BUG-05`, `BUG-06` | Skenario `P4`, `P5`, dan `P6b` di `diagnose-semantic-bugs.ts` tertangkap Validator sebelum tahap Approve. |
| **FR-P2-04** | **P0** | **Transisi Aman Self-Correction ke `AWAIT_CLARIFY`:** Izinkan `repairPlan` di `orchestrator.ts` mengembalikan `type: "clarify"` (transisi ke `AWAIT_CLARIFY`) saat Validator melaporkan kendala hardware/topologi yang tidak dapat diselesaikan tanpa keputusan teknisi, alih-alih melempar error & mematikan sesi sebagai `FAILED`. | `BUG-08` | Saat Validator menolak rencana karena keterbatasan hardware, model dapat beralih mulus ke `AWAIT_CLARIFY` dan menampilkan pertanyaan + rekomendasi ke teknisi. |

---

### Grup B — Keamanan Grounding, Kejujuran Data & Kualitas Respon AI

| ID | Prioritas | Requirement | Asal Temuan | Kriteria Penerimaan (Acceptance Criteria) |
| --- | --- | --- | --- | --- |
| **FR-P2-05** | **P0** | **Strict Grounding & Anti-Sycophancy Hardware:** AI wajib memverifikasi eksistensi setiap nama interface/objek yang disebut pengguna terhadap daftar nyata di `<untrusted_router_data>`. Jika interface tidak ada (mis. `ether4` di CHR 3-port), AI wajib menyatakan tegas bahwa port tersebut tidak tersedia. | `BUG-11` | Pertanyaan *"kenapa tidak disambungkan ke ether4?"* pada router 3-port dijawab tegas bahwa router hanya memiliki `ether1–ether3` dan `ether4` tidak ditemukan. |
| **FR-P2-06** | **P0** | **Proteksi `protectedInterfaces` pada Teks Rekomendasi:** Perluas aturan larangan menyentuh `protectedInterfaces` (WAN, port manajemen `ether2`, `lo`) agar berlaku juga pada teks jawaban (`answer`) dan `recommendations`, bukan hanya pada `plan`. | `BUG-12` | AI tidak pernah menyarankan teknisi memasukkan port manajemen/WAN ke bridge lokal di WinBox atau CLI. |
| **FR-P2-07** | **P0** | **Fail-Safe Inspeksi Router Offline:** Jika seluruh tool inspeksi gagal atau tool inti (`get_topology` + `get_ip_and_dhcp`) mengalami `ECONNREFUSED`/timeout, `orchestrator.ts` wajib menghentikan alur `decideOrPlan` dan melaporkan router tidak terjangkau — dilarang keras meneruskan fakta kosong yang membuat AI mengklaim *"Router Kosong & Siap"*. | `BUG-13` | Saat CHR offline/refused, respon langsung menyatakan perangkat tidak dapat dijangkau tanpa klaim palsu "Router Kosong". |
| **FR-P2-08** | **P1** | **Respon Natural, Answer-First & Bebas Jargon Internal:** (a) Dilarang menyebut nama schema/intent internal (`create_bridge`, `intent v1 baku`) dan dilarang membuka penolakan dengan *"telah diproses"*; (b) `summary` wajib *answer-first* (bukan judul meta seperti *"Penjelasan mengenai..."*); (c) default `findings: []` & `recommendations: []` wajib kosong untuk pertanyaan konfirmasi/diskusi biasa (hanya diisi saat audit atau risiko nyata); (d) jangan membuat langkah `configure_wifi` placeholder palsu saat user hanya menyebut AP eksternal di CHR. | `BUG-10`, `BUG-17`, `BUG-18` | Pertanyaan konfirmasi dijawab singkat langsung pada intinya tanpa kartu `INFO`/bullet `Rekomendasi:` paksaan dan tanpa bocoran nama kode internal; audit eksplisit tetap menampilkan kartu temuan. |

---

### Grup C — Memori Konteks Multi-Turn, Efisiensi & Observability

| ID | Prioritas | Requirement | Asal Temuan | Kriteria Penerimaan (Acceptance Criteria) |
| --- | --- | --- | --- | --- |
| **FR-P2-09** | **P0** | **Memori Konteks Multi-Turn & Proposal Terakhir:** Sertakan ringkasan riwayat pesan terbaru (6–8 giliran terakhir) serta status/ringkasan proposal terakhir (`DONE`, `ROLLED_BACK`, `FAILED`) ke dalam `classifyTurn()` dan `decideOrPlan()`. | `BUG-14` | Pesan lanjutan seperti *"oke ulang"* atau *"lanjutkan perubahan tadi"* setelah rollback memahami rencana sebelumnya tanpa amnesia, dan AI tetap konsisten dengan jawabannya sendiri di giliran sebelumnya. |
| **FR-P2-10** | **P1** | **Umpan Balik Eksplisit Saat Validasi Gagal:** Setiap kegagalan validasi terminal setelah self-correction wajib menulis pesan `assistant`/`system_notice` ke `session_messages` berisi penjelasan bebas jargon + langkah tindak lanjut (tidak boleh chat kosong). | `BUG-15` | Saat rencana gagal validasi, teknisi selalu melihat pesan penjelasan yang jelas di thread chat (dan tersimpan saat reload halaman). |
| **FR-P2-11** | **P1** | **Caching `routerFacts` untuk Pertanyaan Diskusi:** Gunakan `routerFacts` tersimpan pada sesi untuk pertanyaan konfirmasi/diskusi lanjutan (selama belum kedaluwarsa & tidak ada mutasi baru); hanya jalankan full re-inspect saat user meminta cek ulang/audit baru atau hendak `config_change`. | `BUG-16` | Pertanyaan diskusi beruntun pada 1 sesi tidak lagi memicu 3–4 panggilan REST berulang ke RouterOS. |
| **FR-P2-12** | **P1** | **Pencegahan Sesi "Zombie `FAILED`" di Sidebar:** Tombol *Coba Lagi* pada kegagalan turn-1 me-reuse sesi gagal yang sama (atau menyembunyikan/membersihkan sesi `FAILED` kosong tanpa output AI dari daftar `Riwayat` utama). | `BUG-19` | Mencoba ulang 3× saat upstream error tidak lagi menghasilkan 3 sesi `FAILED` duplikat di sidebar. |
| **FR-P2-13** | **P1** | **Observability Audit Log Error Ter-sanitasi:** Setiap `orchestrator_error` di `audit_logs.payload` wajib menyimpan metadata diagnostik aman (bebas kredensial/IP sensitif): `errorType`, `phase`, `httpStatus`, `attemptedModels`, dan ringkasan penyebab ter-sanitasi. | `BUG-20` | Setiap kegagalan di Neon dapat langsung ditelusuri akar penyebabnya tanpa menebak dari pesan generik. |
| **FR-P2-16** | **P1** | **Role-Based Model Routing & Stable-First Fallback:** Pisahkan rantai model Gemini per peran via env (`GEMINI_MODELS_FAST` untuk `classifyTurn` & `planInspectCalls`, `GEMINI_MODELS_REASONING` untuk `decideOrPlan` & `revisePlan`) dengan model paling stabil di urutan #1 agar ~95% percakapan konsisten pada 1 model tanpa membuang 11–15 detik menunggu timeout, sembari tetap menjaga circuit breaker 60 detik dan fallback darurat bila model #1 down. | Diskusi Arsitektur LLM | Tugas ringan selesai dalam ~1–3 detik tanpa menggerus kuota model penalaran; fallback otomatis aktif saat model #1 gangguan dan gagal aman (*Forgiveness*, 0 mutasi) bila seluruh rantai down. |
| **FR-P2-17** | **P1** | **Multi-Intent Turn Handling & Prefix Prompt Caching:** Ubah Turn Router agar mendukung pola **maksimal 1 *state-changing intent*** (`config_change`, `plan_revision`, `clarify_answer`, `cancel_proposal`) + **1 *bundled read/answer pass*** (menggabungkan pertanyaan penjelasan/diagnosa dalam 1 jawaban ringkas berbasis *cached `routerFacts`*) + field `unhandledHint` bila ada ≥ 2 *state-changing intent* yang saling bertabrakan agar tidak ada permintaan user yang hilang diam-diam. Jaga prefix statis system prompt selalu identik di awal untuk memanfaatkan *implicit prefix caching* Gemini API. | Riset Multi-Intent & Catatan Desain Turn Router | Pesan campuran (*aksi + 1–2 pertanyaan*) terjawab utuh dalam 1 giliran; pesan dengan 2+ *state-changing intent* yang bentrok mengeksekusi 1 intent teraman dan menampilkan `unhandledHint` secara transparan. |

---

### Grup D — Kompatibilitas Hardware & Ekspansi Tool/Fitur

| ID | Prioritas | Requirement | Asal Temuan | Kriteria Penerimaan (Acceptance Criteria) |
| --- | --- | --- | --- | --- |
| **FR-P2-14** | **P1** | **Perbaikan Driver Legacy `/interface/wireless`:** Untuk perangkat `wifiDriver: "wireless"`, compiler membuat profil keamanan sementara di `/interface/wireless/security-profiles` (`wpa2-psk`, `comment: agent:<sessionId>`, dengan rollback rank sendiri) lalu mereferensikan nama profilnya di `security-profile` (bukan mengirim passphrase mentah). | `BUG-09` | Unit test & kompilasi `/interface/wireless` memakai nama profil yang valid dan membersihkan profil keamanan tersebut saat rollback. |
| **FR-P2-15** | **P1 (2A)** | **Edit Konfigurasi Eksisting — Bridge & Bandwidth:** Menambahkan 4 intent terkelola dengan Validator, Diff Preview, Verifier, & Rollback: `add_bridge_port`, `remove_bridge_port` (`/interface/bridge/port`, larang `protectedInterfaces`), `update_simple_queue`, dan `remove_simple_queue` (`/queue/simple`, dengan snapshot `previousState`). | `FEAT-P2-01` & Diskusi Fitur | Teknisi dapat menambah/melepas port pada bridge eksisting serta mengubah/mencabut limit bandwidth yang sudah berjalan via HITL + Rollback penuh. |
| **FR-P2-18** | **P1 (2A)** | **Troubleshooting Read-Only Inti (0 HITL):** Menambahkan 3 read tool baru di allowlist & `RouterClient` (real + in-memory + sanitizer): `get_dhcp_leases` (`/ip/dhcp-server/lease`), `get_routes` (`/ip/route`), dan `get_router_logs` (`/log`, maks 30–50 baris terakhir dengan sanitasi anti-prompt-injection). | Diskusi Fitur Phase 2A | Agen dapat mendiagnosis klien aktif/DHCP penuh, default gateway `0.0.0.0/0` unreachable, dan error/serangan login dari log RouterOS tanpa mutasi. |
| **FR-P2-19** | **P1 (2A)** | **Security Hardening 1-Klik (`harden_ip_services`, HIGH RISK):** Menambahkan intent mutasi pada `/ip/service` untuk mematikan layanan tidak terenkripsi (`telnet`, `ftp`, `www`, `api` non-SSL) dan/atau membatasi `address` akses `winbox`/`ssh` ke subnet manajemen. **Pengaman mutlak:** dilarang keras mematikan `www-ssl` (port 443) + wajib simpan snapshot `previousState` untuk rollback. | Diskusi Fitur Phase 2A | Setelah audit mendeteksi `telnet`/`ftp` aktif, teknisi dapat meminta *"amankan layanan rawan"* → HITL HIGH RISK → layanan nonaktif + terverifikasi + pulih 100% saat rollback. |
| **FR-P2-20** | **P2 (2B)** | **Setup VLAN pada 1 Port Fisik (`create_vlan_interface`):** Menambahkan intent mutasi `/interface/vlan` untuk membuat interface VLAN (mis. `vlan10`, `vlan20`) di atas 1 port fisik non-terproteksi (terintegrasi dengan IP, DHCP, isolasi, & rollback rank). | Diskusi Fitur Phase 2B (`BUG-01`) | Teknisi dapat memisahkan 2+ segmen pada 1 kabel menuju AP/switch managed di CHR/hAP secara valid dan dapat di-rollback. |
| **FR-P2-21** | **P2 (2B)** | **Troubleshooting Lanjutan Read-Only (0 HITL):** Menambahkan `get_interface_stats` (`rx/tx-byte`, `link-downs` pada `/interface`) dan `run_traceroute` (`/tool/traceroute`, target & count tervalidasi ketat seperti `run_ping_check`). | Diskusi Fitur Phase 2B | Agen dapat mendeteksi kabel *flapping*/port macet dan melacak hop putus koneksi internet. |
| **FR-P2-22** | **P2 (2B)** | **Blokir IP Klien Bermasalah (`block_client_ip`, HIGH RISK):** Menambahkan intent mutasi `/ip/firewall/filter` untuk memblokir sementara 1 IP klien bermasalah (`place-before`, anti-lockout subnet manajemen/WAN, + rollback). | Diskusi Fitur Phase 2B | Teknisi dapat memblokir 1 IP klien tertentu dengan HITL HIGH RISK dan mencabutnya kembali lewat rollback. |

---

## 3. Slot Terbuka untuk Penambahan Fitur & Tool Phase 2 *(Diisi Bersama User)*

Bagian ini sengaja dibiarkan terbuka untuk menampung hasil pengecekan lanjutan serta tambahan tool & fitur dari pemilik proyek:

- **[TBD-01] *(Draft Terisi → `FR-P2-15`, `FR-P2-19`, `FR-P2-20`, `FR-P2-22`)* Tool / Intent Mutasi Phase 2:**
  - **Phase 2A:** `add_bridge_port`, `remove_bridge_port`, `update_simple_queue`, `remove_simple_queue`, `harden_ip_services`.
  - **Phase 2B:** `create_vlan_interface`, `block_client_ip`.
  - **Ditunda di luar Phase 2:** edit DHCP/firewall parsial kompleks (`F2.3`), firewall `chain=input` penuh (`F4.3`), billing Mikhmon, load balance 2 ISP, VPN/WireGuard, multi-router bulk.
- **[TBD-02] *(Draft Terisi → `FR-P2-18`, `FR-P2-21`)* Tool Troubleshooting Read-Only Phase 2:**
  - **Phase 2A:** `get_dhcp_leases`, `get_routes`, `get_router_logs`.
  - **Phase 2B:** `get_interface_stats`, `run_traceroute`.
- **[TBD-03] *(Terjawab → `FR-P2-17`)* Multi-Intent Turn Router:** Diputuskan memakai pola **maksimal 1 *state-changing intent* + *bundled read/answer pass* + `unhandledHint`** (tanpa parallel DAG mutasi RouterOS).
- **[TBD-04] Penyesuaian UI/UX Tambahan (jika ditemukan saat pengecekan lanjutan):**
  - *(Akan ditambahkan setelah user selesai mengecek bagian lain aplikasi.)*

---

## 4. Ringkasan Gelombang Sementara *(Belum Final — Masih Terbuka untuk Diskusi)*

- **Phase 2A — Gelombang Inti (Perbaikan Audit Neon + Troubleshooting, Edit & Hardening Utama):**
  - **P0 (Keselamatan, Grounding & Konteks):** `FR-P2-01`, `FR-P2-02`, `FR-P2-04`, `FR-P2-05`, `FR-P2-06`, `FR-P2-07`, `FR-P2-09`.
  - **P1 (Kualitas UX, Multi-Intent, Model Routing, Hardware & Tool 2A):** `FR-P2-03`, `FR-P2-08`, `FR-P2-10`, `FR-P2-11`, `FR-P2-12`, `FR-P2-13`, `FR-P2-14`, `FR-P2-15`, `FR-P2-16`, `FR-P2-17`, `FR-P2-18`, `FR-P2-19`.
- **Phase 2B — Gelombang Lanjutan (Dikerjakan setelah 2A lulus uji live CHR):**
  - **P2 (VLAN, Troubleshooting Lanjutan & Blokir Klien):** `FR-P2-20`, `FR-P2-21`, `FR-P2-22`.
- **Masih Terbuka untuk Pembahasan User:** `TBD-04` (UI/UX tambahan dan area lain yang masih ingin dibahas sebelum finalisasi).
