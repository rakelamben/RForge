# Konteks Proyek: Agen AI untuk Setup MikroTik (Tech League 2026, Software Development)

> Dokumen serah-terima (handoff) untuk agent/asisten lain. Merangkum seluruh sesi diskusi: tujuan, keputusan, rancangan, dan hal yang masih terbuka.
> Tanggal sesi: **14 Desember 2026** (WIB).

---

## 0. Cara membaca dokumen ini

Setiap poin diberi status supaya agent lain tidak salah mengira rekomendasi sebagai keputusan:

| Tanda | Arti |
|---|---|
| ✅ | **Keputusan/fakta dari pengguna** (dinyatakan langsung oleh pengguna) |
| 🔶 | **Rekomendasi Claude** yang pengguna ikuti/setujui secara umum, tetapi belum dikunci rinciannya |
| ❓ | **Terbuka / belum diputuskan / perlu diverifikasi** |

Jika ada konflik antara dokumen ini dan guidebook resmi, **guidebook yang menang**. Panitia bisa mengumumkan perubahan lewat kanal resmi (gdgocipb.com, @gdgoc.ipb).

---

## 1. Pengguna dan preferensi interaksi

- ✅ Pengguna adalah mahasiswa informatika, peran dalam tim disebut **P1** (diasumsikan: frontend + AI/ML + desain/dokumentasi, lihat bagian 3).
- ✅ Berkomunikasi **dalam Bahasa Indonesia, gaya informal dan langsung**. Sebagian besar sesi ini berjalan dalam bahasa Inggris atas pilihan pengguna; sesi berpindah ke Bahasa Indonesia di akhir. Ikuti bahasa pesan terbaru pengguna.
- ✅ Lebih suka **koreksi yang terarah dan penalaran logis** daripada kelengkapan berlebihan; mau dikoreksi bila salah.
- ✅ Ini **agent pertama** yang akan dibangun tim. Pengguna sedang belajar konsep agentic AI (lihat bagian 14), jadi jelaskan istilah teknis dan hindari melompat.
- Gaya tutor yang berhasil: penjelasan singkat + satu contoh konkret + satu pertanyaan cek pemahaman. Pertanyaan abstrak membuat pengguna bingung; analogi konkret (mis. pelayan restoran vs sistem tiket dapur) berhasil.

---

## 2. Kompetisi: Tech League 2026, cabang Software Development

Penyelenggara: Google Developer Group on Campus IPB University. Edisi pertama. Tema: **"Agentic Era: Human-AI Collaboration in the Digital Economy"**.

### 2.1 Syarat teknis wajib produk (guidebook hlm. 7 dan 15)

1. **Beyond text generation**: bukan sekadar chatbot tanya-jawab.
2. **Tool calling / action execution**: agen memanggil API, kueri database, baca/tulis berkas, atau webhook.
3. **Reasoning & task decomposition**: terima instruksi tingkat tinggi, pecah jadi sub-task, eksekusi berurutan/adaptif.
4. **Human-in-the-loop**: wajib ada gerbang persetujuan (approval gate) untuk keputusan kritis sebelum aksi permanen.

Produk harus berupa aplikasi web/mobile/desktop utuh dengan UI dan logika backend, bukan model mentah atau CLI prompt. Platform no-code hanya boleh untuk komponen UI pendukung.

### 2.2 Timeline

| Kegiatan | Tanggal |
|---|---|
| Early bird (Rp69.000/tim) | 7–9 Des 2026 |
| Registrasi reguler (Rp79.000/tim) | 10 Des 2026 – 4 Jan 2027 |
| **Deadline submission karya** | **6 Jan 2027, 23.59 WIB** (server dashboard; telat 1 menit = ditolak) |
| Seleksi preliminary | 7–10 Jan |
| Pengumuman finalis (5 tim) | 11 Jan |
| Voting juara favorit | 11–19 Jan |
| Technical meeting finalis | 12 Jan |
| Deadline pitch deck | 16 Jan, 23.59 WIB |
| **Presentasi final (Zoom)** | **17 Jan 2027** |
| Pengumuman juara | 20 Jan |
| Awarding (offline, biaya sendiri) | 30 Jan |

Karya dikunci pada 6 Jan: tidak boleh mengubah arsitektur, kode, atau fitur inti setelahnya (pemeliharaan seperti restart server, redeploy commit sama, isi ulang kuota API, reset akun demo diperbolehkan).

### 2.3 Deliverable preliminary (semua lewat Dashboard Peserta: league.gdgocipb.com)

