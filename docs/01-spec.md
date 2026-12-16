# Spesifikasi Produk & Teknis v1: RForge — Router Forge (Fase 1 Final)

> **Status:** ✅ Terkunci & Disinkronkan (16 Desember 2026 — termasuk revisi nama produk **RForge**, **Better Auth + 1-Klik Demo**, **Model Fallback Chain**, dan **Snapshot Rollback Singleton**)  
> **Menggantikan:** Draf awal `docs/01-requirements.md`  
> **Target Lomba:** Tech League 2026 — Software Development (GDG on Campus IPB)  
> **Deadline Submission:** 6 Januari 2027, 23.59 WIB (Target kirim: 5 Januari 2027)

---

## Problem Statement

Teknisi jaringan freelance dan junior di Indonesia yang melayani klien UMKM (rumah kos, kafe, kantor kecil) sering menggunakan MikroTik karena kemampuannya lengkap tanpa biaya lisensi berulang. Namun, kurva belajar dan operasional MikroTik cukup tinggi, sementara klien UMKM menyampaikan kebutuhan dalam bahasa awam (*"kos 12 kamar, tiap kamar rata 10 Mbps, WiFi tamu dipisah dan tidak bisa buka CCTV"*).

Di praktik lapangan, teknisi menghadapi empat masalah berulang saat melakukan setup router baru dari modem ISP:
1. **Pekerjaan repetitif yang rawan *human error*:** Urutan konfigurasi (bridge, IP gateway, DHCP pool/network/server, NAT masquerade, DNS, queue, firewall) 80% sama di setiap klien, tetapi satu kesalahan kecil—seperti *NAT conflict* dengan subnet modem ISP, lupa memasang NAT masquerade, atau salah urutan rule firewall—menyebabkan *troubleshooting* 30–60 menit di lokasi klien.
2. **Risiko fatal terkunci di luar router (*lockout*):** Kesalahan kecil pada firewall chain `input` atau menonaktifkan interface manajemen langsung memutus akses WinBox/API, memaksa teknisi melakukan reset pabrik fisik dan mengulang dari nol.
3. **Alat AI yang ada saat ini tidak aman untuk infrastruktur:** Koneksi langsung LLM ke router (seperti MCP mentah) tidak memiliki validasi deterministik sebelum eksekusi, tidak menampilkan *diff* perubahan yang mudah dipahami, dan tidak memiliki mekanisme verifikasi maupun *rollback* otomatis, sehingga teknisi tidak berani memercayainya.
4. **Nol dokumentasi serah-terima:** Teknisi jarang sempat menyusun dokumen *Handover Pack / BAST* (matriks subnet, aturan firewall, hasil uji, cara undo), sehingga menyulitkan pemeliharaan di kemudian hari.

---

## Solution

Kami membangun aplikasi web **Workspace 2-Panel** berbasis **Unified Plan-then-Execute AI Agent** khusus untuk setup MikroTik RouterOS v7 yang aman. Aplikasi ini memposisikan AI (Gemini) secara ketat hanya sebagai **perencana yang membaca kondisi router dan mengusulkan rencana terstruktur**, sementara seluruh validasi keselamatan, kompilasi perintah RouterOS, eksekusi, verifikasi, dan *rollback* dijalankan oleh **kode deterministik**.

Dalam satu alur terpadu (*Unified Flow*), teknisi memilih target router yang sedang *online*, lalu menulis *brief* bahasa alami (atau memilih salah satu dari 3 preset). Sistem selalu melakukan inspeksi *read-only* lebih dulu (*Read Before Ask*)—termasuk mendeteksi kondisi WAN (*Double NAT / CGNAT*) dan layanan rawan—sebelum mengeluarkan salah satu dari tiga respons:
- **Jawaban langsung (`answer`)** tanpa gerbang persetujuan jika prompt hanya menanyakan status atau audit kesehatan router.
- **Pertanyaan klarifikasi singkat (`clarify`)** berdasarkan fakta router yang baru dibaca (lengkap dengan rekomendasi default) jika informasi bisnis krusial masih kurang.
- **Rencana konfigurasi (`plan`)** dari 8 *intent* baku beserta daftar asumsi eksplisit, yang divalidasi oleh kode terhadap konflik subnet dan aturan keselamatan, lalu berhenti di **Approval Gate (Human-in-the-Loop)**.

