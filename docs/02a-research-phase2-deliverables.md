# Riset Fase 2 (System Design): Standar Industri, Artefak Khusus Agentic AI, UI Design System & Blueprint Pragmatis 21 Hari

> **Konteks Proyek:** Agen AI Setup MikroTik (Workspace 2-Panel, *Unified Plan-then-Execute Agent*)  
> **Tim & Tenggat:** 3 Orang (P1/P2/P3) · 21 Hari menuju *Deadline Submission* **6 Januari 2027** (Target kirim: **5 Januari 2027**, *Feature Freeze*: **1 Januari 2027**)  
> **Acuan Proyek:** [`docs/01-spec.md`](./01-spec.md) & [`mikrotik-agent-context.md`](../mikrotik-agent-context.md)  
> **Target Lomba:** Tech League 2026 — Software Development (GDG on Campus IPB)

---

## Ringkasan Eksekutif

Dalam alur *Modern Waterfall* dengan tenggat ketat **21 hari** (dan hanya ~15–16 hari menuju *feature freeze*), **Fase 2 (*System Design*)** bukan ajang menulis dokumen akademis setebal 50 halaman, melainkan **membangun kontrak tunggal (*single source of truth*)** yang memenuhi dua tujuan sekaligus (*double-duty*):

1. **Menjadi *blueprint* paralel untuk coding P1, P2, dan P3** (membekukan kontrak data, state machine, skema Zod, tabel Neon, batas keamanan, dan komponen UI sehingga ketiganya bisa langsung coding paralel tanpa saling tunggu).
2. **Langsung dipakai ulang (*copy-paste ready*) ke Proposal Teknis & Pitch Deck Tech League 2026**, yang secara eksplisit mewajibkan **diagram arsitektur, alur *user* & *agent*, spesifikasi integrasi AI, *tech stack* + versi, dan pembagian peran agen/manusia** (bobot *Arsitektur & Rekayasa Teknis* 15% + *Implementasi Agen AI & Kolaborasi Manusia* 25% di Preliminary, serta *Penguasaan Teknis & Code Ownership* 25% di Final).

Riset ini mensintesis sumber primer standar rekayasa perangkat lunak (**C4 Model, arc42, IEEE 1016, ISO/IEC/IEEE 42010, OMG UML 2.5.1, Cognitect ADR**), panduan rekayasa *Agentic AI* terkini (**Anthropic Engineering, Google Cloud Architecture Center, OpenAI Agents Guide, OWASP Top 10 LLM/Agentic, NIST AI RMF 600-1**), serta pedoman desain interaksi AI (**Google PAIR, Microsoft HAX, W3C Design Tokens, shadcn/ui**), lalu menyaringnya menjadi **Blueprint 3-Tier** yang realistis dieksekusi dalam **1–2 hari** untuk proyek ini.

---

## 1. Standar Arsitektur Perangkat Lunak & *System Design* (Modern Waterfall Fase 2)

### 1.1 Sumber Primer & Perannya Masing-Masing