- **Proposal teknis** (PDF, maks 10 MB, maks 10 hlm isi tidak termasuk cover, daftar pustaka maks 1 hlm, lampiran maks 5 hlm). Format: Times New Roman (judul 14, isi 12), spasi 1,5, justified, margin kiri 4 / atas 3 / kanan 3 / bawah 3 cm, A4 portrait, cover wajib pakai template resmi, pustaka gaya IEEE, blok kode maks 10 baris (Courier New 10 pt) hanya di lampiran, Bahasa Indonesia baku dengan istilah asing dicetak miring. Isi: Latar Belakang Masalah, Solusi (3–5 fitur utama + pembagian peran agen/manusia), Rancangan Teknis (diagram arsitektur, alur user & agent, spesifikasi integrasi AI, tech stack + versi), Rencana Pengerjaan, Dampak & Keberlanjutan, Kesimpulan & Saran, Daftar Pustaka, Lampiran (3–6 screenshot). Penamaan: `SoftDev_NamaTim_NamaKetua_Proposal`.
- **Poster** (JPG/PNG, 1080×1350 px, rasio 4:5, maks 5 MB) berisi identitas tim, judul, arsitektur/fitur, UI, **QR code** ke preview (tanpa login, aktif sampai 19 Jan 2027).
- **Surat Pernyataan Orisinalitas** (PDF maks 2 MB, template resmi, tanda tangan ketua + meterai digital). **Penggunaan alat AI wajib dideklarasikan di sini.**
- **Repo publik** (GitHub/GitLab) dengan README berisi 9 bagian: project header, key features, tech stack, system prerequisites, environment variables, getting started, usage example, demo credentials, license & acknowledgments.
- **Aplikasi live ter-deploy**, bisa diakses tanpa hambatan otorisasi (atau dengan akun demo) minimal sampai **19 Jan 2027**.
- **Video demo**: 90 detik – 3 menit, min 720p, **satu take berkelanjutan tanpa potongan yang menyembunyikan error**, harus menunjukkan alur pengguna inti, eksekusi agen nyata (tool calling terlihat), dan titik HITL sebelum aksi kritis. Versi harus sama dengan deployment/repo. YouTube Unlisted atau Google Drive.

### 2.4 Rubrik

**Preliminary:** Implementasi Agen AI & Kolaborasi Manusia 25% · Fungsionalitas & Kualitas Teknis 20% · Identifikasi Masalah & Nilai Solusi 20% (termasuk **satu pelanggan utama**) · Arsitektur & Rekayasa Teknis 15% · UI/UX & Poster 10% · Dampak & Keberlanjutan 10%.

**Final:** Demo Live & Eksekusi Agen 30% · Penguasaan Teknis & Tanya Jawab 25% (termasuk code ownership) · Fungsionalitas & Stabilitas 20% · Kualitas Presentasi & Pitch Deck 15% · UI/UX & Kesiapan Pengguna 10%.

### 2.5 Aturan final

10 menit presentasi + live demo, 10 menit tanya jawab; pembimbing dilarang masuk ruang; wajib punya **video cadangan**; bila demo gagal, waktu pemulihan maks 2 menit (timer jalan terus). Pitch deck maks 15 slide, wajib memuat daftar library + lisensi dan deklarasi alat AI. Semua anggota yang presentasi harus bisa menjelaskan kode, alur, arsitektur, dan logika agen secara mendalam.

### 2.6 Orisinalitas dan sanksi

Boleh: proyek lama (belum pernah menang) jika fitur agen dibangun signifikan selama periode lomba dan dideklarasikan; library open-source sesuai lisensi; alat AI (ChatGPT, Copilot, Claude, Gemini) untuk brainstorming/dokumentasi/debugging/refactoring **dengan deklarasi**; data sintetis/open data. Dilarang: menyalin kode tanpa atribusi, membeli/memesan kode jadi, memakai pihak luar untuk logika inti/arsitektur, malware. Sanksi: ringan −5 poin, sedang −15 poin, **berat = diskualifikasi** (mis. plagiarisme, **AI tanpa deklarasi**). Data pribadi orang lain wajib sintetis.

---

## 3. Tim, sumber daya, dan batasan

- ✅ **Tim 3 orang.** Keahlian tim mencakup frontend, AI/ML, desain/dokumentasi, backend, dan jaringan. 🔶 Pembagian yang diasumsikan Claude: **P1** (pengguna) = frontend + agent/LLM + desain/dokumen; **P2** = backend + executor; **P3** = jaringan/MikroTik. ❓ Pengguna belum mengonfirmasi pembagian ini.
- ✅ **Anggota ketiga berpengalaman langsung dengan MikroTik/RouterOS.**
- ✅ Jam kerja fleksibel, **UAS sudah selesai**.
- ✅ Memiliki **satu MikroTik seri hAP** (model pasti dan versi RouterOS **belum dicek**). ✅ Belum pernah mencoba **CHR** (Cloud Hosted Router).
- ✅ Stack: **React** (frontend), **FastAPI** (backend), tim nyaman dengan **Python**.
- ✅ LLM: **Gemini**. Ini agent pertama tim.
- ✅ Anggaran: **utamakan free tier**; dana cadangan "di bawah 200" (diasumsikan **< Rp200.000**, ❓ belum dikonfirmasi satuannya) sebagai mitigasi.
- ✅ Tujuan: **Juara 1–3**, menjadikannya **produk nyata yang dipakai teknisi**, **topik skripsi**, dan **open source**.
- ✅ Kandidat narasumber wawancara: pemilik warnet, guru yang bekerja sebagai IT sekolah, pemilik kos-kosan.
- ❓ Status pendaftaran tim (sudah daftar? sudah bayar? ketua tim siapa?) **tidak pernah ditanyakan**. Registrasi reguler tutup 4 Jan 2027.