Pada panel kanan, teknisi meninjau *diff* berbahasa manusia, dapat meminta revisi berbasis state (*Canonical State Replacement*) tanpa membuka sesi baru, lalu menyetujui eksekusi (dengan **konfirmasi kedua eksplisit** untuk langkah berisiko tinggi seperti firewall atau NAT). Setelah disetujui, backend menerapkan konfigurasi secara berurutan dengan tagging per sesi, menjalankan paket uji konfigurasi pasca-apply, memicu **Ordered Auto-Rollback** otomatis jika terjadi *hard failure*, dan menghasilkan laporan **Handover Pack / BAST** siap cetak (PDF) atau ekspor Markdown.

---

## User Stories

### Akses, Autentikasi, Koneksi & Multi-Router Registry
1. Sebagai juri kompetisi, saya ingin masuk ke Workspace utama melalui halaman Login **RForge** yang menyediakan tombol **1-klik "Masuk sebagai Teknisi Demo"** (pre-filled) tanpa harus mendaftar manual atau memasukkan API Key sendiri, sehingga saya dapat langsung menguji produk tanpa hambatan.
2. Sebagai teknisi jaringan, saya ingin dapat mendaftar akun baru, login, logout, dan melihat riwayat sesi milik saya sendiri secara terisolasi di sidebar, sehingga aplikasi berfungsi sebagai perangkat lunak web utuh dan riwayat saya tidak bercampur dengan pengguna lain.
3. Sebagai teknisi jaringan, saya ingin melihat daftar router terdaftar (`CHR Sandbox`, `CHR Local`, `hAP Fisik`, `Mock`) beserta status koneksi *online/offline* dan versi RouterOS secara langsung, sehingga saya tidak salah memilih target perangkat.
4. Sebagai teknisi jaringan, saya ingin dapat me-refresh status koneksi seluruh router terdaftar secara paralel, sehingga saya langsung mengetahui jika ada router lokal atau VPS yang baru menyala atau terputus.
5. Sebagai teknisi jaringan yang menyiapkan MikroTik baru, saya ingin mendapatkan **Bootstrap Script Generator** (1-klik salin skrip RouterOS) beserta penjelasan jujur bahwa versi web tidak mendukung auto-scan LAN (MNDP), sehingga saya dapat mengaktifkan sertifikat SSL, `www-ssl`, dan akun terbatas `agent-svc` dalam hitungan detik.
6. Sebagai pengelola sistem, saya ingin daftar target router hanya bersumber dari konfigurasi server (bukan input IP bebas dari browser), sehingga aplikasi publik terlindungi dari celah SSRF.

### Input Brief, Preset & Inspeksi (*Read Before Ask*)
7. Sebagai juri kompetisi, saya ingin memilih salah satu dari 3 preset siap klik (*Setup Kos 12 Kamar*, *Setup Kafe Brief Singkat*, *Audit Kesehatan Router*), sehingga saya dapat menguji seluruh jalur kemampuan agen dalam waktu kurang dari dua menit.
8. Sebagai teknisi jaringan, saya ingin memasukkan instruksi setup atau pertanyaan dalam Bahasa Indonesia informal (dengan istilah teknis jaringan standar dalam Bahasa Inggris), sehingga saya dapat bekerja secara natural tanpa menghafal sintaks CLI.
9. Sebagai teknisi jaringan, saya ingin agen selalu membaca kondisi aktual router terlebih dahulu sebelum bertanya atau merencanakan, sehingga agen tidak menanyakan hal yang sebenarnya sudah ada di router seperti port kosong atau subnet aktif.
10. Sebagai juri kompetisi, saya ingin melihat log setiap *tool call* baca (`get_topology`, `get_ip_and_dhcp`, `get_security_and_qos`, `run_ping_check`) secara transparan di panel kiri, sehingga saya dapat memverifikasi bahwa agen benar-benar memanggil alat secara selektif.
11. Sebagai teknisi jaringan, saya ingin sistem mendeteksi secara otomatis jika interface WAN berada di balik *Double NAT* atau *CGNAT* (`100.64.0.0/10`) serta memberi peringatan jika layanan tidak aman (`telnet`/`ftp`) masih aktif, sehingga saya waspada terhadap keterbatasan akses remote dan risiko keamanan sejak awal.
12. Sebagai pemilik jaringan klien, saya ingin data sensitif router (password, secret, MAC address, serial number) dibuang dan IP publik WAN disamarkan sebelum dikirim ke model LLM, sehingga privasi jaringan saya tetap terjaga.