| Standar / Model | Pemilik / Sumber Primer | Inti Konsep & Kegunaan di Fase 2 | Sikap Pragmatis untuk Tim 3 Orang |
|---|---|---|---|
| **C4 Model** | Simon Brown ([c4model.com](https://c4model.com/)) | Hierarki 4 level abstraksi layaknya zoom peta: **L1 System Context** (aktor & sistem eksternal), **L2 Container** (aplikasi web, API, DB, target router), **L3 Component** (modul internal seperti Planner, Validator, Compiler, Executor), **L4 Code** (kelas/fungsi) + diagram pendukung (*Dynamic* & *Deployment*). | Simon Brown sendiri menyatakan **L1 + L2 sudah cukup untuk mayoritas tim**; buat **L3** hanya untuk container inti yang kompleks (backend agent kita), dan **jangan pernah menggambar L4 secara manual**. |
| **arc42** | Gernot Starke & Peter Hruschka ([arc42.org](https://arc42.org/)) | Template dokumentasi arsitektur perangkat lunak paling pragmatis dengan **12 seksi standar**: (1) Intro & Goals, (2) Constraints, (3) Context & Scope, (4) Solution Strategy, (5) Building Block View, (6) Runtime View, (7) Deployment View, (8) Crosscutting Concepts, (9) Architecture Decisions, (10) Quality Requirements, (11) Risks & Tech Debt, (12) Glossary. | Gunakan secara **selektif (*pick-and-choose*)**. Untuk proyek ini, seksi paling bernilai tinggi adalah **#3 Context, #5 Building Block, #6 Runtime, #7 Deployment, #8 Crosscutting (Security/Redaction/Locking), #9 Decisions**. |
| **IEEE Std 1016-2009 & ISO/IEC/IEEE 42010:2022** | IEEE / ISO ([IEEE 1016](https://standards.ieee.org/ieee/1016/4507/), [ISO/IEC/IEEE 42010](https://www.iso.org/standard/74393.html)) | **ISO 42010** mendefinisikan metamodel deskripsi arsitektur berbasis *Stakeholders → Concerns → Viewpoints → Views*. **IEEE 1016** menspesifikasikan isi *Software Design Description (SDD)* melalui *design views* (komposisi, antarmuka, perilaku, data). | Ambil prinsip intinya: **setiap diagram/dokumen harus menjawab *concern* pemangku kepentingan nyata** (Juri Lomba, Developer P1/P2/P3, Audit Keamanan). Jangan buat *view* hanya demi formalitas. |
| **OMG UML 2.5.1** | Object Management Group ([omg.org/spec/UML/2.5.1](https://www.omg.org/spec/UML/2.5.1)) | Mendefinisikan taksonomi baku **14 jenis diagram** (7 *Structure* + 7 *Behavior*). Tidak semua relevan untuk aplikasi web modern. | Hanya **3 diagram UML** yang *high-leverage* di sini: **Sequence Diagram** (alur sinkron/asinkron + *rollback*), **State Machine Diagram** (siklus sesi + jeda HITL), dan **Deployment Diagram** (topologi cloud ↔ router). Tambahkan **ERD (non-UML)** untuk 3 tabel Neon. |
| **Architecture Decision Records (ADRs)** | Michael Nygard, Cognitect ([Documenting Architecture Decisions](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions)) | Catatan keputusan arsitektur ringkas yang disimpan di repositori bersama kode dengan 5 bagian: **Title, Status, Context, Decision, Consequences**. | **Sangat bernilai tinggi untuk Final Lomba** (bobot 25% Tanya Jawab & *Code Ownership*). Menyimpan 5–7 keputusan kunci (mengapa *Plan-then-Execute* bukan ReAct, mengapa tanpa MCP/LangChain, mengapa Next.js + Neon, mengapa *Policy-Based Firewall Intents*) membuat seluruh anggota tim siap menjawab pertanyaan juri secara konsisten. |

### 1.2 Perbedaan Tegas: *High-Level Design* (HLD) vs *Low-Level Design* (LLD)

Merujuk pada pemetaan *viewpoint* dalam **IEEE Std 1016-2009**, fase desain terbagi menjadi dua tingkat abstraksi yang memiliki audiens dan tujuan berbeda:

| Aspek | *High-Level Design* (HLD) — "Tampilan Makro" | *Low-Level Design* (LLD) — "Tampilan Mikro / Siap Coding" |
|---|---|---|
| **Cakupan** | Seluruh sistem, batas eksternal, subsistem utama, dan topologi infrastruktur. | Detail internal modul kritis, kontrak tipe data, skema database, endpoint HTTP, dan logika deterministik. |
| **Pertanyaan yang Dijawab** | Komponen apa saja yang ada? Bagaimana mereka berkomunikasi? Bagaimana sistem di-deploy dan diamankan? | Seperti apa struktur JSON persisnya? Tabel dan kolom DB apa saja? Apa *exact payload* REST RouterOS? Bagaimana urutan *rollback*? |
| **Artefak Utama** | C4 L1/L2 (Context & Container), Deployment Diagram, Sequence Diagram alur inti, Tech Stack & Versi, ADR. | Skema Zod (`Plan`, 8 *Intents*, 4 *Read Tools*), ERD/DDL PostgreSQL (Neon), Kontrak API Route Next.js, Tabel Transisi State Machine, Pemetaan *Intent → RouterOS REST*, Aturan Validator. |
| **Audiens Utama** | Juri Preliminary & Final, Proposal Teknis, Poster, Pitch Deck, seluruh anggota tim. | Developer (P1 Frontend/Agent, P2 Backend/Executor, P3 MikroTik/Compiler) dan *Test Suite*. |
| **Mana yang *High-Leverage* di Proyek Ini?** | **100% terpakai ulang** di Proposal Teknis (Bab Rancangan Teknis) dan Poster. | Hanya buat LLD pada **titik temu (*seams*) antar anggota tim** (kontrak Zod, DDL Neon, API Routes, Compiler mapping RouterOS) — **bukan** diagram kelas internal atau pseudocode fungsi sepele. |

---

## 2. Artefak *System Design* Khusus *Agentic AI* (Panduan Primer 2025–2026)

*Software design* tradisional mengasumsikan seluruh komponen bersifat **deterministik** (input sama → output sama). Pada sistem *Agentic AI*, sebagian kontrol didelegasikan ke model probabilistik (LLM) yang berinteraksi dengan dunia nyata melalui *tools*. Karena itu, panduan primer 2025–2026 dari Anthropic, Google Cloud, OpenAI, OWASP, dan NIST menuntut **7 artefak desain tambahan** yang tidak tercakup oleh UML/SDD klasik.

### 2.1 Fondasi Sumber Primer *Agentic AI*

1. **Anthropic Engineering — *"Building Effective Agents"* & *"Effective Context Engineering for AI Agents"*** ([anthropic.com/engineering](https://www.anthropic.com/engineering/building-effective-agents)):
   - Membedakan tegas antara **Workflows** (LLM & *tools* diorkestrasi lewat jalur kode yang telah ditentukan) dan **Agents** (LLM secara dinamis menentukan pemanggilan *tool*). Arsitektur kita di `docs/01-spec.md` adalah kombinasi hibrida terbaik menurut panduan ini: **Agent ringan terbatas pada fase `INSPECT`** (memilih dari 4 *read tools* domain), dibungkus oleh **Workflow *Plan-then-Execute* deterministik** dengan pola ***Evaluator-Optimizer*** pada loop validasi (Validator menolak → Planner memperbaiki maks 2x).
   - **Context Engineering** menekankan pengelolaan *attention budget* untuk mencegah ***context rot*** (penurunan akurasi saat riwayat chat makin panjang). Pola ***Canonical State Replacement*** di spesifikasi kita (mengirim hanya `router_facts` + `current_plan` + 1 instruksi revisi, bukan riwayat chat mentah) selaras 100% dengan praktik terbaik Anthropic.
   - Menekankan perlunya **Agent Evals** berbasis kasus dunia nyata dan mode kegagalan representatif, bukan sekadar uji coba acak.

2. **Google Cloud Architecture Center — *Agentic AI Design Patterns*** ([cloud.google.com/architecture](https://cloud.google.com/architecture)):
   - Memetakan pola eksekusi inti (*Single-Agent*, *Sequential/Pipeline*, *Loop/Iterative*) dan mewajibkan pemisahan tegas antara lapisan **Orkestrasi & State Persisten** (serverless stateless + DB PostgreSQL), **Reasoning Engine** (Gemini), dan **Security & Governance Layer** (sanitasi input/output dan pemisahan otorisasi aksi).

3. **OpenAI — *"A Practical Guide to Building Agents"*** ([PDF resmi OpenAI](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf)):
   - Menetapkan prinsip *minimal well-defined tools*, memindahkan logika deterministik ke kode untuk menekan halusinasi, serta menerapkan pertahanan berlapis: **Input Guardrails**, **Execution/Output Guardrails**, dan **Human Intervention** untuk aksi berdampak tinggi atau tidak dapat dibatalkan, disertai *Guardrail Evaluation* berkala.

4. **OWASP GenAI Security Project — *OWASP Top 10 for LLM Applications (2025)* & *OWASP Top 10 for Agentic Applications*** ([genai.owasp.org](https://genai.owasp.org/)):
   - Menjadi daftar periksa wajib untuk *Threat Model* sistem agen. Ancaman yang langsung relevan pada router MikroTik:
     - **`LLM01:2025` (Prompt Injection) & `ASI01` (Agent Goal Hijack):** Data yang dibaca dari router (nama interface, `comment`, *hostname* DHCP klien) bisa berisi instruksi injeksi tidak langsung (*Indirect Prompt Injection*).
     - **`LLM02:2025` (Sensitive Information Disclosure):** Kredensial, `secret`, MAC address, serial number, dan IP publik WAN tidak boleh bocor ke LLM.
     - **`LLM05:2025` (Improper Output Handling):** Keluaran LLM tidak boleh langsung dieksekusi sebagai perintah CLI/REST mentah.
     - **`LLM06:2025` (Excessive Agency) & `ASI02` (Tool Misuse):** Agen tidak boleh diberi *write tool* bebas atau izin mengubah `/user`, `/ip/service`, atau `/system/reset-configuration`.
     - **`ASI06` (Memory & Context Poisoning):** Akumulasi konteks usang/beracun merusak rencana revisi.
     - **`ASI08` (Cascading Failures):** Satu langkah gagal di tengah konfigurasi meninggalkan router dalam kondisi rusak sebagian.
     - **`ASI09` (Human-Agent Trust Exploitation):** Pengguna mengklik *Approve* tanpa memahami dampak karena *diff* terlalu teknis/menyesatkan.
     - **`LLM10:2025` (Unbounded Consumption):** Loop revisi atau *tool call* tak terbatas menghabiskan kuota API / memicu *timeout* 60 detik Vercel.

5. **NIST AI RMF 1.0 & *Generative AI Profile (NIST AI 600-1)*** ([nist.gov](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=958388)):
   - Mengatur tata kelola risiko lewat 4 fungsi: **Govern** (deklarasi batas AI & *code ownership*), **Map** (pemetaan konteks & risiko *lockout*/keamanan), **Measure** (evaluasi pra-rilis via *golden dataset* & metrik), dan **Manage** (*audit trail*, *kill-switch/rollback*, dokumentasi insiden).

### 2.2 Tujuh Artefak Desain Unik untuk *Agentic AI* (dan Pemetaannya ke Proyek Kita)

| # | Artefak Khusus Agentic AI | Mengapa Desain Software Tradisional Melewatkannya? | Wujud Konkret pada Agen AI Setup MikroTik (`docs/01-spec.md`) |
|---|---|---|---|
| **1** | ***Agent Control Loop & State Machine Spec*** | Aplikasi CRUD tradisional hanya *request → DB → response*. Agen memiliki jeda HITL lintas HTTP request dan cabang probabilistik (`answer` / `clarify` / `plan`). | Diagram & tabel transisi 11 state (`CREATED → INSPECTING → AWAIT_CLARIFY / PLANNING → VALIDATING [retry ≤2x] → AWAIT_APPROVAL [revisi ≤10x] → APPLYING → VERIFYING → ROLLING_BACK / DONE_WITH_WARNING / DONE`), dipetakan ke API route terpisah agar aman di batas timeout **60 detik Vercel Hobby**. |
| **2** | ***Tool & Structured Output Schema Contract*** | Kontrak API biasa hanya untuk manusia/kode. Kontrak untuk LLM harus membatasi *action space* agar halusinasi mustahil menjadi aksi ilegal. | Skema **Zod** baku sebagai kontrak bersama P1/P2/P3: (a) 4 *Grouped Read Tools* (`get_topology`, `get_ip_and_dhcp`, `get_security_and_qos`, `run_ping_check`), (b) 3 output diskriminasi (`answer` \| `clarify` \| `plan`), (c) **8 *Policy-Based Intents*** (`create_bridge` s.d. `configure_wifi`, tanpa firewall mentah). |
| **3** | ***Guardrail & HITL Risk Matrix*** | Otorisasi tradisional berbasis peran (*RBAC*). Pada agen, kebijakan harus memisahkan secara deterministik apa yang boleh otomatis, butuh 1 klik, butuh konfirmasi ganda, dan diblokir mutlak. | Matriks 4 Tier risiko (**Baca** / **Tulis Normal** / **Tulis Berisiko Tinggi** / **Diblokir Kode**) + daftar aturan deterministik Validator (anti-NAT conflict dengan WAN, tolak `loopback`/`protectedInterfaces`, larangan `/user/*`, `/ip/service/*`, `/system/reset-configuration`). Prinsip: *"Keselamatan hidup di kode, bukan di prompt."* |
| **4** | ***Data Sanitization & Threat Model (OWASP LLM/Agentic)*** | *Threat model* web biasa (STRIDE) tidak mencakup *Indirect Prompt Injection* dari perangkat jaringan dan kebocoran privasi ke pihak ketiga (LLM). | Spesifikasi lapisan **Redaksi & Masking** di `RouterClient` (hapus `password`, `secret`, `mac-address`, `serial-number`; samarkan WAN public IP → `<WAN_PUBLIC_IP>` + klasifikasi `PUBLIC`/`PRIVATE_NAT`/`CGNAT`), pertahanan anti-SSRF (registry server-side), dan perlakuan data router sebagai *untrusted input*. |
| **5** | ***Context Budget & Canonical State Spec*** | Tidak ada konsep *token window*, *context rot*, atau batas iterasi pada backend tradisional. | Spesifikasi persis isi *payload* ke Gemini per fase: fase `INSPECT` (maks 8 *tool calls*, temperatur rendah), fase `REVISE` menggunakan **Canonical State Replacement** (`router_facts` + `current_plan` + 1 instruksi revisi, maks 10 revisi/sesi), serta batas token & *rate limit* per IP. |
| **6** | ***Deterministic Compiler, Failure Modes & Ordered Rollback Spec*** | Eksekusi ke router fisik tidak punya transaksi ACID seperti database SQL. Kegagalan di langkah ke-6 butuh kompensasi terurut. | Tabel pemetaan 1-ke-N dari tiap *intent* ke panggilan REST RouterOS v7 (`PUT`/`PATCH` + `comment="agent:<session_id>"`), penanganan beda perangkat (`CHR hasWifi:false` vs `hAP hasWifi:true`), urutan **Reverse Dependency Rollback** (Firewall → Queue → WiFi → NAT → DHCP Server → DHCP Network → IP Pool → IP Address → Bridge Port → Bridge), serta pembedaan *Hard Failure* vs *External Warning* + `router_locks` TTL. |
| **7** | ***Agent Evaluation & Golden Dataset Plan*** | Unit test biasa tidak bisa menguji kualitas penalaran LLM atau kepatuhan klasifikasi *prompt* ambigu vs lengkap. | Rencana pengujian 2 lapis: (a) **Automated Seam Tests** dengan `InMemoryRouterClient` (menegakkan integritas referensi `DELETE`) + `ScriptedLlmGateway`, (b) **Golden Prompt Evaluation** berisi 10–15 *brief* UMKM sintetis terhadap Gemini Flash asli (mengukur akurasi routing `answer`/`clarify`/`plan`, kepatuhan Zod, deteksi konflik subnet, dan kejelasan Bahasa Indonesia). |

---

## 3. Esensi *UI/UX Design System* (Ringan untuk 21 Hari Next.js + Tailwind)

### 3.1 Klarifikasi Terminologi: *System Design* vs *UI Design System*

Istilah yang mirip ini sering tertukar di tim mahasiswa, padahal merujuk pada dua disiplin yang sangat berbeda:

| Dimensi | **System Design** (*Arsitektur Sistem*) | **UI Design System** (*Sistem Desain Antarmuka*) |
|---|---|---|
| **Definisi** | Perancangan struktur teknis *end-to-end*: alur data, modul backend/agent, skema database, keamanan, integrasi API, dan *deployment*. | Kumpulan aturan visual, *design tokens* (warna, tipografi, spasi), komponen UI *reusable*, dan pola interaksi agar antarmuka konsisten, jelas, dan dapat dipercaya. |
| **Fokus Utama** | Keandalan, keamanan (*anti-lockout*), kebenaran *state*, performa, dan batas tanggung jawab kode vs LLM. | Kejelasan mental model, keterbacaan *diff* bagi juri non-jaringan, pencegahan salah klik pada aksi *High Risk*, dan estetika profesional. |
| **Standar Acuan** | C4 Model, arc42, IEEE 1016, UML 2.5, OWASP LLM/Agentic, Anthropic/Google/OpenAI Agent Guides. | Google PAIR Guidebook, Microsoft HAX Guidelines, W3C Design Tokens (DTCG), shadcn/ui + Tailwind CSS. |
| **Pemilik Utama di Tim** | Seluruh tim (P1 + P2 + P3 menyepakati kontrak bersama). | **P1** (Frontend + Desain), dengan *review* kejelasan istilah jaringan oleh P3. |
| **Kontribusi ke Rubrik Lomba** | Arsitektur & Rekayasa (15%), Agen AI & Kolaborasi (25%), Fungsionalitas (20%), Tanya Jawab Final (25%). | UI/UX & Poster (10% Preliminary), UI/UX & Kesiapan Pengguna (10% Final), serta daya tarik Video Demo 1-Take. |

### 3.2 Pedoman Primer Interaksi Manusia–AI (*Human-AI UX*)

Untuk aplikasi *agentic* yang menyentuh infrastruktur nyata, UI bukan sekadar "bagus dipandang", melainkan **bagian dari mekanisme keselamatan (*safety surface*)**:

1. **Google PAIR — *People + AI Guidebook*** ([pair.withgoogle.com/guidebook](https://pair.withgoogle.com/guidebook/)):
   - ***Mental Models*:** Jelaskan sejak awal apa yang bisa dan tidak bisa dilakukan agen (misal keterangan transparan soal CHR tanpa WiFi, batas 8 *intent* v1, serta versi web tanpa auto-scan LAN MNDP pada modal *Bootstrap Script*).
   - ***Explainability + Trust*:** Tampilkan **log *tool call* secara *live*** di panel kiri dan kotak **"Asumsi yang Dipakai"** serta penjelasan Bahasa Indonesia sederhana di samping parameter teknis pada *diff view*.
   - ***Feedback + Control*:** Sediakan alur revisi rencana tanpa mengulang dari nol (*Canonical State Replacement*), tombol *Reject*, serta kontrol pasca-verifikasi (*Re-Test* & *Manual Rollback*).
   - ***Errors + Graceful Failure*:** Bedakan visual antara *External Warning* (amber/kuning — konfigurasi tetap aman) dan *Hard Failure + Auto-Rollback* (merah/biru pemulihan — router kembali bersih).

2. **Microsoft HAX — *Guidelines for Human-AI Interaction*** ([microsoft.com/en-us/haxtoolkit](https://www.microsoft.com/en-us/haxtoolkit/)):
   - ***Initially (G1–G2):*** Perjelas kapabilitas dan batas sistem lewat **3 Preset Brief siap klik** (*Setup Kos 12 Kamar*, *Setup Kafe Brief Singkat*, *Audit Kesehatan Router*) dan indikator status router *live*.
   - ***During Interaction (G3–G4):*** Tampilkan informasi kontekstual sesuai fase (*Right Panel* berubah kontekstual: *Plan & Diff* → *Execution & Config Test* → *Handover Pack / BAST*).
   - ***When Wrong (G7–G11):*** Mudahkan pembatalan (*Reject*), koreksi cepat (input teks revisi di layar review), dan pemulihan transparan (*Ordered Auto-Rollback* + *Reset Sandbox*).

3. **W3C Design Tokens (DTCG) & *shadcn/ui + Tailwind CSS Semantic Tokens*** ([w3.org/community/design-tokens](https://www.w3.org/community/design-tokens/), [ui.shadcn.com/docs/theming](https://ui.shadcn.com/docs/theming)):
   - Alih-alih memakai warna mentah (`bg-red-500`) tersebar di komponen, ikuti konvensi **semantic CSS variables** (`--background`, `--foreground`, pasangan `--<token>` / `--<token>-foreground`) langsung di `app/globals.css` (Tailwind v4 `@theme` atau Tailwind v3 config) di atas primitif **Radix / shadcn/ui** agar aksesibel (keyboard, dialog konfirmasi, fokus) tanpa menulis komponen dasar dari nol.

### 3.3 Minimal *UI Design System* untuk Workspace 2-Panel (Cukup 1 Halaman Spec!)

Agar tidak membuang waktu berhari-hari di Figma, cukup kunci **4 elemen minimalis** ini di Fase 2:

1. **Semantic Risk & Status Tokens (CSS Variables di `globals.css`):**
   - `surface / panel` (netral bersih, kontras tinggi untuk pembacaan teknis & presentasi Zoom)
   - `risk-read` (biru/slate — inspeksi otomatis, aman)
   - `risk-normal` (hijau/teal — tulis normal, 1-klik *Approve*)
   - `risk-high` (amber/oranye — wajib konfirmasi kedua eksplisit, misal Firewall/NAT)
   - `risk-blocked / error` (merah — ditolak kode atau *hard failure*)
   - `status-warning` (kuning — *external ping warning*, tidak *auto-rollback*)
   - Tipografi: 1 font *sans-serif* (Inter/Geist) untuk narasi Bahasa Indonesia + 1 font *monospace* (JetBrains Mono/Geist Mono) untuk IP/CIDR, interface, dan skrip RouterOS.
2. **Layout Shell 2-Panel + Status Bar Atas:**
   - **Top Bar:** Brand/Nama Produk, **Router Selector Dropdown** + badge *online/offline* + tombol *Refresh* paralel, tombol **Bootstrap Script Generator**, dan tombol **Reset Sandbox**.
   - **Panel Kiri (~40%):** 3 Preset Chips, input *brief* (Bahasa Indonesia), *Live Phase Stepper*, daftar log *Tool Calls* (collapsible JSON), dan kartu *Clarification Prompt* (dengan tombol pilih rekomendasi default).
   - **Panel Kanan (~60%):** Berubah kontekstual berdasarkan state sesi: (a) *Empty / Health Check Answer View*, (b) *Plan & Human-Readable Diff Review*, (c) *Execution Progress & Config Test Report*, (d) *Handover Pack / BAST Preview*.
3. **6 Komponen HITL & Agentic Reusable (Berbasis shadcn/ui):**
   - `<RouterStatusBadge />` (status *online/offline*, versi RouterOS, badge `CHR: No WiFi` / `hAP: WiFi Ready`, indikator *lock* aktif)
   - `<ToolCallTraceCard />` (nama tool, durasi, ringkasan fakta/peringatan *Double NAT/CGNAT*, detail ter-redaksi)
   - `<PlanStepDiffCard />` (badge tier risiko, judul + penjelasan Bahasa Indonesia awam, detail teknis terstruktur, status `SKIPPED` bila WiFi di CHR)
   - `<AssumptionsAndOutOfScopeBox />` (daftar eksplisit "Asumsi yang Dipakai" & catatan "Di Luar Cakupan v1")
   - `<HighRiskConfirmDialog />` (gerbang konfirmasi kedua eksplisit sebelum eksekusi langkah *High Risk* + checkbox terkontrol *"Simulasikan kegagalan pada langkah terakhir"*)
   - `<VerificationChecklist & HandoverCard />` (status *Pass/Warning/Fail*, tombol *Re-Test* / *Manual Rollback*, ekspor Markdown & tombol cetak PDF)
4. **Print Layout Spec (`@media print`) untuk Handover Pack / BAST:**
   - Saat tombol *Print / Save as PDF* ditekan, CSS `@media print` menyembunyikan Top Bar dan Panel Kiri, merentangkan dokumen BAST ke lebar penuh kertas **A4 Portrait** dengan tabel *Matriks Segmen & IP*, *Ringkasan Firewall & Audit Keamanan*, *Hasil Uji UAT*, dan *Panduan Undo* yang rapi tanpa terpotong antar halaman (`break-inside: avoid`).

---

## 4. Blueprint Fase 2 yang *Actionable* untuk Proyek Ini (Filter Pragmatis 21 Hari)

### 4.1 Klasifikasi 3 Tier Artefak Fase 2

Karena sisa waktu menuju *feature freeze* 1 Januari tinggal ~15–16 hari, Fase 2 harus selesai dalam **maksimal 1–2 hari (16–18 Desember 2026)** agar tidak memakan jadwal coding Minggu 1 (Gerbang 20 Desember: agen bisa membaca CHR nyata).

#### Tier 1: WAJIB di Fase 2 (Langsung Jadi Blueprint Coding P1/P2/P3 + Konten Proposal Teknis)

| # | Artefak | Format & File Tujuan | Pemilik | Manfaat Langsung untuk Coding & Lomba |
|---|---|---|---|---|
| **1** | **Arsitektur Sistem (HLD): C4 L1/L2 + Component Map + Deployment Topology** | Mermaid + narasi singkat di `docs/02-system-architecture.md` | P1 + P2 + P3 | Memetakan Next.js (Vercel) ↔ Neon ↔ Gemini ↔ CHR VPS / hAP fisik. **Langsung masuk Proposal Teknis Bab Rancangan Teknis & Poster.** |
| **2** | **Agent Control Loop, State Machine & Sequence Diagrams** | Mermaid (*State Diagram* 11 state + *Sequence Diagram* jalur normal, revisi *Canonical State*, & jalur *Ordered Auto-Rollback*) di `docs/02-system-architecture.md` | P1 + P2 | Menjadi spesifikasi pasti untuk setiap Next.js API Route (aman <60 dtk Vercel) dan alur HITL. **Wajib di Proposal ("alur user & agent") & Q&A Final.** |
| **3** | **Kontrak Data, Skema Zod & Pemetaan Compiler RouterOS (LLD Inti)** | Skema TypeScript/Zod (4 *Read Tools*, `AgentOutput`, **8 *Policy-Based Intents***), tabel pemetaan *Intent → REST RouterOS v7* + *Reverse Dependency Rollback Order*, dan DDL 3 tabel Neon (`sessions`, `audit_logs`, `router_locks`) + daftar API Routes di `docs/03-contracts-and-schemas.md` | **P2** (API & DB) + **P3** (RouterOS mapping) + **P1** (Zod & Agent output) | **Titik temu paling krusial antar 3 anggota!** Begitu dokumen ini dikunci, P1 bisa membangun UI & Planner, P2 membangun DB/Executor/Mock, dan P3 memverifikasi REST di CHR/hAP secara paralel penuh. |
| **4** | **Spesifikasi Keamanan, Guardrail Deterministik & Konteks Agen** | Matriks 4 Tier Risiko HITL, aturan Validator deterministik (anti-NAT conflict, `protectedInterfaces`, endpoint allowlist), spesifikasi Redaksi/Masking privasi, dan *Context Budget / Canonical State* di `docs/04-agent-safety-and-eval.md` | P1 + P2 + P3 | Menjawab pertanyaan tersulit juri (OWASP LLM/Agentic, *prompt injection*, anti-SSRF, *lockout prevention*). **Langsung masuk Proposal ("spesifikasi integrasi AI" & "pembagian peran agen/manusia").** |

#### Tier 2: Ringkas / Cukup 1 Halaman Saja (Gabungkan dalam Dokumen di Atas — Jangan Dibuat Bertele-tele)

| # | Artefak Ringkas | Lokasi Penyimpanan | Bentuk Ringkas |
|---|---|---|---|
| **5** | **Mini-ADR Log (5–7 Keputusan Kunci)** | Seksi akhir `docs/02-system-architecture.md` | 1 tabel / blok pendek Nygard (Context → Decision → Trade-off): (1) Next.js 1-repo + Neon vs FastAPI + Supabase, (2) Custom loop `@google/genai` vs ADK/LangChain, (3) *Plan-then-Execute* vs ReAct, (4) Thin `RouterClient` vs MCP MikroTik, (5) *Policy-Based Firewall Intents* vs raw rules, (6) *Canonical State Replacement* vs chat history, (7) Server-side Router Registry (anti-SSRF). |
| **6** | **Threat Model Ringkas (OWASP LLM/Agentic Matrix)** | 1 tabel di `docs/04-agent-safety-and-eval.md` | Tabel 8 baris: *Threat ID* (`LLM01`, `LLM02`, `LLM05`, `LLM06/ASI02`, `ASI06`, `ASI08`, `ASI09`, `LLM10`) → *Vektor Serangan di MikroTik* → *Mitigasi Deterministik di Kode*. |
| **7** | **Agent Evaluation & Golden Dataset Spec** | 1 halaman di `docs/04-agent-safety-and-eval.md` | Spesifikasi 2 *Testing Seams* (`InMemoryRouterClient` + `ScriptedLlmGateway`) + daftar 10–15 skenario *Golden Prompt* UMKM sintetis (beserta ekspektasi output `answer`/`clarify`/`plan` dan kriteria lulus). |
| **8** | **Lightweight UI Design System & Wireframe 2-Panel** | 1 dokumen pendek `docs/05-ui-design-system.md` | Semantic CSS risk tokens (Tailwind/shadcn), sketsa ASCII/layout Workspace 2-Panel per state sesi, inventaris 6 komponen HITL, dan aturan CSS `@media print` untuk BAST PDF. |

#### Tier 3: SKIP / *Overkill* untuk Tenggat 21 Hari (Beserta Alasan Objektif)

| # | Artefak yang Di-SKIP | Alasan Objektif Mengapa *Overkill* |
|---|---|---|
| **1** | **Full Formal IEEE 1016 SDD (50+ halaman)** | Dirancang untuk sistem *enterprise/aerospace* bertahun-tahun; di proyek 21 hari dokumennya akan langsung usang (*stale*) sebelum coding selesai dan mencuri waktu build. |
| **2** | **C4 Level 4 (Code) & UML Class / Object / Package / Timing Diagrams manual** | C4 sendiri menyarankan tidak menggambar L4 manual. TypeScript + Zod sudah menjadi dokumentasi tipe yang *self-enforcing* dan selalu sinkron dengan kode. |
| **3** | **Full Figma Component Library + W3C Design Token JSON Pipeline (*Style Dictionary*)** | Tim hanya 1 orang di UI (P1) menggunakan Tailwind + shadcn/ui untuk 1 platform (Web). Langsung pakai CSS variables di `globals.css` menghemat 2–3 hari kerja penuh. |
| **4** | **Formal OpenAPI/Swagger Spec & External SDK Docs** | Backend dan Frontend berada di **1 repo Next.js App Router (TypeScript)** yang bisa berbagi skema Zod secara langsung (*end-to-end type safety*). |
| **5** | **Multi-Region HA / Disaster Recovery / Load-Testing Spec** | Target pengguna lomba adalah puluhan juri secara bergantian pada 1 CHR Sandbox dengan *concurrency lock*; mitigasi *rate limit* 429 + `router_locks` TTL sudah jauh lebih tepat sasaran. |
| **6** | **RAG / Vector DB / Fine-Tuning Architecture Spec** | Proyek tidak membutuhkan RAG maupun fine-tuning; pengetahuan RouterOS v7 dikunci secara deterministik di *Compiler* dan 8 *Policy-Based Intents*, jauh lebih aman dari halusinasi. |
| **7** | **Full Multi-Tenant RBAC & Billing Architecture** | Secara eksplisit berada di **Out of Scope v1** (`docs/01-spec.md`) demi *zero-friction* bagi juri saat membuka URL live deployment. |

---

### 4.2 Pemetaan Artefak Fase 2 ke Deliverable & Rubrik Tech League 2026

| Artefak Fase 2 | Dipakai Langsung di Deliverable Lomba | Bobot Rubrik yang Terdongkrak |
|---|---|---|
| `02-system-architecture.md` (C4, Deployment, State Machine, Sequence, Mini-ADRs) | **Proposal Teknis** (Bab Rancangan Teknis: diagram arsitektur, alur user & agent, tech stack + versi), **Poster** (diagram ringkas), **Pitch Deck** | Arsitektur & Rekayasa (15% Prelim), Penguasaan Teknis & Q&A (25% Final) |
| `03-contracts-and-schemas.md` (Zod 4 Tools + 8 Intents + DDL Neon + RouterOS Compiler & Rollback) | **Proposal Teknis** (Spesifikasi integrasi AI + Lampiran cuplikan skema ≤10 baris), **README GitHub** | Fungsionalitas & Kualitas Teknis (20% Prelim), Code Ownership (25% Final) |
| `04-agent-safety-and-eval.md` (Guardrail Matrix, OWASP Threat Model, Redaction, Golden Eval) | **Proposal Teknis** (Solusi: pembagian peran agen/manusia & lapisan keselamatan), **Pitch Deck** (diferensiasi vs MCP mentah) | Implementasi Agen AI & Kolaborasi Manusia (25% Prelim), Demo Live & Stabilitas (50% Final) |
| `05-ui-design-system.md` (Workspace 2-Panel, Semantic Risk Tokens, 6 HITL Components, Print BAST) | **Implementasi UI**, **Lampiran Proposal** (3–6 screenshot konsisten), **Poster** (preview UI) | UI/UX & Poster (10% Prelim), UI/UX & Kesiapan Pengguna (10% Final) |

---

### 4.3 Urutan Eksekusi Fase 2 yang Disarankan (Target: 1,5–2 Hari, 16–18 Des 2026)

Agar selaras dengan **Gerbang 20 Desember** (*agen membaca konfigurasi CHR nyata* & *pembekuan kontrak v1*):

1. **Langkah 1 — Kunci Arsitektur & Alur (`docs/02-system-architecture.md`):** Susun C4 L1/L2, Deployment Diagram, State Machine 11 state, Sequence Diagram (Happy Path + Revisi + Ordered Rollback), Tech Stack + versi, serta 7 Mini-ADRs. *(±2–3 jam)*
2. **Langkah 2 — Bekukan Kontrak Kode & Database (`docs/03-contracts-and-schemas.md`):** Definisikan skema Zod (4 Read Tools, 3 Discriminated Outputs, 8 Policy-Based Intents), DDL 3 tabel Neon, daftar Next.js API Routes, serta tabel pemetaan Compiler *Intent → REST RouterOS v7* & urutan *Reverse Dependency Rollback* (verifikasi endpoint & paket WiFi hAP bersama P3). *(±3–4 jam)*
3. **Langkah 3 — Kunci Keamanan, Konteks & Evaluasi (`docs/04-agent-safety-and-eval.md`):** Tulis Matriks 4 Tier HITL, aturan deterministik Validator, spesifikasi Redaksi/Masking + OWASP Threat Matrix, *Context Budget / Canonical State*, serta rencana *Seam Tests* & 10–15 *Golden Prompts*. *(±2 jam)*
4. **Langkah 4 — Kunci UI Design System Ringan (`docs/05-ui-design-system.md`):** Tentukan semantic risk tokens (Tailwind/shadcn), layout Workspace 2-Panel per state, 6 komponen HITL, dan aturan CSS `@media print` BAST. *(±1,5 jam)*
5. **Review Cepat 30 Menit (P1 + P2 + P3) → Masuk Fase 3 (Implementasi Paralel):** P1 langsung setup Next.js + shadcn + UI & Planner; P2 setup Neon + `RouterClient` + `InMemoryRouterClient` + Validator/Executor; P3 setup VPS CHR + uji REST + cek hAP fisik.

---

## Daftar Sumber Primer

1. **C4 Model for Visualising Software Architecture** — Simon Brown. [https://c4model.com/](https://c4model.com/)
2. **arc42 Architecture Documentation Template (v8/v9)** — Gernot Starke & Peter Hruschka. [https://arc42.org/overview](https://arc42.org/overview)
3. **IEEE Std 1016-2009** — *IEEE Standard for Information Technology—Systems Design—Software Design Descriptions*. IEEE Computer Society. [https://standards.ieee.org/ieee/1016/4507/](https://standards.ieee.org/ieee/1016/4507/)
4. **ISO/IEC/IEEE 42010:2022** — *Software, systems and enterprise — Architecture description*. [https://www.iso.org/standard/74393.html](https://www.iso.org/standard/74393.html)
5. **OMG Unified Modeling Language (OMG UML) Version 2.5.1** — Object Management Group. [https://www.omg.org/spec/UML/2.5.1](https://www.omg.org/spec/UML/2.5.1)
6. **Documenting Architecture Decisions (ADRs)** — Michael Nygard, Cognitect (2011). [https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
7. **Building Effective Agents** — Anthropic Engineering (Erik Schluntz & Barry Zhang). [https://www.anthropic.com/engineering/building-effective-agents](https://www.anthropic.com/engineering/building-effective-agents)
8. **Effective Context Engineering for AI Agents** — Anthropic Engineering. [https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
9. **Agentic AI Architecture & Design Patterns** — Google Cloud Architecture Center. [https://cloud.google.com/architecture](https://cloud.google.com/architecture)
10. **A Practical Guide to Building Agents** — OpenAI. [https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf)
11. **OWASP Top 10 for Large Language Model Applications (2025) & Agentic AI Threats and Mitigations / Top 10 for Agentic Applications** — OWASP GenAI Security Project. [https://genai.owasp.org/](https://genai.owasp.org/) · [https://genai.owasp.org/llm-top-10/](https://genai.owasp.org/llm-top-10/)
12. **NIST AI Risk Management Framework (AI RMF 1.0) & Generative Artificial Intelligence Profile (NIST AI 600-1)** — National Institute of Standards and Technology (2024). [https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=958388](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=958388)
13. **People + AI Guidebook** — Google PAIR (People + AI Research). [https://pair.withgoogle.com/guidebook/](https://pair.withgoogle.com/guidebook/)
14. **Guidelines for Human-AI Interaction & HAX Toolkit** — Microsoft Research. [https://www.microsoft.com/en-us/haxtoolkit/](https://www.microsoft.com/en-us/haxtoolkit/)
15. **Design Tokens Format Module** — W3C Design Tokens Community Group (DTCG). [https://www.w3.org/community/design-tokens/](https://www.w3.org/community/design-tokens/)
16. **shadcn/ui Theming & Semantic CSS Variables Architecture** — shadcn/ui Official Docs. [https://ui.shadcn.com/docs/theming](https://ui.shadcn.com/docs/theming)