---

## 4. Ringkasan 10 pertanyaan strategis dan jawaban pengguna

| # | Topik | Jawaban |
|---|---|---|
| 1 | Tujuan akhir | Entri kompetisi; demo software yang berjalan dan ter-deploy |
| 2 | Kompetisi | Tech League 2026 (guidebook diunggah, lihat bagian 2) |
| 3 | Tim | 3 orang; P3 punya pengalaman MikroTik; jam fleksibel |
| 4 | Lingkungan MikroTik | Punya hAP (versi belum dicek); belum coba CHR |
| 5 | Pelanggan utama | Calon: warnet, guru IT sekolah, pemilik kos. Lalu pengguna mengusulkan **teknisi itu sendiri sebagai pengguna** |
| 6 | Fitur inti | Pilihan **1: setup klien baru dari sebuah brief** |
| 7 | Stack AI & anggaran | Gemini; agent pertama; ingin free tier; cadangan < 200 |
| 8 | Stack tim | React + FastAPI, nyaman Python |
| 9 | Seberapa otonom agen | Pengguna tidak yakin soal praktik terbaik; naluri: semua kontrol benar. Claude merancang tier (bagian 7) |
| 10 | Kesuksesan & masa depan | Juara 1–3; produk nyata; skripsi; open source |

---

## 5. Keputusan produk

### 5.1 Positioning

- 🔶 (diterima pengguna) **Pelanggan utama = teknisi jaringan freelance/junior yang melayani UMKM** (kos, kafe, kantor kecil). Pemilik kos/warnet/sekolah menjadi **klien teknisi** dan sumber bukti sisi permintaan. Alasan: HITL jadi kredibel (teknisi mampu memvalidasi diff; pemilik kos tidak), narasi ekonomi digital lebih jelas (pengganda produktivitas mikro-wirausaha), dan rubrik meminta **satu** pelanggan utama.
- 🔶 Nilai utama: **kecepatan + jaring pengaman** (validasi sebelum apply, verifikasi, rollback otomatis), bukan "teknisi tidak tahu RouterOS".
- Pitch line (usulan): *"Alat agar AI menyentuh MikroTik sudah ada. Yang belum ada adalah lapisan keselamatan yang membuat teknisi berani memercayainya."*
- ❓ Nama produk belum ditentukan.
- ❓ Wawancara belum dilakukan. Angka yang perlu dikumpulkan: waktu setup per klien, biaya per kunjungan teknisi, frekuensi kesalahan konfigurasi, jumlah klien per teknisi per minggu. Tambahkan data pendukung resmi (mis. survei APJII, statistik digitalisasi UMKM).

### 5.2 Ruang lingkup kompetisi

- ✅ **Hanya alur setup** untuk versi kompetisi. Fitur lain masuk roadmap.
- Alur utama (7 langkah): **Brief → Klarifikasi → Inspeksi (read-only) → Rencana (dekomposisi) → Review diff + persetujuan → Apply + verifikasi (rollback bila gagal) → Laporan serah-terima klien.**
- 🔶 **Lima fitur utama untuk proposal** (rubrik/templat meminta 3–5): (1) Brief-to-Plan Agent, (2) Validasi pra-apply + review diff dengan HITL bertingkat, (3) Apply aman dengan verifikasi & auto-rollback, (4) Laporan serah-terima otomatis, (5) Registri klien/router + audit trail.
- **Ditunda ke roadmap:** troubleshooting, operasi multi-klien/bulk, billing voucher hotspot.
- 🔶 Stretch (hanya jika minggu hardening selesai lebih cepat): tombol **Health Check** read-only.

### 5.3 Input / Proses / Output

**Input:** brief teks teknisi (mis. "Kos 12 kamar, 10 Mbps per kamar, WiFi tamu terpisah, blokir torrent, WAN di ether1"), profil klien, router target, jawaban klarifikasi, dan state router saat ini (dibaca otomatis).

**Proses:** (1) parse + klarifikasi [LLM] → (2) inspeksi via tool baca [LLM memanggil, kode mengeksekusi] → (3) rencana JSON berisi intent bertipe [LLM] → (4) validasi [kode] → (5) review manusia [manusia] → (6) apply dengan snapshot + dead man's switch [kode] → (7) verifikasi read-back + cek fungsional [kode, LLM untuk penjelasan] → (8) laporan [LLM + kode].

