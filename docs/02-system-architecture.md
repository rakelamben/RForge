# Fase 2 (Dokumen 1/4): System Architecture & Mini-ADRs — RForge (Router Forge)

> **Status:** 🟡 Draf untuk Review (16 Desember 2026)
> **Dasar Spesifikasi:** [01-spec.md](./01-spec.md) · [02-research-agentic-design.md](./02-research-agentic-design.md) · [02b-research-opensource-models.md](./02b-research-opensource-models.md)
> **Diagram Visual Vektor:** [system-architecture.svg](./system-architecture.svg)

---

## 1. C4 Model: System Context (Level 1) & Container Architecture (Level 2)

### 1.1 C4 Level 1 — System Context

Memetakan batas sistem terhadap aktor manusia dan layanan eksternal yang diajak berkomunikasi.

```mermaid
flowchart LR
    U["Teknisi Jaringan UMKM / Juri Lomba"]
    S["RForge — Router Forge\n(Next.js Fullstack Web App)"]
    G["Google Gemini API\n(@google/genai)"]
    N["Neon PostgreSQL\n(Serverless DB)"]
    R["MikroTik RouterOS v7\n(CHR VPS / CHR Local / hAP Fisik)"]

    U -->|"Brief, Revisi, HITL Approve,\nExport Handover Pack (HTTPS/SSE)"| S
    S -->|"Call 1: 4 Read Tools\nCall 2: Structured Output (Zod)"| G
    S -->|"State Sesi, Audit Log,\nAtomic Router Lock (HTTP SQL)"| N
    S -->|"Inspect, Apply, Verify, Rollback\n(HTTPS REST /rest/*)"| R
```

### 1.2 C4 Level 2 — Container & Trust Boundaries

Arsitektur memisahkan secara tegas **Zona AI (probabilistik, read-only)** dari **Zona Safety Core (deterministik, kode murni)** serta membungkus seluruh dependensi eksternal di balik **2 Testing Seams**.

```mermaid
flowchart TB
    subgraph B["Browser Client (Auth Session Cookie · Tanpa Kredensial Router)"]
        UI_L["Panel Kiri:\nInput Brief, 3 Preset, Multi-Router,\nLive Tool Log (SSE), Bootstrap Modal"]
        UI_R["Panel Kanan:\nPlan & Diff Review (HITL 2-Tier),\nConfig Test Report, Handover BAST"]
    end

    subgraph V["Next.js App Router Backend (Vercel Fluid Compute · Stateless)"]
        API["API Route Handlers\n(Rate Limit · SSE Stream · Backend HITL Gate)"]

        subgraph AI["Zona AI (Read-Only · Non-Deterministik)"]
            LLM["LlmGateway (Seam 2)\nSplit 2-Call + Model Fallback Chain"]
            CSR["Canonical State Reviser\n(router_facts + current_plan + 1 revisi)"]
        end

        subgraph CORE["Zona Deterministik (Safety Core · Kode Murni)"]
            VAL["Deterministic Validator\n(Zod, Anti-NAT Conflict, Guard lo/mgmt, Risk Tier)"]
            CMP["Compiler (8 Intents)\n(Policy Firewall, Auto-Skip WiFi CHR)"]
            EXE["Executor & Ordered Rollback\n(Tagging agent:<id>, Snapshot Singleton)"]
            VER["Verifier & Config Test\n(Hard Failure vs External Warning)"]
        end

        RC["RouterClient + RouterDataSanitizer (Seam 1)\n(Allowlist, .proplist, Masking WAN IP)"]
        DB["Neon Repository\n(Drizzle ORM · neon-http)"]
    end

    subgraph EXT["Sistem Eksternal (Real ↔ Test Doubles)"]
        GEM["Gemini Flash Primary → Fallback\n(↔ ScriptedLlmGateway)"]
        NEO["Neon PostgreSQL\n(Better Auth + agent_sessions, audit_logs, router_locks)"]
        ROS["MikroTik RouterOS v7\n(CHR VPS / hAP ↔ InMemoryRouterClient)"]
    end

    UI_L <-->|"HTTPS / SSE"| API
    UI_R <-->|"HTTPS / SSE"| API
    API --> LLM
    API --> CSR
    CSR --> LLM
    LLM -->|"4 Read Tools"| RC
    LLM -->|"JSON Plan"| VAL
    VAL -->|"Error Feedback (≤2x)"| LLM
    API -->|"Setelah Approve + Lock"| CMP
    CMP --> EXE
    EXE --> RC
    EXE --> VER
    VER --> RC
    API --> DB
    EXE --> DB

    LLM --> GEM
    DB --> NEO
    RC --> ROS
```