### Unified Flow: Jawaban, Klarifikasi, Perencanaan & Revisi
13. Sebagai teknisi jaringan, saya ingin mendapatkan jawaban langsung tanpa memunculkan Approval Gate ketika saya hanya menanyakan status router atau menjalankan **Health Check**, sehingga aktivitas baca/diagnosa terasa cepat dan tidak merepotkan.
14. Sebagai teknisi jaringan, saya ingin menerima pertanyaan klarifikasi singkat disertai rekomendasi default ketika brief saya ambigu, sehingga saya cukup memilih rekomendasi atau melengkapi detail bisnis tanpa mengetik panjang.
15. Sebagai teknisi jaringan, saya ingin melihat daftar **"Asumsi yang Dipakai"** secara eksplisit di atas rencana konfigurasi, sehingga tidak ada keputusan diam-diam dari AI yang lolos dari pengawasan saya.
16. Sebagai teknisi jaringan, saya ingin agen secara otomatis menyesuaikan rencana jika router sudah memiliki konfigurasi sebelumnya (misalnya menghindari subnet eksisting dan tidak membuat NAT ganda), sehingga konfigurasi lama tidak rusak.
17. Sebagai teknisi jaringan, saya ingin permintaan di luar cakupan 8 intent yang dicampur dengan permintaan setup tetap menghasilkan rencana parsial disertai catatan transparan *"Di Luar Cakupan v1"*, sehingga saya tetap terbantu tanpa mendapat janji palsu dari AI.
18. Sebagai teknisi jaringan, saya ingin sistem menolak penuh permintaan destruktif (seperti menghapus user admin atau mereset router) melalui jawaban informatif tanpa memunculkan Approval Gate, sehingga keamanan router tidak pernah terkompromi.
19. Sebagai teknisi jaringan, saya ingin dapat meminta revisi rencana berkali-kali melalui teks langsung di layar review tanpa harus membuka sesi baru dan tanpa terjadi *context drift*, sehingga saya dapat menyempurnakan rencana (misal mengubah limit bandwidth atau subnet) sebelum menyetujuinya.

### Validasi Deterministik & Human-in-the-Loop (HITL)
20. Sebagai teknisi jaringan, saya ingin kode deterministik memvalidasi setiap rencana terhadap konflik subnet (termasuk **anti-NAT conflict** dengan subnet WAN), mengabaikan interface `loopback`, dan melarang penyentuhan interface manajemen atau layanan terlarang, sehingga saya terlindungi dari risiko *lockout*.
21. Sebagai teknisi jaringan, saya ingin agen memperbaiki rencananya secara otomatis (maksimal 2 kali percobaan) apabila ditolak oleh Validator sambil menampilkan proses perbaikan di log, sehingga kesalahan minor terselesaikan sebelum sampai ke layar persetujuan.
22. Sebagai juri non-spesialis jaringan, saya ingin setiap langkah pada *diff view* disertai penjelasan Bahasa Indonesia yang sederhana di samping detail teknisnya, sehingga saya memahami dampak nyata setiap perubahan.
23. Sebagai teknisi jaringan, saya ingin langkah normal cukup memerlukan satu klik **Approve**, sedangkan langkah berisiko tinggi (seperti isolasi firewall, NAT masquerade, atau modifikasi interface aktif) mewajibkan **konfirmasi kedua eksplisit**, sehingga keputusan kritis tidak tereksekusi karena salah klik.
24. Sebagai teknisi jaringan, saya ingin memiliki tombol **Reject** untuk membatalkan rencana kapan saja sebelum dieksekusi, sehingga tidak ada perubahan yang dikirim ke router jika saya berubah pikiran.