**Output:** router terkonfigurasi dan terverifikasi; log eksekusi (tiap tool call); catatan persetujuan; laporan serah-terima (PDF/Markdown: peta jaringan, subnet, bandwidth per kamar, ringkasan firewall, cara membatalkan); laporan rollback bila gagal.

Contoh rencana (intent bertipe):

```json
[{"intent":"create_bridge","name":"br-penghuni","ports":["ether2","ether3"]},
 {"intent":"add_ip","interface":"br-penghuni","address":"192.168.10.1/24"},
 {"intent":"add_dhcp","interface":"br-penghuni","pool":"192.168.10.10-192.168.10.250"},
 {"intent":"add_queue","target":"192.168.10.0/24","max_limit":"10M/10M","per_host":true},
 {"intent":"add_firewall_rule","chain":"forward","action":"drop","match":"p2p","risk":"high"}]
```

---

## 6. Arsitektur

### 6.1 Gambaran besar

```
Teknisi (browser)
   └─> React frontend (Vercel): brief, diff view, approve, log eksekusi
         └─> FastAPI backend
               ├─ Agent planner  ── Gemini API (LLM)
               ├─ Validator (kode): skema, aturan keselamatan, tier risiko
               ├─ Approval gate (kode + manusia)
               ├─ Executor (kode): compile intent -> REST RouterOS, snapshot, tag
               ├─ Verifier (kode): read-back, cek fungsional, rollback
               ├─ Report generator (LLM + kode)
               └─ Supabase: clients, routers, sessions, plans, plan_steps,
                  approvals, tool_calls (audit), snapshots, reports
                          │ HTTPS REST (RouterOS v7.1+)
                  ┌───────┴────────┐
              CHR sandbox       hAP fisik
            (VM cloud, juri)   (video & final)
```

Warna konseptual: hanya **Agent planner (dan teks laporan)** yang memakai LLM; semua yang mengubah router adalah **kode deterministik**.

### 6.2 Pola agentik 🔶 (direkomendasikan, diterima pengguna)

**Plan-then-execute sebagai state machine eksplisit**, bukan loop ReAct bebas:

```
BRIEF -> CLARIFY -> INSPECT -> PLAN -> VALIDATE -> AWAIT_APPROVAL
      -> APPLY -> VERIFY -> REPORT -> DONE
                     \-> ROLLBACK -> (RETRY_PLAN | FAILED)
```

- State per sesi disimpan di Supabase. Backend stateless: setelah `AWAIT_APPROVAL` request selesai; endpoint approve terpisah memuat sesi dan melanjutkan ke `APPLY`. Ini membuat HITL tahan restart/cold start.
- LLM hanya dipanggil untuk 3 hal sempit: (1) klarifikasi + inspeksi + rencana (dibatasi maks ±8 tool call, ±10 iterasi; fase inspeksi pakai function calling, fase rencana pakai structured output dengan skema Pydantic `Plan`), (2) perbaikan rencana bila validator menolak (maks 2 percobaan), (3) penjelasan kegagalan dan teks laporan.
- ❓ Verifikasi sejak awal: sebagian model Gemini secara historis tidak mengizinkan function calling dan response schema dalam satu request. Uji model yang dipilih (pilih model Flash yang **stabil**, bukan preview).

Pseudokode inti:

```python
def run_session(session):
    if session.state == "INSPECT":
        facts = llm_inspect(session.brief, tools=READ_TOOLS, max_calls=8)
        session.save(facts, state="PLAN")
    if session.state == "PLAN":
        for attempt in range(3):
            plan = llm_plan(session.brief, session.facts, schema=Plan)
            errors = validate(plan, session.facts)
            if not errors:
                session.save(plan, state="AWAIT_APPROVAL"); return
            session.facts.add_feedback(errors)
        session.fail("Could not produce a valid plan")

def on_approve(session):                      # endpoint HTTP terpisah
    snapshot = take_snapshot(session.plan)
    arm_dead_mans_switch(session.id)
    for step in session.plan.steps:
        result = apply(compile(step), tag=session.id)
        if not result.ok: return rollback(session, reason=result)
    report = verify(session.plan)
    if report.ok: disarm_dead_mans_switch(session.id); finish(session)
    else: rollback(session, reason=report)
```

### 6.3 Keputusan framework