**Batas Kepercayaan (*Trust Boundaries*):**

1. **Browser ↔ Server:** Tidak ada API Key Gemini maupun password MikroTik yang pernah dikirim ke browser. Konfirmasi kedua *High Risk* divalidasi ulang di server (`POST /approve`), bukan hanya tombol di UI.
2. **RouterOS ↔ AI (`RouterDataSanitizer`):** Data dari router (`comment`, nama interface, DHCP hostname) adalah *untrusted input* (OWASP LLM01). Data dibatasi via `.proplist`, dibersihkan dari field rahasia (`password`, `secret`, `mac-address`, `serial-number`), IP publik WAN disamarkan (`<WAN_PUBLIC_IP>`), dan dibungkus delimiter data pasif sebelum masuk ke `LlmGateway`.
3. **AI ↔ RouterOS:** `LlmGateway` **tidak memiliki akses ke metode tulis**. Seluruh mutasi router wajib melewati `Validator` → `HITL Approval Gate` → `Compiler` → `Executor` → `RouterClient` Allowlist.

---

## 2. Deployment Architecture

Aplikasi memakai **1 repo & 1 commit Git yang sama** untuk dua lingkungan operasi:

```mermaid
flowchart LR
    subgraph PROD["Lingkungan Lomba & Penjurian (Aktif s/d 30 Jan 2027)"]
        JURI["Browser Juri\n(QR Poster / URL Live)"]
        VC["Vercel Hobby + Fluid Compute\nNext.js App Router\nmaxDuration: 60s (plan) / 120s (apply)"]
        NE["Neon PostgreSQL Serverless\n(Auto-Wake ~500ms, Drizzle ORM)"]
        GM["Google Gemini API\nPrimary → Fallback"]
        VPS["VPS KVM Murah\nMikroTik CHR v7 (Free License)\nHTTPS www-ssl · user agent-svc"]
    end

    subgraph LOCAL["Lingkungan Dev & Demo Video Fisik (LAN Lokal)"]
        DEV["Laptop Tim (next start)\nCommit Git 100% Sama"]
        CHRL["CHR VirtualBox Lokal\n192.168.56.101 (v7.25.3)"]
        HAP["MikroTik hAP Fisik\nLAN Lokal + Radio WiFi"]
        HP["HP Uji Nyata\n(Dapat IP, Speedtest, Isolasi Tamu)"]
    end

    JURI --> VC
    VC --> NE
    VC --> GM
    VC -->|"HTTPS REST :443"| VPS

    DEV --> NE
    DEV --> GM
    DEV -->|"HTTPS REST (Host-Only)"| CHRL
    DEV -->|"HTTPS REST (LAN)"| HAP
    HAP -.->|"WiFi SSID Penghuni/Tamu"| HP
```

**Catatan Infrastruktur Penting:**

- **Vercel Fluid Compute:** Paket Hobby mendukung `maxDuration` hingga 300 detik dan menjeda tagihan CPU saat menunggu I/O (Gemini/MikroTik/Neon). Kita set eksplisit `60` detik untuk fase `INSPECT/PLAN/REVISE` dan `120` detik untuk fase `APPLY/VERIFY/ROLLBACK`.
- **IP Dinamis Vercel ↔ CHR VPS:** Karena Vercel tidak memiliki IP publik statis, `www-ssl` pada CHR VPS tidak dikunci ke 1 IP tunggal, melainkan diamankan dengan HTTPS + kredensial kuat khusus `agent-svc` + daftar router statis di `.env` server (anti-SSRF) + firewall rate-limit dasar pada CHR.
- **Zero In-Memory State:** Karena Fluid Compute berbagi instance antar-request, seluruh state sesi, *rate limit*, dan *concurrency lock* disimpan di Neon.

---