### Eksekusi, Perbedaan Perangkat (CHR vs hAP) & Ordered Auto-Rollback
25. Sebagai teknisi jaringan, saya ingin setiap konfigurasi yang dieksekusi pada RouterOS diberi penanda `comment="agent:<session_id>"` dan dicatat ID objeknya secara berurutan, sehingga setiap perubahan dapat dilacak, diverifikasi, dan dibatalkan dengan presisi.
26. Sebagai teknisi jaringan yang menggunakan hAP fisik, saya ingin agen dapat mengatur SSID WiFi utama dan Virtual AP tamu (WPA2) yang terhubung ke bridge masing-masing, sehingga perangkat klien nyata dapat langsung terhubung dan diuji.
27. Sebagai juri yang menguji pada CHR Sandbox, saya ingin langkah konfigurasi WiFi dilewati secara otomatis dengan keterangan jelas bahwa CHR tidak memiliki hardware radio WiFi, sehingga sesi tidak gagal dan tetap transparan.
28. Sebagai teknisi jaringan, saya ingin sistem secara otomatis menjalankan **Ordered Auto-Rollback** (menghapus objek dalam urutan ketergantungan terbalik) apabila terjadi *hard failure* saat eksekusi atau verifikasi *read-back*/DHCP, sehingga router tidak pernah ditinggalkan dalam kondisi setengah rusak.
29. Sebagai presenter demo atau juri, saya ingin menggunakan checkbox terkontrol *"Simulasikan kegagalan pada langkah terakhir"* pada panel persetujuan, sehingga saya dapat menyaksikan *Ordered Auto-Rollback* benar-benar menghapus konfigurasi nyata di CHR secara konsisten.

### Verifikasi, Handover Pack (BAST) & Operasional Sandbox
30. Sebagai teknisi jaringan, saya ingin sistem menjalankan paket pengujian konfigurasi otomatis pasca-eksekusi (*read-back*, status `running=true`, DHCP tidak `invalid`, cek DNS, dan tes ping eksternal) dengan pembedaan jelas antara *hard failure* dan `WARNING` koneksi eksternal, sehingga koneksi internet yang sekadar *hiccup* tidak menghancurkan konfigurasi yang sudah benar.
31. Sebagai teknisi jaringan, saya ingin memiliki tombol **Re-Test** untuk menguji ulang konfigurasi dan tombol **Rollback Manual** apabila muncul status `WARNING`, sehingga saya memiliki kendali penuh atas keputusan pemulihan.
32. Sebagai teknisi jaringan, saya ingin menghasilkan dokumen **Handover Pack / BAST** terstruktur (Matriks Segmen & IP, Ringkasan Firewall & Audit Keamanan, Hasil Uji UAT Pass/Fail, dan Panduan Undo) yang dapat diekspor ke Markdown dan dicetak sebagai PDF, sehingga serah-terima kepada klien UMKM terlihat profesional.
33. Sebagai juri kompetisi, saya ingin menekan tombol **Reset Sandbox** untuk membersihkan seluruh konfigurasi ber-tag `agent:*` pada CHR tanpa merusak konfigurasi manajemen dasar router, serta mendapat pesan antrean yang jelas bila sandbox sedang digunakan sesi lain.

---

## Implementation Decisions

### 1. Stack, Hosting & Infrastruktur
- **Fullstack 1 Repo:** Next.js (App Router) + TypeScript, di-deploy ke **Vercel (Fluid Compute)** dengan endpoint dipisah per fase (`maxDuration` 60–120 detik).
- **Autentikasi:** **Better Auth** (`better-auth` + Drizzle adapter) untuk Register, Login, Logout, dan isolasi riwayat sesi per user, disertai 2 akun demo *pre-seeded* (`demo@rforge.dev` & `juri2@rforge.dev`) serta tombol **1-klik Masuk Demo** di halaman Login.
- **Database:** **Neon (PostgreSQL Serverless)** melalui `drizzle-orm/neon-http` untuk tabel Better Auth serta 3 tabel domain stateless (`agent_sessions`, `audit_logs`, `router_locks`).
- **LLM:** **Gemini API** menggunakan SDK resmi `@google/genai` dengan loop agent & *state machine* buatan sendiri (tanpa LangChain/ADK) dan **Model Fallback Chain** (`GEMINI_MODEL_PRIMARY` → `GEMINI_MODEL_FALLBACK`) di balik *seam* `LlmGateway` yang *vendor-agnostic*. API Key disediakan **server-side** untuk versi lomba, dilindungi *rate limit* berbasis Neon.
- **Target Router:** Komunikasi melalui **HTTPS REST API RouterOS v7.1+** (HTTP Basic Auth, menangani sertifikat *self-signed* pada koneksi router terdaftar). CHR publik untuk sandbox juri di-host pada **VPS KVM murah** (target aktif sebelum 20 Desember 2026); hAP fisik digunakan untuk bukti end-to-end (klien HP nyata + speedtest) pada video demo dan final.