- 🔶 **Pakai SDK `google-genai` biasa + loop buatan sendiri (~200 baris).** Alasan: ini agent pertama, loop kecil, dan 25% skor final adalah penguasaan teknis/code ownership.
- Alternatif: **Google ADK** (Python, fitur tool-confirmation untuk HITL; catatan: rilis 2.0 punya breaking changes dari 1.x dan fitur konfirmasi dilaporkan eksperimental serta ada keterbatasan pada beberapa backend sesi persisten, ❓ cek status terbaru) atau **LangGraph** (graf + interrupt cocok untuk HITL tapi abstraksi tambahan). **Hindari LangChain klasik.** Karena intent schema dan executor independen dari framework, berpindah ke ADK sebagai fallback tidak menyentuh bagian tersebut.
- Guardrail agen: batas tool call/iterasi/token/waktu; temperature rendah untuk rencana yang repeatable; **data dari router diperlakukan tidak tepercaya** (nama interface, comment, hostname DHCP bisa berisi teks injeksi; LLM hanya bisa mengeluarkan intent bertipe sehingga tidak bisa meningkatkan aksi); log setiap panggilan LLM/tool; set **golden test** 10–15 brief realistis terhadap router mock.

### 6.4 Struktur repo yang disarankan

```
/frontend            React (Vite)
/backend
  /api               rute FastAPI
  /agent             prompt, planner, loop Gemini
  /intents           skema Pydantic (kontrak intent)
  /compiler          intent -> panggilan REST RouterOS
  /validator         aturan keselamatan & kebijakan
  /executor          apply, verify, rollback
  /routers           RouterClient (real + mock)
  /reports           generator laporan serah-terima
/docs                diagram arsitektur, ADR, draf proposal
```

`/intents` adalah **kontrak antar tiga anggota**; sebaiknya dibekukan versi pertamanya di akhir minggu 1.

---

## 7. Keamanan dan human-in-the-loop

| Tier | Contoh | Perilaku |
|---|---|---|
| Baca | cek interface, lease, rules | otomatis, tampil di log |
| Tulis normal | bridge, DHCP, queue, address list | satu persetujuan tingkat rencana lewat diff |
| Tulis berisiko tinggi | firewall chain `input`, apa pun yang menyentuh interface manajemen | konfirmasi kedua eksplisit + catatan risiko bahasa sederhana |
| Diblokir | menonaktifkan interface manajemen/layanan REST, hapus user admin, reset sistem | **ditolak oleh kode**, apa pun yang diusulkan LLM |

Prinsip: **"Keselamatan hidup di kode, bukan di prompt."** LLM boleh *menjelaskan* risiko, tetapi **kode yang menentukan tier**.

Mekanisme:
- **Snapshot** state objek yang akan disentuh sebelum apply.
- **Dead man's switch**: jadwalkan task scheduler RouterOS yang menghapus semua objek ber-tag `agent:<session_id>` setelah N menit; batalkan hanya setelah verifikasi lulus. Jika backend/koneksi putus saat apply, router membersihkan dirinya.
- **Auto-rollback** segera saat gagal, lalu laporkan dan tanya teknisi.
- **Tagging**: setiap objek yang dibuat agen diberi `comment=agent:<session_id>` sehingga rollback/reset sandbox = hapus berdasarkan tag.
- **Kunci konkurensi**: satu apply per router pada satu waktu (juri bisa menguji bersamaan).
- Tombol **Reset sandbox** untuk juri + reset otomatis berkala.
- **Allowlist path/metode** di dalam `RouterClient` (menolak mis. `/system/reset-configuration`, perubahan `/user` atau `/ip/service`).

---

## 8. Menghubungkan agen ke router

Agen **tidak** bicara langsung ke router: React → FastAPI → HTTPS REST → RouterOS. Gemini hanya memilih tool dan argumen; kode backend memegang kredensial dan melakukan request.

Persiapan router (🔶 untuk P3, ❓ nama policy dan perintah perlu diuji pada versi RouterOS yang dipakai):

```
/user group add name=agent-grp policy=read,write,api,rest-api,test
/user add name=agent-svc group=agent-grp password=STRONG_PASS address=BACKEND_IP/32
/certificate add name=api-cert common-name=router-api
/certificate sign api-cert
/ip service set www-ssl certificate=api-cert disabled=no address=BACKEND_IP/32
/ip service set www disabled=yes
```

Pemetaan REST RouterOS v7.1+: `GET /rest/<menu>` (baca), `PUT` (tambah), `PATCH /rest/<menu>/<id>` (ubah), `DELETE /rest/<menu>/<id>` (hapus), `POST /rest/<perintah>` (jalankan, mis. ping). Autentikasi HTTP Basic di atas HTTPS; sertifikat self-signed sebaiknya di-pin.

Kerangka `RouterClient` (httpx): metode `get`, `add`, `remove`, `run`. Tool baca diekspos ke Gemini (mis. `get_interfaces`). **Tool tulis tidak diekspos ke Gemini**: Gemini hanya menaruh intent di rencana; setelah persetujuan, compiler mengeksekusinya.

Menjangkau router:
- **CHR di VM cloud**: IP publik, dibatasi ke IP backend (port 443 saja).
- **hAP di rumah (di belakang NAT)**: untuk dev/video, jalankan backend di laptop pada LAN hAP; untuk backend cloud, hAP membuka **tunnel WireGuard keluar** ke CHR/VPS. Pola ini juga arsitektur produk nyata (router klien di belakang NAT, dial-out ke server).