## 3. Unified State Machine (11 State Sesi)

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> INSPECTING: POST /api/sessions

    INSPECTING --> DONE: output = answer (0 write intents)
    INSPECTING --> AWAIT_CLARIFY: output = clarify
    INSPECTING --> VALIDATING: output = plan

    AWAIT_CLARIFY --> PLANNING: POST /reply (jawaban teknisi)
    PLANNING --> VALIDATING: Plan JSON terbentuk

    VALIDATING --> PLANNING: Validator error (self-correct ≤2x)
    VALIDATING --> FAILED: Error berulang >2x
    VALIDATING --> AWAIT_APPROVAL: Valid (0 konflik keras)

    AWAIT_APPROVAL --> PLANNING: POST /reply (Canonical Revision ≤10x)
    AWAIT_APPROVAL --> REJECTED: POST /reject
    AWAIT_APPROVAL --> APPLYING: POST /approve (Lock + 2nd Confirm OK)

    APPLYING --> ROLLING_BACK: Error REST / Simulasi Gagal
    APPLYING --> VERIFYING: Semua langkah sukses

    VERIFYING --> ROLLING_BACK: Hard Failure (read-back / DHCP invalid)
    VERIFYING --> DONE_WITH_WARNING: External Warning (Ping/DNS gagal)
    VERIFYING --> DONE: Semua tes lulus (Handover Pack)

    DONE_WITH_WARNING --> VERIFYING: POST /retest
    DONE_WITH_WARNING --> ROLLING_BACK: POST /rollback (Manual)

    ROLLING_BACK --> ROLLED_BACK: Reverse Delete + Restore Snapshot selesai
    ROLLING_BACK --> FAILED: Rollback parsial gagal (laporkan manual)

    DONE --> [*]
    DONE_WITH_WARNING --> [*]
    ROLLED_BACK --> [*]
    REJECTED --> [*]
    FAILED --> [*]
```

| State                               | Persisten di Neon? | Makna & Perilaku Pemulihan (*Disconnect Resilience*)                                                                                                                                                                                                                              |
| ----------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CREATED` / `INSPECTING`        | Ya                 | Sesi dibuat; `LlmGateway` memanggil 4 *grouped read tools* dan menyimpan `router_facts`.                                                                                                                                                                                      |
| `AWAIT_CLARIFY`                   | Ya                 | Jeda aman (stateless); menunggu teknisi menjawab 1–3 pertanyaan klarifikasi.                                                                                                                                                                                                       |
| `PLANNING` / `VALIDATING`       | Ya                 | `LlmGateway` menyusun `Plan` JSON lalu `Validator` memeriksa aturan keselamatan (maks 2x self-correction).                                                                                                                                                                    |
| `AWAIT_APPROVAL`                  | Ya                 | **Gerbang HITL utama.** Teknisi meninjau *diff*, bisa revisi via *Canonical State* (≤10x), *Reject*, atau *Approve*.                                                                                                                                                 |
| `APPLYING`                        | Ya                 | `router_locks` aktif. Setiap langkah `PUT/PATCH` langsung menyimpan `.id` / snapshot ke `applied_resources` di Neon. **Bila browser refresh/putus, server tetap menuntaskan eksekusi/rollback hingga aman, lalu UI memulihkan state via `GET /api/sessions/[id]`.** |
| `VERIFYING`                       | Ya                 | Menjalankan *read-back*, cek `running=true`, DHCP valid, DNS, dan `POST /rest/ping`.                                                                                                                                                                                          |
| `ROLLING_BACK` → `ROLLED_BACK` | Ya                 | Menghapus objek `created` dalam *Reverse Dependency Order* dan memulihkan snapshot `modified` (`/ip/dns`, WiFi master), lalu melepas `router_locks`.                                                                                                                      |
| `DONE_WITH_WARNING`               | Ya                 | Konfigurasi valid tetapi ping/DNS eksternal bermasalah; menampilkan tombol **Re-Test** & **Rollback Manual**.                                                                                                                                                           |
| `DONE`                            | Ya                 | Selesai sukses (baik dari `answer` read-only maupun selesai `VERIFY` lengkap dengan **Handover Pack / BAST**).                                                                                                                                                            |
| `REJECTED` / `FAILED`           | Ya                 | Dibatalkan teknisi atau gagal terkelola dengan pesan diagnostik ramah.                                                                                                                                                                                                              |