### 2. Arsitektur Modul & Pemisahan Tanggung Jawab
Sistem dibagi menjadi modul-modul dengan batas tanggung jawab tegas (*"keselamatan hidup di kode, bukan di prompt"*):
- **Router Registry & Profile:** Daftar router terdaftar disimpan di konfigurasi server (bukan input IP bebas dari UI, anti-SSRF). Setiap profil router secara eksplisit mendefinisikan `wanInterface`, `protectedInterfaces` (termasuk interface manajemen & `lo`), `hasWifi`, serta kredensial server-side. Menyediakan pemeriksaan status *online/offline* paralel.
- **Router Client:** Lapisan komunikasi REST RouterOS v7 dengan *allowlist* endpoint keras (menolak `/system/reset-configuration`, `/system/reboot`, `/user/*`, `/ip/service/*`, `/system/script/*`, dan modifikasi `protectedInterfaces`). Bertanggung jawab pula atas **Redaksi & Masking Privasi** sebelum data dikirim ke LLM (membuang `password`, `secret`, `mac-address`, `serial-number`, serta menyamarkan IP publik WAN menjadi placeholder `<WAN_PUBLIC_IP>` sambil tetap meneruskan klasifikasi `PUBLIC` / `PRIVATE_NAT` / `CGNAT` dan prefix subnet).
- **Read Tools (4 Grouped Domain Tools):** Agar cepat di batas timeout Vercel namun tetap menunjukkan pemilihan alat (*tool selection*) yang jelas bagi juri, fase `INSPECT` mengekspos 4 alat baca terkelompok ke Gemini:
  1. `get_topology` (system resource, interfaces, bridges & bridge ports)
  2. `get_ip_and_dhcp` (IP addresses, DHCP pools, networks, servers, DNS)
  3. `get_security_and_qos` (firewall filter, NAT, simple queues, audit read-only IP services)
  4. `run_ping_check` (eksekusi ping terbatas dengan parameter `count`)
- **Agent Planner & Canonical State Replacement:**
  - Fase `INSPECT` berjalan sebelum keputusan respons (*Read Before Ask*).
  - Output terstruktur divalidasi menggunakan **Zod** ke dalam 3 tipe diskriminasi (`answer` | `clarify` | `plan`).
  - Pada revisi rencana di layar `AWAIT_APPROVAL`, backend menerapkan pola **Canonical State Replacement**: hanya mengirim `router_facts` terakhir, `current_plan` JSON valid terakhir, dan 1 instruksi revisi terbaru ke Gemini (bukan tumpukan riwayat chat panjang) untuk mencegah *context drift*. Dibatasi secara longgar (maksimal 10 revisi per sesi pada demo publik) sebagai pelindung kuota anti-spam.
- **Kontrak 8 Intent v1 (Policy-Based untuk Keamanan):**
  1. `create_bridge` (Normal) — buat bridge & masukkan port kosong non-protected.
  2. `add_ip_address` (Normal; Tinggi jika menyentuh interface aktif) — pasang IP gateway.
  3. `setup_dhcp_server` (Normal) — kompilasi berurutan `ip/pool` → `dhcp-server/network` → `dhcp-server`.
  4. `add_nat_masquerade` (Tinggi) — pasang `srcnat/masquerade` ke `wanInterface` bila belum ada.
  5. `set_dns_servers` (Normal) — atur DNS server + `allow-remote-requests=yes`.
  6. `add_simple_queue` (Normal) — limit bandwidth download/upload per target/subnet.
  7. **Policy-Based Firewall Intents** (Tinggi — menggantikan parameter firewall mentah agar LLM tidak dapat merusak urutan rule atau memutus akses manajemen): `isolate_subnet` (isolasi antar-segmen, misal tamu → penghuni/CCTV) dan `block_mgmt_from_subnet` (tutup akses WinBox/WebFig/SSH/API dari segmen tamu).
  8. `configure_wifi` (Normal; khusus hAP fisik, auto-skip dengan catatan jelas pada CHR) — dibatasi ke SSID, passphrase WPA2, dan bridge target (maksimal 1 SSID utama + 1 Virtual AP tamu), mendukung 1 driver paket WiFi sesuai versi hAP milik tim.