**Checkpoint minggu 1:** dari backend yang ter-deploy, `GET /rest/system/resource` ke CHR mengembalikan versi dan uptime.

---

## 9. Sandbox juri, CHR, dan verifikasi "benar-benar jalan"

- 🔶 **Sandbox juri = CHR** (RouterOS asli). **Packet Tracer tidak bisa dipakai** (simulator Cisco, tanpa API, tidak bisa dijangkau backend). **Mock/simulator buatan sendiri** hanya sebagai **cadangan darurat** di balik antarmuka yang sama: `RouterClient` punya implementasi `RealRouterClient` dan `MockRouterClient`; mock juga jadi test double. Jika mock dipakai untuk demo publik, beri label jelas "Simulation mode".
- ⚠️ **CHR tidak punya WiFi** (hanya ethernet virtual). Intent WiFi/SSID hanya berlaku di hAP; compiler harus tahu jenis router target dan melewati/menyesuaikan intent WiFi. Rancang ini sejak awal.
- **Verifikasi 3 level:**
  1. **Verifikasi konfigurasi** (CHR dan hAP): read-back dibandingkan dengan rencana.
  2. **Cek fungsional dari sisi router** (CHR dan hAP): ping ke internet dengan `src-address` gateway subnet baru, cek DNS, cek DHCP terikat ke interface/pool yang benar. Tampilkan "Verification Report" dengan centang hijau.
  3. **Bukti sisi klien** (hAP): perangkat nyata terhubung, dapat IP dari pool, bisa browsing, speed test ±10 Mbps, torrent gagal. Rekam di video (mis. mirror layar HP dengan scrcpy).
- Di sandbox juri tampilkan catatan: *"Sandbox tanpa klien fisik; bukti end-to-end pada perangkat nyata ada di video demo."* Kejujuran ini dinilai sebagai kedewasaan rekayasa.
- Stretch (jangan di jalur kritis): kontainer klien uji di dalam RouterOS v7 (butuh paket container, device-mode, RAM/disk).

---

## 10. Hosting free tier dan risikonya

| Komponen | Tempat |
|---|---|
| Frontend React | Vercel (free) |
| Backend FastAPI | VM gratis #2 (mis. Oracle Always Free atau free tier GCP) atau Render + keep-alive |
| CHR sandbox | VM gratis #1 (**CHR memakai seluruh VM**; butuh menimpa disk, agak merepotkan pertama kali; biasanya perlu kartu untuk verifikasi) |
| hAP | di meja, LAN langsung atau WireGuard |
| Database | Supabase free tier |
| LLM | Gemini API (model Flash stabil) |

Risiko dan mitigasi:
1. **Backend tidur** pada host gratis (request pertama bisa 30–60 detik): keep-alive saat pekan penjurian, loading state yang menjelaskan, atau host di VM yang selalu hidup.
2. **Rate limit Gemini** saat beberapa juri menguji bersamaan: loop ramping (rencana sekali), cache, tangani 429 dengan retry + pesan ramah. Limit sebenarnya tergantung model/tier dan **dilihat di Google AI Studio** (❓ cek angka aktual). Opsional: aktifkan billing dengan batas anggaran ketat hanya untuk 6–19 Jan sebagai asuransi.
3. **CHR gagal di-host gratis:** siapkan plan B VPS murah (sekitar harga beberapa gelas kopi per bulan). Tugaskan P3 sejak minggu 1.

---

## 11. Prior art dan diferensiasi

- **Juniper Marvis** (asisten AI jaringan enterprise): otomatisasi dan verifikasi hasil aksi, tetapi untuk tim NOC enterprise dengan perangkat Juniper/Mist; bukan MikroTik, bukan UMKM; fokus operasi/troubleshooting.
- **Server MCP MikroTik open-source**, termasuk `https://github.com/wiresage/mikrotik-mcp` (lisensi MIT; sebelumnya di bawah pemilik lain, punya inventori multi-perangkat dan tes integrasi dengan kontainer RouterOS): **alat developer** yang berjalan di klien AI (Claude/Cursor), tanpa rencana terstruktur, validasi pra-apply, diff untuk teknisi, laporan verifikasi, maupun rollback; persetujuan didelegasikan ke klien MCP. Diskusi forum MikroTik menunjukkan skeptisisme terhadap LLM mengelola infrastruktur; itulah celah yang diisi produk ini.
- Alat non-AI yang dipakai teknisi (dari pengetahuan umum, tidak diverifikasi dalam sesi): template/skrip WinBox, koleksi RouterOS untuk Ansible, Mikhmon (voucher hotspot).
- ✅ **Keputusan: JANGAN membangun agen di atas MCP tersebut.** Tulis `RouterClient` tipis sendiri. Alasan: model keselamatannya berlawanan (LLM menulis langsung vs. LLM hanya mengusulkan); MCP tidak diperlukan karena backend adalah satu-satunya klien dan Gemini bisa memanggil fungsi Python langsung; merugikan skor code ownership dan melemahkan diferensiasi; permukaan aksi lebih besar. Pakai sebagai **contekan** sintaks/field RouterOS dan pelajari pendekatan tes kontainernya (cek lisensi), dan jadikan **roadmap**: ekspos tool baca tervalidasi sendiri sebagai server MCP kelak.
- Jika ada kode yang dipakai ulang: MIT mewajibkan menyimpan pemberitahuan hak cipta; cantumkan lisensi di pitch deck dan atribusi sumber di proposal. Hindari klaim "pertama di dunia"; gunakan "kami belum menemukan solusi yang menggabungkan X, Y, Z untuk pengguna ini".