---

## 4. UML Sequence Diagrams (3 Alur Kunci)

### 4.1 Alur Utama (*Happy Path* — Split 2-Call, Self-Correction, HITL 2-Tier, Apply & Verify)

```mermaid
sequenceDiagram
    actor Tech as Teknisi / Juri
    participant UI as Next.js UI (2-Panel)
    participant API as Next.js Server
    participant LLM as LlmGateway (Gemini)
    participant VAL as Validator (Kode)
    participant DB as Neon PostgreSQL
    participant ROS as RouterClient (MikroTik)

    Tech->>UI: Kirim brief (mis. Preset Kos 12 Kamar)
    UI->>API: POST /api/sessions (SSE stream)
    API->>DB: INSERT session (INSPECTING)

    Note over API,ROS: Call 1 — INSPECT (Function Calling Only, Turn 1 mode ANY)
    API->>LLM: inspect(brief, 4 grouped read tools)
    LLM-->>API: toolCall(get_topology, get_ip_and_dhcp, get_security_and_qos)
    API->>ROS: Parallel GET (.proplist) + Redaksi & Masking IP WAN
    ROS-->>API: Sanitized router_facts
    API-->>UI: SSE event: tool_call selesai + peringatan Double NAT
    API->>LLM: toolResponse(sanitized facts)

    Note over API,VAL: Call 2 — DECIDE/PLAN (Structured Output Zod Only)
    API->>LLM: decideAndPlan(brief, facts, responseJsonSchema)
    LLM-->>API: Plan JSON (7–8 intents + assumptions)
    API->>VAL: validate(plan, routerProfile, facts)
    alt Ada error validasi (maks 2x)
        VAL-->>API: errors[] (mis. subnet bentrok WAN)
        API->>LLM: repairPlan(plan, errors[])
        LLM-->>API: Revised Plan JSON
        API->>VAL: validate ulang -> OK (High Risk: firewall/NAT)
    end
    API->>DB: UPDATE session (AWAIT_APPROVAL, plan, validation)
    API-->>UI: SSE event: plan_ready (Diff + 2nd Confirm Required)

    Tech->>UI: Centang Konfirmasi Ke-2 + Klik Approve
    UI->>API: POST /api/sessions/[id]/approve (SSE stream)
    API->>API: Cek backend secondConfirm === true
    API->>DB: Acquire Atomic router_locks (TTL 3 mnt)
    API->>DB: UPDATE session (APPLYING)
    loop Tiap langkah Compiler (8 Intents)
        API->>ROS: PUT/PATCH /rest/... (tag agent:<id>)
        ROS-->>API: .id baru (atau snapshot lama untuk /ip/dns)
        API->>DB: Append applied_resources + audit_logs
        API-->>UI: SSE event: step_applied
    end
    API->>ROS: VERIFY (read-back, DHCP status, DNS, POST /ping count=3)
    ROS-->>API: Semua Pass
    API->>DB: UPDATE session (DONE) + Release router_locks
    API-->>UI: SSE event: done (Handover Pack BAST)
```

### 4.2 Alur Revisi (*Canonical State Replacement* — Anti *Context Drift*)

```mermaid
sequenceDiagram
    actor Tech as Teknisi
    participant UI as Panel Kanan (Diff)
    participant API as POST /sessions/[id]/reply
    participant DB as Neon PostgreSQL
    participant LLM as LlmGateway
    participant VAL as Validator

    Tech->>UI: Ketik revisi ("Ubah limit kamar jadi 15 Mbps")
    UI->>API: POST /reply (instruction)
    API->>DB: Load session (cek status AWAIT_APPROVAL & revision_count < 10)
    Note over API,LLM: Kirim HANYA router_facts + current_plan JSON + 1 instruksi (bukan chat history panjang)
    API->>LLM: revisePlan(router_facts, current_plan, instruction)
    LLM-->>API: Updated Plan JSON
    API->>VAL: validate(updatedPlan, routerProfile, router_facts)
    VAL-->>API: Valid + Risk Tier
    API->>DB: UPDATE plan, validation, revision_count + 1
    API-->>UI: Render Diff versi terbaru (tetap AWAIT_APPROVAL)
```