- **Deterministic Validator:** Memeriksa skema Zod, konflik subnet antar-segmen, **anti-NAT conflict** terhadap subnet WAN, larangan memasukkan `loopback` atau `protectedInterfaces`, dan menetapkan tier risiko per langkah. Jika gagal, mengembalikan pesan error ke Planner untuk *self-correction* (maksimal 2 kali).
- **Compiler, Executor & Ordered Rollback:**
  - Menerjemahkan setiap *intent* yang disetujui menjadi urutan request REST `PUT`/`PATCH` dengan `comment="agent:<session_id>"`, serta menyimpan daftar berurutan objek yang berhasil dibuat (`.id` dan menu) di Neon.
  - Mendukung checkbox simulasi kegagalan terkontrol pada langkah terakhir (langkah 1..N−1 benar-benar dieksekusi ke router lalu langkah terakhir memicu kegagalan terkontrol agar *rollback* nyata dapat didemokan).
  - *Ordered Auto-Rollback* menghapus objek `created` dalam **Reverse Dependency Order** (Firewall → Queue → WiFi → NAT → DHCP Server → DHCP Network → IP Pool → IP Address → Bridge Port → Bridge) dan memulihkan *snapshot* `previousState` untuk objek *singleton/modified* (`/ip/dns`, radio master WiFi).
  - *Reset Sandbox* menggunakan urutan terbalik yang sama tetapi secara ketat hanya memfilter objek ber-`comment` awalan `agent:`.
- **Verifier & Config Test:**
  - Memisahkan *hard failure* (*read-back* tidak ditemukan atau DHCP `invalid=true` → memicu *Ordered Auto-Rollback* otomatis) dari *external warning* (ping/DNS eksternal gagal → berstatus `WARNING` dengan opsi tombol **Re-Test** dan **Rollback Manual**).
- **UI Workspace 2-Panel & Onboarding:**
  - Bahasa utama UI dan respons agen adalah **Bahasa Indonesia** dengan istilah teknis jaringan tetap dalam Bahasa Inggris standar.
  - Panel kiri: pemilihan target router + status live, 3 preset brief, input teks, *live stepper* & log *tool calls*, serta interaksi klarifikasi.
  - Panel kanan: berubah kontekstual antara *Plan & Diff Review* (lengkap dengan kotak "Asumsi yang Dipakai", catatan "Di Luar Cakupan v1" bila ada, input revisi, konfirmasi kedua untuk *High Risk*, dan checkbox uji rollback), *Execution & Config Test Report*, serta *Handover Pack / BAST* (*Export Markdown* & *Print to PDF* via CSS `@media print`).
  - Modal **Bootstrap Script Generator** (1-klik salin skrip RouterOS untuk setup SSL, `www-ssl`, dan `agent-svc`) disertai keterangan transparan bahwa versi web tidak mendukung auto-scan LAN (MNDP).

### 3. Bentuk State Machine & Kontrak Data Inti
*(Bentuk ringkas dari hasil analisis prototipe/desain Fase 1 agar tidak ambigu saat masuk Fase 2:)*

```text
State Sesi:
CREATED -> INSPECTING
  ├── (output: answer)  -> DONE
  ├── (output: clarify) -> AWAIT_CLARIFY -> (user jawab) -> PLANNING
  └── (output: plan)    -> VALIDATING (retry ke Gemini maks 2x jika ditolak)
                             -> AWAIT_APPROVAL (user bisa revisi via Canonical State / Reject)
                             -> APPLYING (ambil router_lock)
                                ├── (error) -> ROLLING_BACK -> ROLLED_BACK
                                └── (ok)    -> VERIFYING
                                                ├── (hard failure)     -> ROLLING_BACK -> ROLLED_BACK
                                                ├── (external warning) -> DONE_WITH_WARNING (Re-Test / Manual Rollback)
                                                └── (all pass)         -> DONE (Handover Pack / BAST)
```