Usulan tabel perbandingan untuk proposal: Marvis vs MCP MikroTik vs skrip/template vs produk ini, pada kolom target pengguna, dukungan MikroTik, rencana dari brief, validasi pra-apply, persetujuan manusia, verifikasi + rollback, biaya.

---

## 12. Rencana waktu (DIPERBARUI per 14 Des 2026)

> **Koreksi:** pada diskusi sebelumnya, jadwal dihitung seolah hari ini 10 Des (±27 hari). Hari ini sebenarnya **14 Des**, jadi sisa waktu ke deadline 6 Jan hanya **±23 hari**. Jadwal di bawah sudah disesuaikan; fase build kira-kira 3 minggu.

| Fase | Tanggal | Isi |
|---|---|---|
| Minggu 1: fondasi dan penghapusan risiko | 14–20 Des | P3: CHR berjalan di VM gratis, REST jalan, cek versi hAP. Semua: wawancara. P2: skeleton FastAPI, skema Supabase, `RouterClient` + tool baca. P1: spike function calling Gemini membaca state router nyata. **Gerbang 20 Des:** agen bisa membaca konfigurasi CHR. Jika hosting CHR gagal, pindah ke plan B segera. Bekukan v1 `/intents`. |
| Minggu 2: inti loop | 21–27 Des | Skema rencana, compiler (P3 menjamin kebenaran pemetaan intent → RouterOS), validator, apply/verify, tagging, rollback, dead man's switch; P1 membangun UI diff dan persetujuan. |
| Minggu 3: hardening | 28 Des – 1 Jan | Jalankan alur utama 30+ kali di CHR dan hAP; error handling; penanganan 429; kunci konkurensi; reset sandbox; akun demo; laporan serah-terima; polish UI. **Feature freeze 1 Jan.** |
| Minggu 4: kemas dan kirim | 2–5 Jan | Proposal (Bahasa Indonesia sesuai format), README 9 bagian, poster + QR, video satu take (latihan ≥5 kali), surat orisinalitas (deklarasi AI!). **Kirim 5 Jan**, bukan 6 Jan. |
| Final | 12–17 Jan | Technical meeting 12 Jan, pitch deck sebelum 16 Jan, video cadangan, perangkat cadangan, mock Q&A. |

❓ Registrasi harus selesai paling lambat 4 Jan (Rp79.000/tim): konfirmasi statusnya. Early bird sudah lewat.

Alur demo/video (≤3 menit, satu take): brief diketik → satu pertanyaan klarifikasi → tool baca terlihat → checklist rencana → diff → **konfirmasi kedua untuk langkah firewall berisiko** → apply dengan progres live → verifikasi lulus → laporan serah-terima → (bila memungkinkan) satu kegagalan sengaja yang memicu rollback otomatis → HP terhubung ke jaringan hAP + speed test terbatas ±10 Mbps.

Persiapan tanya jawab (semua anggota harus bisa menjawab, termasuk tentang kode yang bukan miliknya): kenapa tidak skrip/template saja; apa yang mencegah LLM menjalankan perintah berbahaya; apa yang terjadi bila koneksi putus saat apply; bagaimana menangani prompt injection; kenapa plan-then-execute dan bukan ReAct; biaya Gemini per setup.

---

## 13. Kepatuhan dan risiko yang harus dijaga

- **Deklarasikan penggunaan alat AI** (termasuk sesi brainstorming ini dengan Claude) di Surat Pernyataan Orisinalitas; AI tanpa deklarasi = pelanggaran berat/diskualifikasi.
- Daftar semua library + lisensi di pitch deck; atribusi untuk kode/sumber pihak ketiga.
- Data klien harus **sintetis**; jangan pakai data nyata tanpa persetujuan tertulis.
- Proposal wajib Bahasa Indonesia baku, istilah asing dimiringkan; patuhi format cover/margin/font.
- Setelah 6 Jan karya dikunci; jaga aplikasi tetap hidup sampai 19 Jan (dan sebaiknya sampai awarding 30 Jan).
- **Kelemahan yang perlu diantisipasi:** (a) tautan ke "ekonomi digital" tidak langsung, tulis rantainya eksplisit di paragraf pertama proposal; (b) juri awam MikroTik: tunjukkan efek nyata (HP dapat IP, speed test terbatas) bukan hanya baris konfigurasi; (c) pertanyaan "kenapa teknisi butuh AI": siapkan kutipan teknisi nyata dari wawancara; (d) risiko eksekusi (agent pertama, waktu singkat): gerbang minggu 1, cakupan sempit, dan sederhanakan bila terlambat alih-alih menambah fitur; (e) LLM bisa mengusulkan konfigurasi naif: P3 wajib memiliki kebenaran intent dan menguji skenario utama berkali-kali.