### 4.3 Alur Kegagalan (*Hard Failure → Ordered Auto-Rollback* vs *External Ping Warning*)

```mermaid
sequenceDiagram
    participant API as Executor / Verifier
    participant DB as Neon PostgreSQL
    participant ROS as RouterClient (MikroTik)
    participant UI as Panel Kanan

    alt Jalur A: Hard Failure (Error REST saat Apply / Simulasi Gagal / Read-Back Hilang / DHCP Invalid)
        ROS-->>API: HTTP 400 Error (atau DHCP invalid=true)
        API->>DB: UPDATE session (ROLLING_BACK)
        API-->>UI: SSE event: rollback_started
        loop Reverse Dependency Order (Firewall -> Queue -> WiFi -> NAT -> DNS -> DHCP -> Pool -> IP -> Port -> Bridge)
            alt resource.kind === "created"
                API->>ROS: DELETE /rest/<menu>/<id>
            else resource.kind === "modified" (singleton /ip/dns atau WiFi master)
                API->>ROS: Restore previousState snapshot (PATCH/set)
            end
        end
        API->>DB: UPDATE session (ROLLED_BACK) + Release router_locks
        API-->>UI: SSE event: rolled_back (Laporan Rollback)
    else Jalur B: External Warning (Apply & Read-Back Lulus, tetapi Ping 8.8.8.8 Timeout)
        ROS-->>API: Read-back PASS, DHCP PASS, Ping TIMEOUT
        API->>DB: UPDATE session (DONE_WITH_WARNING) + Release router_locks
        API-->>UI: SSE event: done_with_warning (Tombol [Re-Test] & [Rollback Manual])
    end
```

---

## 5. Tech Stack & Versi Target (Siap Pakai untuk Proposal Teknis)

| Lapisan                       | Teknologi                                       | Versi Target                       | Peran & Testing Seam                                                                      |
| ----------------------------- | ----------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------- |
| **Framework Fullstack** | Next.js (App Router, Turbopack) + React         | Next.js 16.x · React 19.x          | Landing+Auth + Workspace 2-Panel + Serverless API Routes (`SSE`)                        |
| **Bahasa & Tipe**       | TypeScript                                      | 5.x (Strict Mode)                  | Keamanan tipe lintas frontend-backend                                                     |
| **Validasi Kontrak**    | Zod                                             | 4.x (mendukung `z.toJSONSchema`) | Validasi output LLM, API payload, & 8 intent                                              |
| **Styling, UI & Ikon**  | Tailwind CSS v4 + `shadcn/ui` (`--base radix`) + `@phosphor-icons/react` + `sonner` + `next-themes` | Tailwind v4 · Radix tunggal | 3D tactile Forge tokens (`#FF1E01`/`#911100`/`#D8DBDA`/`#515558`/`#0D0D0D`), zero custom SVG, `@media print` BAST |
| **Tipografi**           | `IBM Plex Sans` + `JetBrains Mono` (`next/font/google`) | SIL OFL-1.1 | Native `tabular-nums` untuk IP/CIDR/port/bandwidth |
| **LLM SDK**             | `@google/genai`                               | Terbaru stabil                     | Dibungkus di balik **Seam 2 (`LlmGateway`)** dengan fallback chain                |
| **Autentikasi**         | Better Auth (`better-auth` + Drizzle adapter) | Terbaru                            | Email/Password auth penuh + 1-klik Akun Demo pre-seeded via `/api/auth/[...all]`        |
| **Database & ORM**      | Neon PostgreSQL + Drizzle ORM (`neon-http`)   | Drizzle terbaru                    | Tabel Better Auth + 3 tabel domain (`agent_sessions`, `audit_logs`, `router_locks`) |
| **Router Client**       | Node.js HTTPS (`node:https` / `undici`)     | Node 22+ / 26                      | Dibungkus di balik **Seam 1 (`RouterClient`)** + Allowlist + Sanitizer            |
| **Testing**             | Vitest                                          | Terbaru                            | Uji perilaku end-to-end via `InMemoryRouterClient` & `ScriptedLlmGateway`             |
| **Target Router**       | MikroTik RouterOS                               | v7.1+ (teruji v7.25.3 CHR)         | REST API `/rest/*` via `www-ssl`                                                      |
| **Hosting**             | Vercel (Hobby + Fluid Compute) + VPS KVM        | —                                 | Web/API di Vercel, CHR Sandbox di VPS KVM                                                 |