```text
Tabel Inti di Neon (Drizzle ORM):
- Better Auth    : user, session, account, verification
- agent_sessions : id, user_id, router_target, status, brief, router_facts(JSONB), plan(JSONB),
                   validation(JSONB), applied_resources(JSONB: created|modified),
                   verification(JSONB), revision_count, timestamps
- audit_logs     : id, session_id, phase, tool_name, model_used, fallback_triggered,
                   summary, payload(JSONB), status, created_at
- router_locks   : router_target(PK), session_id, locked_by_user_id, locked_at, expires_at (TTL atomik)
```

---

## Testing Decisions

### Prinsip Pengujian
Pengujian yang baik hanya menguji **perilaku eksternal (input → efek/output teramati)** melalui *boundary seams* paling luar, bukan detail implementasi internal atau mock fungsi privat. Dengan cara ini, refactor internal tidak mematahkan test, sementara bug integrasi antar-modul (Validator → Compiler → Executor → Rollback) langsung tertangkap.

### Testing Seams (2 Titik Batas Utama)
1. **Seam 1 — `RouterClient` (Batas ke RouterOS REST API):**
   - Implementasi nyata berbicara ke CHR/hAP melalui HTTPS REST.
   - Implementasi uji berupa **`InMemoryRouterClient` stateful** yang meniru perilaku penting RouterOS v7 (mengembalikan `.id`, menyimpan `comment`, dan **menolak `DELETE` pada `bridge` atau `ip/pool` jika masih direferensikan oleh `dhcp-server` atau `ip/address`**). Ini memastikan pengujian *Ordered Auto-Rollback* dan *Reset Sandbox* benar-benar memverifikasi urutan ketergantungan terbalik.
2. **Seam 2 — `LlmGateway` (Batas ke Gemini API):**
   - Implementasi nyata memanggil `@google/genai`.
   - Implementasi uji berupa **`ScriptedLlmGateway`** yang mengembalikan keluaran JSON terstruktur deterministik (`answer`, `clarify`, `plan`, maupun `plan` melanggar aturan untuk menguji loop *self-correction* dan *Canonical State Replacement*) tanpa membakar kuota API.

### Modul & Skenario yang Diuji
- **Alur End-to-End Sesi (melalui `InMemoryRouterClient` + `ScriptedLlmGateway`):**
  - Prompt tanya status / *Health Check* → selesai di `DONE` tanpa Approval Gate.
  - Prompt ambigu → berhenti di `AWAIT_CLARIFY` → jawab → lanjut `AWAIT_APPROVAL`.
  - Prompt setup lengkap → `INSPECT` (4 tools + redaksi/masking IP publik WAN + deteksi Double NAT/CGNAT) → `VALIDATE` (termasuk *self-correction* 1–2x saat subnet bentrok WAN) → penolakan `APPLY` tanpa konfirmasi kedua untuk langkah *High Risk* → `APPLY` + `VERIFY` → `DONE`.
  - Skenario kegagalan tengah `APPLY` dan simulasi kegagalan langkah terakhir → memverifikasi seluruh objek bersih kembali via *Ordered Auto-Rollback* dan konfigurasi dasar router tetap utuh.
  - Skenario *external ping warning* saat `VERIFY` → tidak memicu auto-rollback, mengembalikan `DONE_WITH_WARNING` dengan opsi *Re-Test* & *Manual Rollback*.
  - Skenario *concurrency lock* → sesi kedua pada router target yang sama ditolak ramah saat sesi pertama sedang `APPLYING`.
  - Skenario `CHR` (`hasWifi: false`) vs `hAP` (`hasWifi: true`) → memastikan `configure_wifi` otomatis *skipped* pada CHR dan tereksekusi pada hAP.