---

## 14. Pasca-kompetisi

- ✅ **Open source**: pilih lisensi (MIT atau Apache-2.0) sejak awal; jangan commit rahasia.
- ✅ **Produk nyata**: validasi dengan teknisi sungguhan (mulai dari jaringan P3); roadmap: mode troubleshooting, multi-router, model freemium untuk teknisi; arsitektur produksi dengan tunnel WireGuard dari router klien.
- ✅ **Skripsi**: bentuk penelitian yang disarankan Claude: evaluasi terkendali (waktu setup, tingkat kesalahan konfigurasi, skor SUS) dengan vs. tanpa agen, partisipan teknisi. ❓ Pengguna juga punya proposal skripsi lain (DSS pemilihan framework dengan Fuzzy AHP-VIKOR); perlu memilih satu dan memastikan kebijakan fakultas tentang proyek kompetisi sebagai skripsi.

---

## 15. Status pembelajaran konsep (untuk agent yang melanjutkan peran tutor)

Pengguna meminta dijelaskan apa itu agentic AI dan apa itu LangChain dkk. Poin yang sudah dijelaskan:

- Agen = sistem yang mengejar tujuan lewat aksi dalam **loop** (LLM memilih aksi → tool berjalan → hasil kembali ke LLM → ulangi). Empat bahan: tujuan, tool, loop, state + batas/guardrail. Otonomi adalah spektrum; desain proyek ini sengaja di sisi aman (LLM mengusulkan, kode memvalidasi/mengeksekusi).
- Framework (LangChain, LlamaIndex, LangGraph, Google ADK, CrewAI, AutoGen, SDK vendor, n8n/Flowise/Dify, dan MCP sebagai protokol) hanya mengurus "pipa" di sekitar loop yang sama.

Latihan klasifikasi "agent memutuskan" vs "kode biasa":
1. Cek tumpang tindih subnet → **kode** (benar). 
2. Memilih pertanyaan klarifikasi → **agent/LLM** (benar). 
3. Memutuskan apakah aturan firewall cukup berisiko untuk konfirmasi kedua → jawaban pengguna "agent" **kurang tepat**; yang benar **kode** (tier risiko ditetapkan aturan pasti; LLM boleh menjelaskan risiko, bukan menentukan tier). Alasan pengguna ("perlu eksekusi dan loop balik hasil") bukan pembeda, karena keduanya ada di dalam loop; pembedanya adalah ada/tidaknya aturan pasti.

**Pertanyaan yang menunggu jawaban:** "Tulis satu aturan konkret agar kode menandai sebuah langkah sebagai berisiko tinggi." (Aturan dari pengalaman teman jaringan juga boleh.)

---

## 16. Tindakan lanjutan yang ditawarkan / langkah berikutnya

- Menulis versi pertama skema `Plan` dan intent dalam **Pydantic** (kontrak `/intents`).
- Diagram sekuens satu run penuh, termasuk jalur kegagalan dan rollback (untuk proposal).
- Kerangka proposal (Bahasa Indonesia, sesuai bagian isi A–I) dan README 9 bagian.
- Daftar tugas minggu 1 per anggota; daftar pertanyaan wawancara teknisi dan pemilik kos.
- Mengubah dokumen ini menjadi Claude Doc untuk dibagikan ke tim.

---

## 17. Hal yang perlu diverifikasi sebelum dipercaya

- Angka limit free tier Gemini dan model yang dipakai (lihat AI Studio); apakah function calling + response schema bisa digabung pada model terpilih.
- Kebijakan free tier host (Oracle/GCP/Render/Vercel/Supabase): kuota, kebutuhan kartu, perilaku sleep.
- Nama policy `rest-api` dan perintah sertifikat/layanan RouterOS pada versi hAP yang dipakai (v7.1+ untuk REST); model hAP dan RAM-nya.
- Status terkini Google ADK (breaking changes, fitur konfirmasi) bila dipertimbangkan sebagai fallback.
- Detail repo `wiresage/mikrotik-mcp` (hasil fetch memakai salinan tersimpan bertanggal Oktober 2026).
- Satuan anggaran "< 200" (diasumsikan Rp200 ribu).
- Seluruh persyaratan guidebook: baca ulang PDF resmi dan kanal panitia; panitia dapat mengubah jadwal/aturan.