---

## 6. Mini-ADRs (Architecture Decision Records — Amunisi Q&A Final)

### ADR-001: Unified Plan-then-Execute vs Loop ReAct Bebas / Toggle `Plan & Build`

- **Keputusan:** Menggunakan 1 alur terpadu *Plan-then-Execute* yang otomatis memilih `answer` (tanpa HITL), `clarify`, atau `plan` (wajib HITL), tanpa toggle mode terpisah.
- **Alasan:** Pada infrastruktur jaringan, loop ReAct bebas yang menulis ke router tanpa rencana utuh terlalu berisiko (*lockout*). Memisahkan mode `Plan` vs `Build` menjadi redundan karena *Plan-then-Execute* sudah selalu memplaning secara read-only sebelum *Approval Gate*.
- **Konsekuensi:** UI lebih sederhana untuk juri, dan keamanan terjamin karena setiap aksi tulis wajib melewati *diff review*.

### ADR-002: SDK `@google/genai` + State Machine Sendiri vs LangChain / Google ADK / `mikrotik-mcp`

- **Keputusan:** Menulis loop agen & state machine eksplisit sendiri di TypeScript memakai `@google/genai`, serta `RouterClient` tipis sendiri (tidak membangun di atas `mikrotik-mcp`).
- **Alasan:** Model keamanan `mikrotik-mcp` mengizinkan LLM menulis langsung ke router (berlawanan dengan prinsip kami). Menulis ~200 baris loop sendiri memaksimalkan *code ownership* (25% bobot Final) dan bebas *breaking changes* framework.
- **Konsekuensi:** Tim bertanggung jawab menulis retry/fallback sendiri, namun sangat mudah di-debug dan diuji lewat *seams*.

### ADR-003: Split 2-Call Gemini (`INSPECT` tools vs `PLAN` `responseJsonSchema`)

- **Keputusan:** Memisahkan panggilan Gemini menjadi Call 1..K khusus *Function Calling* (`tools`, turn 1 `mode: "ANY"`) dan Call akhir khusus *Structured Output* (`responseJsonSchema`, tanpa `tools`).
- **Alasan:** Riset dokumentasi resmi membuktikan Gemini API melempar `400 INVALID_ARGUMENT` jika `tools` dan `responseJsonSchema` digabung dalam satu request. Selain itu, `mode: "ANY"` pada turn pertama menegakkan aturan *Read Before Ask* secara deterministik.
- **Konsekuensi:** Minimal 2 request LLM per sesi setup (diantisipasi lewat 4 *grouped read tools* agar tetap hemat kuota & cepat).

### ADR-004: Policy-Based Firewall Intents vs Parameter Firewall Mentah

- **Keputusan:** Mengganti intent firewall bebas dengan intent kebijakan tingkat tinggi (`isolate_subnet`, `block_mgmt_from_subnet`) yang dikompilasi deterministik oleh kode.
- **Alasan:** Di RouterOS, kesalahan kecil pada `chain=input`, urutan `place-before`, atau pengecualian port manajemen bisa memutus akses router seketika. Membatasi LLM pada *policy intent* menghilangkan risiko halusinasi sintaks firewall.
- **Konsekuensi:** Cakupan firewall lebih terfokus untuk UMKM, namun 100% aman dari *lockout*.

### ADR-005: Canonical State Replacement vs Tumpukan Chat History untuk Revisi

- **Keputusan:** Setiap revisi rencana hanya mengirim `router_facts` + `current_plan` JSON valid terakhir + 1 instruksi revisi terbaru (maks 10x/sesi di demo publik).
- **Alasan:** Sesuai *Context Engineering* modern (Anthropic/Google), menumpuk riwayat chat panjang memicu *context drift* dan pemborosan token. State kanonis menjaga akurasi revisi tetap tinggi tanpa memaksa user membuka sesi baru.
- **Konsekuensi:** Revisi bersifat deklaratif terhadap rencana terkini, bukan percakapan bebas panjang.