- **Integration Smoke Test Nyata:** Menjalankan verifikasi koneksi langsung (`GET` → `PUT` → `VERIFY` → `DELETE`) terhadap CHR VirtualBox lokal (melanjutkan prototipe *spike* yang telah lulus pada RouterOS 7.25.3).
- **Golden Prompt Evaluation (Manual / Pre-Release):** Set 10–15 *brief* realistis UMKM terhadap Gemini Flash asli untuk memverifikasi akurasi klasifikasi (`answer`/`clarify`/`plan`), kepatuhan skema Zod, dan kualitas penjelasan Bahasa Indonesia.

### Prior Art di Codebase
- Proyek bersifat *greenfield*; acuan awal satu-satunya saat ini adalah prototipe *spike* koneksi HTTPS REST CHR lokal yang sudah berhasil memverifikasi siklus `GET /system/resource` → `GET /interface` → `PUT /interface/bridge` → read-back → `DELETE` berdasarkan `.id` pada RouterOS v7.25.3.

---

## Out of Scope

Secara eksplisit **tidak dibangun** untuk versi lomba (6 Januari 2027) dan ditempatkan pada Roadmap pasca-lomba:
- *Auto-fix troubleshooting* (hanya *Health Check / Audit* read-only pada v1).
- *SSH Auto-Bootstrap* dan *UDP LAN Auto-Discovery (MNDP port 5678)* — direncanakan sebagai paket **Desktop App / Local Connector (Electron/Tauri)** di v2.
- *Tunnel WireGuard dial-out* otomatis untuk manajemen remote router di balik CGNAT (dijelaskan sebagai arsitektur produksi di Proposal & Pitch Deck).
- Multi-ISP *Load Balancing* (PCC + Mangle + Recursive Failover) dan VLAN Trunking lintas Managed Switch.
- Sistem Hotspot Voucher / integrasi Mikhmon.
- Eksekusi *bulk* / serentak banyak router dalam satu sesi (v1 mendukung banyak router terdaftar, namun 1 sesi fokus pada 1 router target).
- Form penambahan/edit kredensial router dari UI publik (dicegah demi anti-SSRF pada v1).
- Manajemen organisasi/multi-tenant penuh (RBAC tim/perusahaan), OAuth sosial, reset password via email, antarmuka BYOK (*Bring Your Own Key*), dan eksposur sebagai MCP Server eksternal.
- *Dead man's switch* via RouterOS scheduler script (hanya dipertimbangkan sebagai *stretch goal* jika seluruh fitur inti selesai sebelum *feature freeze* 1 Januari).

---

## Further Notes

### Prasyarat Operasional Tim (Paralel dengan Masuk Fase 2)
1. **Pengecekan hAP Fisik (P3 — Mendesak):** Memastikan model, RAM/storage, versi RouterOS (harus v7.1+ untuk REST API), serta jenis paket WiFi (`/interface/wifi` vs `/interface/wireless`).
2. **Pengadaan VPS KVM Murah (P3 — Target Aktif ≤ 20 Desember):** Install CHR v7, aktifkan `www-ssl` + `agent-svc`, dan pastikan stabil minimal hingga 30 Januari 2027.
3. **Administrasi Lomba & Data Primer:** Pastikan pendaftaran reguler selesai sebelum **4 Januari 2027** (Rp79.000/tim), konfirmasi pembagian peran P1/P2/P3, dan lakukan 1–3 wawancara singkat (teknisi/pemilik kos) untuk melengkapi data pasar pada proposal. *(Nama produk telah dikunci: **RForge — Router Forge**.)*

### Kepatuhan Kompetisi (Tech League 2026)
- **Deklarasi AI Wajib:** Seluruh alat AI yang digunakan selama perancangan, brainstorming, dokumentasi, dan pengembangan (Claude, Gemini, Antigravity) wajib dideklarasikan pada Surat Pernyataan Orisinalitas dan Pitch Deck.
- **Data Sintetis:** Seluruh profil kos, kafe, SSID, dan contoh klien pada demo/laporan wajib 100% sintetis.
- **Konsistensi Versi:** Video demo 1-take (90 detik–3 menit) wajib menggunakan commit/versi yang sama dengan repo publik dan live deployment Vercel.
- **Issue Tracker:** Spec ini disimpan lokal di repositori; apabila tim sudah menghubungkan repo GitHub dan ingin mempublikasikan spec/tiket ke GitHub Issues, jalankan `/setup-matt-pocock-skills` terlebih dahulu.