### ADR-006: Next.js Fullstack (Vercel Fluid Compute) + Neon HTTP vs FastAPI + Supabase

- **Keputusan:** Menyatukan frontend & backend dalam 1 repo Next.js + TypeScript dengan Neon PostgreSQL (`drizzle-orm/neon-http`) dan 1-query atomic TTL lock.
- **Alasan:** Berbagi tipe Zod secara langsung antara UI dan API, nol masalah CORS, Fluid Compute memberi batas timeout hingga 300 detik, dan Neon *auto-wake* cepat tanpa masalah auto-pause permanen 7 hari.
- **Konsekuensi:** Tidak boleh menyimpan state/lock di memori JS; seluruh state wajib persisten di Neon.

### ADR-007: Gemini Primary → Gemini Fallback di Balik `LlmGateway` Vendor-Agnostic

- **Keputusan:** Menerapkan rantai fallback antar-model Gemini (`GEMINI_MODEL_PRIMARY` → `GEMINI_MODEL_FALLBACK`, mis. `gemini-3.8-flash` → `gemini-3.5-flash-lite`) di dalam adapter `LlmGateway` yang tidak membocorkan tipe SDK keluar.
- **Alasan:** Riset akhir 2026 menunjukkan DeepSeek memiliki keterbatasan strict `json_schema` & tidak ada free tier, Groq Free Tier terbatas di ~8.000 TPM, sedangkan dua model Gemini Flash memiliki bucket RPD terpisah dengan 1 SDK saja. Menjaga `LlmGateway` *vendor-agnostic* tetap membuka jalan mulus ke Qwen Singapore (Stretch) atau Ollama/vLLM lokal (Roadmap v2).
- **Konsekuensi:** Risiko debug lintas vendor hilang di sisa 21 hari sambil menjaga kesiapan multi-vendor untuk produksi.

### ADR-008: Bootstrap Script Generator (v1 Web) vs Auto-Scan LAN & SSH Bootstrap (v2 Desktop)

- **Keputusan:** Menyediakan *1-Click Bootstrap Script Generator* di versi web v1 disertai informasi jujur bahwa web tidak mendukung auto-scan LAN (MNDP), serta tidak membuka endpoint SSH ke IP input user di server publik.
- **Alasan:** Paket UDP Broadcast (MNDP port 5678) tidak bisa melintasi router internet ke cloud, dan form SSH pada server publik membuka risiko SSRF/abuse.
- **Konsekuensi:** Semua fitur pada deployment Vercel 100% bisa diuji juri tanpa tombol mati; *MNDP Auto-Discovery + SSH Auto-Bootstrap* menjadi roadmap jelas untuk Desktop App (Electron/Tauri).

---

## 7. Trade-Off & Evolusi Saat Sistem Tumbuh (Pasca-Lomba)

| Area                                       | Keputusan v1 (Lomba 21 Hari)                                                      | Evolusi Saat Tumbuh (v2 / Produksi)                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Koneksi Router di Belakang CGNAT** | CHR VPS publik + LAN lokal untuk hAP                                              | Hub **WireGuard Dial-Out** dari router klien ke server pusat + *Local/Desktop Connector* (Electron/Tauri) dengan MNDP UDP Scan & SSH Bootstrap |
| **Privasi Data & LLM**               | Redaksi/Masking + Gemini Paid Tier 1 / Fallback                                   | Adapter `OpenAICompatibleLlmGateway` menuju **Qwen Singapore (ZDR)** atau **Ollama / vLLM lokal** (0% data keluar LAN)                   |
| **Autentikasi & Multi-Tenant**       | Auth penuh (Register/Login/Logout) + 1-klik Akun Demo pre-filled di halaman Login | RBAC tim teknisi/organisasi, OAuth/SSO, enkripsi kredensial router per-tenant (KMS), & BYOK UI                                                         |
| **Skala Konfigurasi**                | 1 router per sesi, 8 intent UMKM                                                  | *Bulk provisioning* multi-router, Multi-ISP PCC/Failover, VLAN Trunking, & *Dead Man's Switch* via RouterOS scheduler                              |
