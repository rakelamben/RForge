# Riset Sumber Primer: Agentic AI State Machine untuk Multi-Turn Chat + HITL Configuration Agents

> **Status:** 📚 Dokumen Riset Arsitektur State Machine (Input Refactoring Orchestrator & Schema RForge)  
> **Tanggal Riset:** 17 Desember 2026  
> **Konteks Proyek:** **RForge (Router Forge)** — Agen AI Konfigurasi MikroTik RouterOS v7 berbasis Next.js App Router + Neon PostgreSQL (`drizzle-orm/neon-http`) + Vercel Fluid Compute + SSE + HITL 2-Tier  
> **Dokumen Terkait:** [01-spec.md](./01-spec.md) · [02-research-agentic-design.md](./02-research-agentic-design.md) · [02-system-architecture.md](./02-system-architecture.md) · [03-contracts-and-schemas.md](./03-contracts-and-schemas.md) · [04-agent-safety-and-eval.md](./04-agent-safety-and-eval.md)  
> **Prinsip Riset:** Seluruh temuan merujuk langsung ke sumber primer resmi (dokumentasi vendor, engineering guide pihak pertama, spesifikasi protokol, dan konsep API resmi). Setiap rekomendasi dikalibrasi agar **ramping** dan kompatibel penuh dengan stack stateless serverless RForge (`neon-http` + SSE tanpa broker tambahan bila tidak perlu).

---

## Ringkasan Eksekutif (Executive Takeaways untuk RForge)

Masalah yang dihadapi RForge—**satu thread chat di mana pengguna bebas berpindah antara sapaan kasual, diagnostik baca-saja, klarifikasi multi-turn, review/revisi rencana, eksekusi mutasi router, verifikasi, rollback, dan tugas lanjutan pada perangkat nyata**—adalah kelas masalah klasik *Conversational HITL Infrastructure Agent*.

Sintesis lintas 5 ekosistem primer (**LangGraph**, **Anthropic**, **OpenAI Agents SDK / Responses API**, **Vercel AI SDK**, serta **AWS Bedrock Agents / AG-UI / XState / Terraform / Kubernetes / Temporal**) menghasilkan **6 kesimpulan arsitektural wajib untuk RForge**:

1. **Jangan satukan *Conversation Thread*, *Active Change Proposal*, dan *In-Flight Run* ke dalam satu kolom `status` datar:** Arsitektur terbaik memodelkan ketiga sumbu ini secara **ortogonal** (*parallel regions* di XState; `thread_id` vs `run_id` vs `interrupt` di LangGraph & AG-UI; `Session` vs `RunState` di OpenAI Agents SDK). Menggabungkan semuanya ke 14 enum datar (`agent_sessions.status`) menyebabkan *state explosion*, memaksa pengguna terjebak di `AWAIT_CLARIFY` / `AWAIT_APPROVAL`, dan merusak percakapan saat topik berubah.
2. **Tambahkan *Turn Router / Classifier* ringan sebelum `INSPECT` (Anthropic Routing Pattern):** Di RForge saat ini, setiap pesan baru di `runInspectAndDecide` dan `runFollowUpTurn` selalu menembak 4 read tools RouterOS + 2 panggilan Gemini—bahkan untuk `"halo"`, `"makasih"`, `"batal"`, atau pertanyaan meta tentang rencana yang sudah tampil. Klasifikasi niat deterministik + 1 panggilan ringan (`greeting/chitchat`, `meta_question`, `clarify_answer`, `plan_revision`, `cancel_proposal`, `read_only_diagnose`, `config_change`, `switch_router`) memangkas latensi, menghemat kuota RPD Free Tier Gemini, dan mencegah *topic-switch trap*.
3. **Pisahkan Riwayat Chat (`session_messages`) dari State Kanonik Proposal (`change_proposals`):** Kolom tunggal `brief` + `agent_answer` + penyalahgunaan `clarify_qa` untuk menyelundupkan turn lanjutan di `orchestrator.ts` membuat riwayat multi-turn tidak dapat direkonstruksi secara utuh saat reload halaman dan memicu *context rot*. Simpan **append-only `session_messages`** (untuk UI & audit percakapan) secara terpisah dari **entitas `change_proposals`** (rencana aktif, `router_target`, `router_facts`, `facts_fingerprint`, `revision_count`, status approval/apply/rollback).
4. **Lindungi celah `INSPECT → APPLY` dengan *Facts Fingerprint* + *Pre-Apply Re-Check* (Terraform & Kubernetes Pattern):** Seperti Terraform yang menolak `apply` bila `serial`/`lineage` berubah (*"Saved plan is stale"*) dan Kubernetes dengan `resourceVersion` (`409 Conflict`), setiap proposal RForge wajib terikat pada `router_target` + `facts_fingerprint` (hash terurut dari fakta relevan router) + `expires_at` TTL. Saat `POST /apply` dipanggil, server mengambil lock `router_locks` lalu menjalankan *lightweight fingerprint re-check* sebelum menulis satu pun mutasi ke MikroTik.
5. **Terapkan *Multitask / Concurrency Guard* berbeda untuk fase baca vs fase tulis (LangGraph & Vercel AI SDK Pattern):**
   - Fase baca (`INSPECTING`/`PLANNING`): dukung pembatalan/supersedensi via `active_run_id` + `AbortSignal` (`interrupt`/`rollback` strategy) agar *double-submit* tidak merusak state.
   - Fase mutasi (`APPLYING`/`VERIFYING`/`ROLLING_BACK`): terapkan strategi **`reject` (`409 Conflict`)** di tingkat thread & router, **pisahkan eksekusi server dari koneksi HTTP browser** (pola `consumeStream()` / *run-to-completion* + persist per-langkah ke Neon), dan pakai `idempotency_key` pada tombol Approve agar klik ganda atau dua tab tidak pernah menjalankan `apply` dua kali.
6. **Ganti target router di dalam thread = *Supersede* proposal aktif, bukan menimpa diam-diam:** Mengubah `routerTarget` di tengah sesi memindahkan `active_router_target` milik thread, tetapi **setiap proposal tetap terikat permanen (`immutable`) pada `router_target` saat direncanakan**. Proposal lama otomatis berstatus `SUPERSEDED` (atau tetap bisa dilihat sebagai arsip read-only) sehingga mustahil rencana untuk `chr-vps` tereksekusi ke `hap-fisik`.

---

## 1. Temuan Sumber Primer (Primary-Source Findings)

### 1.1 LangGraph (Official Docs): Thread vs Run, `interrupt()`, `Command(resume=...)` & Double-Texting

Dokumentasi resmi LangGraph memisahkan secara tegas tiga konsep persistence dan kontrol eksekusi:

- **Thread State vs Checkpointer vs Cross-Thread Store:** Di [LangGraph Persistence](https://docs.langchain.com/oss/python/langgraph/persistence), seluruh riwayat percakapan dan state graf diikat pada `thread_id` dan disimpan per *superstep* oleh *Checkpointer* (mis. `AsyncPostgresSaver` di produksi). Checkpointer inilah yang memungkinkan *fault tolerance*, pemulihan setelah crash/reload, dan *human-in-the-loop pause/resume*, sedangkan *Store* menyimpan memori jangka panjang lintas thread.
- **Dynamic `interrupt()` & `Command(resume=...)`:** Di [LangGraph Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts), jeda HITL (klarifikasi atau approval) tidak dimodelkan sebagai pesan chat biasa, melainkan sebagai **interupsi ber-checkpoint**:
  - Ketika node memanggil `interrupt(payload)`, eksekusi berhenti, state dibekukan di checkpointer, dan payload terstruktur dikirim ke klien.
  - **Aturan Re-Execution Kritis:** Saat dilanjutkan lewat `Command(resume=value)`, LangGraph **menjalankan ulang node dari awal** dan mengganti hasil `interrupt(...)` dengan `value`. Oleh karena itu, efek samping (API call / tulis DB) **tidak boleh** diletakkan sebelum `interrupt()` tanpa idempotensi ([LangGraph Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts)).
  - **Menangani Input Tak Terduga / Pembatalan saat Terjeda:** Sebelum memanggil graf pada thread yang terjeda, aplikasi wajib memeriksa `state.next` (apakah ada interrupt aktif). Jika pengguna mengirim pesan biasa saat interrupt aktif tanpa membungkusnya ke `Command(resume=...)`, graf dapat masuk ke jalur tak terduga. Untuk mengubah konteks atau membatalkan gate saat terjeda, aplikasi harus secara eksplisit memperbarui state (`update_state`) atau meneruskan payload terstruktur ke `Command(resume={ action: "cancel" | "switch_topic" | "answer", text })` sehingga kode di dalam node yang memutuskan keluar dari gate ([LangGraph Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts)).
- **Penanganan *Double-Texting* & Konkurensi (`MultitaskStrategy`):** Di [LangGraph Double-Texting](https://docs.langchain.com/langgraph-platform/double-texting), saat pengguna mengirim pesan baru atau menekan tombol ganda ketika sebuah `run` masih berjalan di `thread_id` yang sama, LangGraph mendefinisikan **4 strategi eksplisit**:
  1. **`enqueue`** (default): antrekan run baru setelah run aktif selesai.
  2. **`reject`**: tolak run baru dengan `409 Conflict` selama run aktif berjalan (wajib untuk operasi mutasi berisiko!).
  3. **`interrupt`**: hentikan run aktif pada checkpoint terakhir dan mulai run baru dari checkpoint tersebut (harus aman dari *orphaned tool calls*).
  4. **`rollback`**: batalkan run aktif dan hapus progres parsialnya sebelum memproses input baru (cocok untuk pembatalan fase baca/planning yang belum selesai).

### 1.2 Anthropic (Official Engineering Guides): Routing, Workflows vs Agents & Context Engineering

Dua panduan engineering pihak pertama Anthropic menjadi dasar kuat untuk mengendalikan transisi state dan kualitas konteks:

- **Routing / Triage Sebelum Heavy Tool Calls:** Dalam [Anthropic — Building Effective Agents](https://www.anthropic.com/engineering/building-effective-agents), pola **Routing** didefinisikan sebagai klasifikasi input masuk untuk mengarahkannya ke handler, prompt, atau model yang terspesialisasi. Anthropic menekankan bahwa memaksa satu prompt/pipeline besar menangani semua jenis input (dari sapaan sederhana sampai diagnosa/mutasi kompleks) menyebabkan ***prompt dilution*** (penurunan akurasi di seluruh kategori) serta pemborosan biaya dan latensi.
- **Workflows untuk Jalur Berisiko, Agents untuk Eksplorasi Terbatas:** [Building Effective Agents](https://www.anthropic.com/engineering/building-effective-agents) membedakan **Workflows** (jalur kode deterministik + *programmatic gates*) dari **Agents** (LLM memilih tool secara dinamis). Transisi antar-fase konfigurasi infrastruktur (`CLASSIFY → INSPECT → PLAN → VALIDATE → APPROVE → APPLY → VERIFY → ROLLBACK`) **harus berupa Workflow deterministik**, sementara otonomi LLM dibatasi di dalam tahap *routing*, pemilihan *read tools*, dan penyusunan rencana JSON.
- **Pemulihan Error & Evaluator-Optimizer:** Feedback error dari validator/compiler atau tool gagal dikembalikan secara terstruktur dalam loop berbatas keras, bukan dibiarkan menggantung atau membuang state sesi ([Building Effective Agents](https://www.anthropic.com/engineering/building-effective-agents)).
- **Context Engineering & Pencegahan *Context Rot*:** Dalam [Anthropic — Effective Context Engineering for AI Agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), menumpuk seluruh output JSON tool mentah dan transkrip revisi ke dalam prompt menurunkan akurasi penalaran (*context rot*). Solusinya adalah **pemadatan riwayat (*compaction*)** dan memisahkan **canonical structured state** (mis. `router_facts` teredaksi + `current_plan` terakhir) dari log percakapan penuh yang ditampilkan ke pengguna.

### 1.3 OpenAI (Official Docs — Agents SDK & Responses API): `Session` vs `RunState` & Interruptions

Dokumentasi resmi OpenAI Agents SDK mempertegas pemisahan antara **memori percakapan** dan **state eksekusi HITL**:

- **Pemisahan `Session` (Conversation Thread) vs `RunState` (Paused Execution/Approval):**
  - Di [OpenAI Agents SDK — Sessions](https://openai.github.io/openai-agents-js/guides/sessions/), `Session` (`MemorySession`, `OpenAIConversationsSession`, atau custom DB session) bertugas menyimpan dan mengambil riwayat pesan multi-turn lintas giliran percakapan.
  - Di [OpenAI Agents SDK — Human-in-the-Loop (JS)](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/) dan [Human-in-the-Loop (Python)](https://openai.github.io/openai-agents-python/human_in_the_loop/), ketika tool berlabel `needsApproval: true` dipicu, runner berhenti sebelum efek samping terjadi dan menghasilkan objek **`RunState`** + daftar **`interruptions`**.
- **Serialisasi Independen & Penolakan dengan Umpan Balik:** `RunState` dapat diserialisasi ke JSON (`toJSON()` / `fromJSON()`) dan disimpan di database untuk bertahan melintasi restart server atau jeda berjam-jam. Keputusan manusia diproses eksplisit via `state.approve(interruption)` atau `state.reject(interruption, { message })`—dan alasan penolakan diteruskan kembali ke LLM agar agen dapat merespons secara koheren atau merevisi rencananya ([OpenAI Agents SDK HITL JS](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/)).
- **Partial Approvals & Resolving Pending Interruptions:** `RunState` melacak status setiap interruption secara granular; run yang ter-interrupt hanya bisa di-resume lewat `RunState` yang sudah memuat keputusan. Jika pengguna mengirim pesan baru yang membatalkan aksi alih-alih menyetujui, aplikasi harus secara eksplisit menolak/membatalkan `RunState` tertunda (`reject` / *discard*) agar tidak meninggalkan *orphaned tool call* di riwayat thread.
- **Catatan Responses API (`previous_response_id`):** Di [OpenAI Conversation State](https://platform.openai.com/docs/guides/conversation-state), meski state percakapan dirantai lewat `previous_response_id`, kebijakan sistem (`instructions`) tidak otomatis terbawa dan harus dikirim ulang setiap turn; untuk sistem HITL yang perlu audit penuh & lintas provider (seperti RForge dengan Gemini), menyimpan riwayat percakapan kanonik di database sendiri (Neon Postgres) tetap wajib.

### 1.4 Vercel AI SDK (Official Docs): Typed Message Parts, Tool Approval & Client Disconnect Recovery

Dokumentasi resmi Vercel AI SDK memberikan pola paling dekat dengan stack Next.js App Router + React 19 milik RForge:

- **Interactive Tool Approval di Dalam Thread Chat:** Di [Vercel AI SDK — Chatbot Tool Usage](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage), pesan UI tidak berupa satu string teks, melainkan array **`message.parts`** yang memadukan teks, pemanggilan tool baca, dan kartu approval interaktif (`needsApproval: true`). State sebuah tool approval berjalan ketat melalui siklus:
  `approval-requested` → `approval-responded` (via `addToolApprovalResponse({ id, approved, reason })`) → `output-available` atau `output-denied`.
- **Persistensi Multi-Turn & Validasi Skema:** Di [Vercel AI SDK — Chatbot Message Persistence](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence), seluruh riwayat pesan disimpan di database per `chatId` (setara `sessionId`) dan divalidasi saat dimuat ulang menggunakan `validateUIMessages` agar *tool parts* dan kartu approval tetap utuh setelah *page reload*.
- **Tahan Putus Koneksi Browser (`consumeStream()` & Resumable Streams):** Di [Vercel AI SDK — Chatbot Resume Streams](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-resume-streams) dan [Message Persistence](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence):
  - Memanggil `result.consumeStream()` (tanpa menahannya di response HTTP) memastikan proses backend dan callback `onFinish` (penyimpanan ke database) **tetap selesai meski tab browser ditutup atau jaringan klien putus**.
  - **Pemisahan Kritis antara *Disconnect* vs *Cancel*:** Dokumentasi Vercel AI SDK menekankan bahwa *client disconnect* (refresh halaman / tutup tab) **tidak boleh** diperlakukan sama dengan *explicit user cancel*. Untuk pembatalan nyata, sediakan endpoint cancel terpisah; sementara untuk pemulihan UI pasca-refresh, klien dapat menyambung ulang ke stream (*resumable stream* berbasis Redis/broker, atau—lebih ramping untuk RForge—*DB-backed polling/snapshot recovery* via `GET /api/sessions/[id]`).

### 1.5 Infrastructure, NetOps, Protocols & Statecharts (AWS Bedrock, AG-UI, CopilotKit, XState, Terraform, Kubernetes, Temporal)

- **AWS Bedrock Agents — Return of Control & `invocationId`:** Di [AWS Bedrock Return of Control](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-returncontrol.html) dan [AWS Bedrock Session State](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-session-state.html), setiap permintaan konfirmasi aksi dikembalikan dengan **`invocationId` unik**. Aplikasi mengirim kembali `confirmationState: "CONFIRM" | "DENY"` terikat pada `invocationId` tersebut di dalam `sessionState`—dan secara eksplisit memisahkan *control-plane response* dari `inputText` chat biasa agar konfirmasi tidak pernah rancu dengan percakapan bebas.
- **AG-UI Protocol & CopilotKit — `threadId`, `runId`, Shared State & Dual HITL:**
  - Di [AG-UI Architecture](https://docs.ag-ui.com/concepts/architecture), [AG-UI Events](https://docs.ag-ui.com/concepts/events), [AG-UI State](https://docs.ag-ui.com/concepts/state), dan [AG-UI Interrupts Draft](https://docs.ag-ui.com/drafts/interrupts), protokol memisahkan **`threadId`** (konteks percakapan jangka panjang), **`runId`** (satu eksekusi spesifik), **`StateSnapshot` / `StateDelta`** (state terstruktur yang disinkronkan ke panel UI), dan terminal outcome `RunFinished { outcome: "interrupt", interrupts: [...] }` yang dilanjutkan dengan `resume: ResumeEntry[]`.
  - Di [CopilotKit Documentation](https://docs.copilotkit.ai/), HITL dibedakan menjadi **model-initiated** (`useHumanInTheLoop`—cocok untuk klarifikasi) vs **code-initiated** (`useInterrupt`—wajib untuk approval mutasi berisiko karena dipaksa oleh kode backend, bukan pilihan LLM).
- **XState / David Harel Statecharts — Orthogonal (Parallel) Regions:** Di [Stately / XState Parallel States](https://stately.ai/docs/parallel-states), sistem dengan beberapa sumbu state independen tidak boleh dimodelkan sebagai satu mesin datar karena memicu **ledakan kombinatorial state**. Memodelkan *Conversation/Dialogue*, *Active Change Proposal*, dan *Execution Run/Lock* sebagai **orthogonal regions** memungkinkan satu event (mis. `USER_MESSAGE` atau `ROUTER_SWITCHED`) ditangani secara terkoordinasi oleh tiap region tanpa menggandakan jumlah status.
- **Terraform & Kubernetes — Drift Detection & Optimistic Concurrency:**
  - Di [Terraform Plan](https://developer.hashicorp.com/terraform/cli/commands/plan) dan [Terraform State Locking](https://developer.hashicorp.com/terraform/language/state/locking), file plan menyimpan metadata **`lineage`** (identitas target/workspace) dan **`serial`** (versi snapshot state). Jika state berubah antara `plan` dan `apply`, Terraform menolak eksekusi dengan **`Error: Saved plan is stale`** dan mewajibkan re-plan; state lock mencegah dua mutasi berjalan bersamaan.
  - Di [Kubernetes API Concepts](https://kubernetes.io/docs/reference/using-api/api-concepts/), setiap objek membawa `metadata.resourceVersion`; mutasi yang membawa versi usang ditolak secara atomik dengan **`HTTP 409 Conflict`**, memaksa klien membaca ulang state terbaru sebelum menulis.
- **Temporal — Durable Approval Pattern:** Di [Temporal Documentation](https://docs.temporal.io/), persetujuan HITL dimodelkan sebagai state tunggu **tanpa konsumsi compute** (*zero-compute wait*) yang memiliki **durable TTL / expiration** dan menerima keputusan lewat *Update* sinkron yang tervalidasi (menolak payload kadaluarsa/ganda sebelum mengubah riwayat).

---

## 2. Diagnosis RForge Saat Ini vs Arsitektur Ortogonal yang Direkomendasikan

### 2.1 Kelemahan *Single Flat Session State Machine* di RForge Saat Ini

Berdasarkan inspeksi langsung terhadap implementasi RForge saat ini ([src/db/schema.ts](../src/db/schema.ts), [src/lib/agent/orchestrator.ts](../src/lib/agent/orchestrator.ts), dan [src/app/api/sessions/\[id\]/reply/route.ts](../src/app/api/sessions/%5Bid%5D/reply/route.ts)):

- `agent_sessions` memadatkan seluruh siklus hidup percakapan, rencana, dan eksekusi ke **satu kolom `status`** (14 enum datar: `CREATED`, `INSPECTING`, `AWAIT_CLARIFY`, `PLANNING`, `VALIDATING`, `AWAIT_APPROVAL`, `APPLYING`, `VERIFYING`, `ROLLING_BACK`, `DONE`, `DONE_WITH_WARNING`, `ROLLED_BACK`, `REJECTED`, `FAILED`).
- Hanya ada satu kolom `brief`, satu `agent_answer`, satu `router_target`, dan satu `plan` per sesi. Untuk mendukung follow-up sementara, `runFollowUpTurn` menyelundupkan jawaban sebelumnya ke dalam `clarify_qa.history` (baris 334–343 `orchestrator.ts`).
- `POST /api/sessions/[id]/reply` melakukan percabangan keras hanya berdasarkan `existing.status === "AWAIT_CLARIFY"` vs `FOLLOWUP_ALLOWED_STATUSES`. Akibatnya:
  1. Saat `AWAIT_CLARIFY`, pesan `"halo"` atau `"batal, ganti cek firewall aja"` langsung dipaksa masuk ke `runClarifyReply`, ditempel sebagai jawaban atas pertanyaan lama, dan tetap merencanakan `session.brief` lama tanpa inspeksi ulang!
  2. Saat `AWAIT_APPROVAL`, route `/reply` membalas `409 Conflict` (*"sedang memproses tugas lain"*), sehingga pengguna tidak bisa bertanya *"kenapa subnet-nya /24?"*, menyapa, atau membatalkan lewat chat.
  3. Saat `DONE`, setiap pesan lanjutan (`"makasih"`, `"halo"`) di `runFollowUpTurn` selalu memicu `inspectWithTools` (memukul REST API MikroTik + 2 panggilan Gemini).
  4. Belum ada `facts_fingerprint` atau `version` pada rencana sehingga perubahan manual di WinBox/CLI antara `INSPECT` dan `APPLY` tidak terdeteksi.

### 2.2 Perbandingan: Single Flat Session State vs Orthogonal Thread + Active Proposal + Run State

```mermaid
flowchart TB
    subgraph THREAD["Region 1: Conversation Thread (agent_sessions + session_messages)"]
        T1["Selalu terbuka untuk pesan user\n(kecuali saat mutasi aktif di-lock)"]
        T2["active_router_target\n(bisa diganti kapan saja di UI/chat)"]
        T3["session_messages[]\n(append-only: user, assistant,\ntool_summary, proposal_card, system_event)"]
    end

    subgraph PROPOSAL["Region 2: Active Change Proposal (change_proposals · 0 atau 1 aktif per thread)"]
        P0["NONE"] --> P1["CLARIFYING\n(original_goal, pending_questions, qa[])"]
        P1 -->|"cukup fakta"| P2["AWAIT_APPROVAL\n(router_target IMMUTABLE,\nplan_json, facts_fingerprint, version, expires_at)"]
        P0 -->|"langsung cukup fakta"| P2
        P1 -->|"cancel / topic_switch / router_switch"| P6["SUPERSEDED / CANCELLED"]
        P2 -->|"revisi valid"| P2
        P2 -->|"reject / cancel / router_switch / stale"| P6
        P2 -->|"approve + lock + fingerprint OK"| P3["EXECUTING\n(APPLYING → VERIFYING → ROLLING_BACK)"]
        P3 --> P4["COMPLETED / COMPLETED_WARNING / ROLLED_BACK / FAILED"]
    end

    subgraph RUN["Region 3: Active Turn / Execution Run (agent_runs / lease)"]
        R0["IDLE"] -->|"read/plan turn"| R1["RUNNING_READ\n(cancellable via AbortSignal /\nsupersede run_id)"]
        R0 -->|"apply/rollback"| R2["RUNNING_MUTATION\n(NON-CANCELLABLE by disconnect;\nreject 409 on concurrent write;\nbound to router_locks TTL)"]
        R1 --> R0
        R2 --> R0
    end

    THREAD -. "Turn Router\n(classify intent)" .-> PROPOSAL
    PROPOSAL -. "triggers" .-> RUN
```

| Dimensi Arsitektur | Single Flat Session State (RForge Saat Ini) | Orthogonal Thread + Proposal + Run (Rekomendasi) |
| :--- | :--- | :--- |
| **Unit Percakapan vs Unit Perubahan** | 1 sesi = 1 tugas = 1 status datar (`agent_sessions.status`). | 1 **Thread** (`agent_sessions`) menampung banyak **Messages** (`session_messages`) & 0..N **Change Proposals** (`change_proposals`, maks 1 berstatus aktif). |
| **Sapaan / Pertanyaan Meta** | Memicu `inspectWithTools` + 2 call Gemini atau ditolak `409`. | Ditangani *Pre-Flight Turn Router*: dijawab langsung dalam 0 tool call (1 call ringan / deterministik) tanpa menyentuh router atau merusak proposal aktif. |
| **Ganti Topik / Batal di Tengah Gate** | Pesan dipaksa jadi jawaban `clarify_qa` atas `brief` lama. | Classifier mendeteksi `cancel` / `new_topic` → menandai proposal aktif `CANCELLED`/`SUPERSEDED` secara eksplisit dan memulai alur baru di thread yang sama. |
| **Ganti Router Target** | Terkunci di 1 kolom `agent_sessions.router_target`; berisiko mismatch. | `thread.active_router_target` dapat berpindah; tiap `change_proposal` mengunci `router_target` secara **immutable**. Ganti router otomatis menandai proposal aktif lama `SUPERSEDED`. |
| **Drift / Stale Plan** | Tidak terdeteksi; `router_facts` bisa usang saat `APPLY`. | Proposal menyimpan `facts_fingerprint` (SHA-256) + `expires_at` (TTL). `POST /apply` memverifikasi ulang fingerprint di dalam `router_locks` sebelum mutasi (ala Terraform serial + K8s `resourceVersion`). |
| **Reload / Disconnect / Double-Submit** | Tidak ada `run_id`, tidak ada `idempotency_key`; riwayat pesan hilang kecuali `brief` + `agent_answer` terakhir. | `session_messages` penuh di Neon; `APPLY` berjalan sampai tuntas terlepas dari putusnya SSE; `idempotency_key` + `version` mencegah double-apply; `GET /api/sessions/[id]` memulihkan 100% UI. |
| **Audit & Handover Pack (BAST)** | Tercampur dalam 1 baris `agent_sessions`. | Setiap proposal yang tereksekusi punya `proposal_id`, `applied_resources`, `verification`, dan `audit_logs` terisolasi—1 thread bisa menghasilkan beberapa BAST bersih. |

---

## 3. Playbook Penanganan 6 Skenario Kritis di RForge

Bagian ini menjawab secara konkret bagaimana model ortogonal menangani 6 skenario paling rawan pada **Next.js App Router + Neon Postgres (`drizzle-orm/neon-http`) + SSE + RouterOS v7 HITL**.

### Skenario 1: Mid-Clarification Topic Switch / Greeting / Cancellation

**Masalah:** Proposal aktif berada di `CLARIFYING` (mis. agen bertanya *"Subnet berapa untuk bridge-tamu?"*), tetapi user mengetik:
- *(a) Sapaan/basa-basi:* `"halo"`, `"bentar ya"`
- *(b) Pertanyaan meta:* `"bedanya /24 sama /25 apa?"`
- *(c) Pembatalan:* `"gak jadi deh"`, `"batal"`
- *(d) Ganti topik penuh:* `"lupakan dulu, coba cek daftar firewall sekarang"`

**Solusi Best-Practice (Anthropic Routing + LangGraph `Command` Semantics):**
1. **Jangan pernah langsung memperlakukan teks bebas di `CLARIFYING` sebagai jawaban pertanyaan.** Jalankan **Turn Router** terlebih dahulu (aturan cepat regex/keyword untuk pembatalan eksplisit + 1 panggilan LLM ringan ber-schema Zod `TurnRouteSchema` menggunakan model cepat seperti `gemini-3.5-flash-lite` dengan konteks ringkas: `pending_questions` + `active_proposal.goal` + `user_message`).
2. **Aksi per kelas hasil routing:**
   - `clarify_answer`: gabungkan jawaban ke `proposal.clarify_qa`, lanjutkan `PLANNING` → `VALIDATING` (atau `CLARIFYING` lagi bila masih kurang; maks 3 putaran klarifikasi agar tidak loop).
   - `greeting` / `meta_question`: jawab pertanyaan/sapaan secara ramah di `session_messages` **tanpa mengubah status `proposal = CLARIFYING`** (kartu pertanyaan klarifikasi tetap terpin di panel kanan / akhir thread). Zero RouterOS tool call!
   - `cancel_proposal`: ubah `proposal.status = 'CANCELLED'`, catat event sistem di `session_messages`, dan konfirmasi bahwa tidak ada perubahan yang dijalankan.
   - `new_read_only` / `new_config_task`: tandai `proposal.status = 'SUPERSEDED'` (simpan alasan di metadata), tampilkan notice ringan (*"Rencana sebelumnya dibatalkan karena Anda beralih topik"*), lalu jalankan `INSPECT → DECIDE` untuk permintaan baru di thread yang sama.
3. **UX Guardrail:** Di UI kartu klarifikasi, sediakan tombol eksplisit **"Batal"** (mengirim aksi terstruktur `action: "cancel_proposal"`, 0 panggilan LLM) di samping input jawaban bebas.

### Skenario 2: Mid-Approval Non-Revision Prompt (Pertanyaan, Sapaan, Tugas Baru, Ganti Router)

**Masalah:** Proposal aktif berada di `AWAIT_APPROVAL` (rencana 6 langkah sudah lolos 9-rule Validator dan tampil di panel kanan). User tidak mengklik tombol Approve/Reject, melainkan mengetik di kotak chat.

**Solusi Best-Practice (OpenAI `RunState` Isolation + AWS Bedrock Control vs Chat Separation + Anthropic Routing):**
1. **Pisahkan kanal *Control Plane* dari *Chat Plane*:**
   - Aksi berisiko tinggi (**Approve & Apply**, **Confirm High Risk**, **Reject**) **wajib** melalui endpoint eksplisit (`POST /api/proposals/[id]/apply` dengan `proposalVersion` + `idempotencyKey` + `highRiskConfirmed`, dan `POST /api/proposals/[id]/reject`)—**jangan pernah** mengizinkan teks chat `"oke gas"` memicu `APPLY` tanpa klik tombol HITL backend-enforced (mencegah *accidental approval* & OWASP ASI09).
   - Kotak chat di `POST /api/sessions/[id]/messages` tetap terbuka saat `AWAIT_APPROVAL` dan melewati **Turn Router** dengan 5 cabang tegas:
     - `ask_about_plan` (*"kenapa pakai masquerade di ether1?"*, *"langkah 3 aman gak?"*): jawab dari `proposal.plan` + `proposal.router_facts` yang sudah tersimpan (**0 tool call router**), pertahankan `proposal.status = 'AWAIT_APPROVAL'`.
     - `greeting` (*"halo"*, *"tunggu sebentar"*): balas singkat, pertahankan `proposal.status = 'AWAIT_APPROVAL'`.
     - `revise_plan` (*"ubah subnet tamu ke 192.168.50.0/24"*): jalankan alur **Canonical State Replacement** (`revision_count + 1`, maks 10), validasi ulang 9-rule Validator, naikkan `proposal.version` (`v1 → v2`), dan reset centang `highRiskConfirmed` di UI.
     - `reject_or_cancel` (*"batalkan rencananya"*): transisikan `proposal.status = 'REJECTED'` (mirip `RunState.reject()` di OpenAI Agents SDK).
     - `new_unrelated_request` (*"cek dulu port mana yang nyala"* atau *"buatkan hotspot aja"*):
       - Jika **read-only diagnostic**: jalankan inspeksi baca-saja dan tampilkan jawaban di chat **sembari mempertahankan atau menandai proposal aktif sebagai `NEEDS_RECHECK`** (jika fakta router ternyata berubah!).
       - Jika **config request baru**: tandai proposal lama `SUPERSEDED` dan buat `change_proposal` baru (atau tawarkan konfirmasi bila proposal lama sudah mengalami revisi > 0).

### Skenario 3: Router Target Switching di Dalam Sesi Chat yang Sudah Ada

**Masalah:** User awalnya berdiskusi di `chr-vps` (sudah punya riwayat chat atau proposal `AWAIT_APPROVAL`), lalu mengubah dropdown router ke `hap-fisik` di thread yang sama.

**Solusi Best-Practice (Terraform `lineage` Binding):**
1. **Bedakan `thread.active_router_target` (mutable) dari `proposal.router_target` (immutable):**
   - Mengganti router di dropdown memanggil `PATCH /api/sessions/[id]/router` (atau dikirim sebagai `routerTarget` pada pesan berikutnya).
   - **Invariant Keamanan Keras:** `POST /api/proposals/[id]/apply` selalu membaca `proposal.router_target` yang tersimpan di baris `change_proposals` dan **menolak (`409 ROUTER_TARGET_MISMATCH`)** bila `request.routerTarget !== proposal.router_target` atau `thread.active_router_target !== proposal.router_target`.
2. **Efek samping saat router berubah:**
   - Jika ada proposal berstatus `CLARIFYING` atau `AWAIT_APPROVAL` milik router lama: transisikan otomatis ke `SUPERSEDED` (dengan `superseded_reason = 'ROUTER_SWITCHED'`), sisipkan *system divider message* di `session_messages` (*"Target router berpindah dari CHR VPS ke hAP Fisik. Proposal sebelumnya dinonaktifkan."*), dan bersihkan `router_facts` aktif sehingga permintaan berikutnya **wajib** melakukan `INSPECT` segar ke router baru.
   - Jika sedang ada eksekusi `APPLYING`/`VERIFYING`/`ROLLING_BACK`: **kunci dropdown router** di UI dan tolak di backend (`409`) hingga eksekusi selesai.

### Skenario 4: Stale Router Facts / Router State Drift antara `INSPECT` dan `APPLY`

**Masalah:** User menginspeksi `chr-vps` pukul 10:00, mendapat rencana `AWAIT_APPROVAL`, lalu baru mengklik Approve pukul 10:15—padahal pukul 10:05 juri lain atau admin via WinBox sudah mengubah bridge/IP/firewall di CHR yang sama.

**Solusi Best-Practice (Terraform `serial`/`lineage` + Kubernetes `resourceVersion` + Temporal TTL):**
1. **Hitung `facts_fingerprint` Deterministik saat `PLAN` selesai:**
   - Dari `router_facts` teredaksi yang relevan terhadap langkah rencana (daftar interface + running/bridge membership, IP addresses, DHCP servers/pools, NAT & firewall rules, DNS), serialisasikan secara kanonik (sorted keys, buang field volatil seperti `uptime`, `tx-byte`, `rx-byte`, `cpu-load`) lalu hitung **SHA-256 `facts_fingerprint`**.
   - Simpan `facts_fingerprint`, `facts_captured_at`, dan `expires_at` (mis. **15 menit** untuk CHR Sandbox bersama, 30 menit untuk perangkat lokal) di `change_proposals`.
2. **Gerbang *Pre-Apply Drift Check* di dalam `router_locks`:**
   Saat `POST /api/proposals/[id]/apply` dijalankan:
   1. Validasi `proposal.status === 'AWAIT_APPROVAL'`, `proposal.version === body.expectedVersion`, dan `NOW() < proposal.expires_at` (jika lewat TTL → `409 PROPOSAL_EXPIRED`).
   2. Ambil lock atomik `router_locks` untuk `proposal.router_target` (pola upsert kondisional di `docs/02-research-agentic-design.md` §4.3).
   3. Jalankan **lightweight fresh read** ke RouterOS (`0` panggilan LLM, hanya ~200–600 ms REST call) dan hitung ulang `live_fingerprint`.
   4. **Jika `live_fingerprint !== proposal.facts_fingerprint`:** lepaskan lock, tandai `proposal.status = 'STALE'`, kembalikan `409 ROUTER_STATE_DRIFT` beserta ringkasan objek yang berubah, dan tampilkan tombol **"Inspeksi Ulang & Perbarui Rencana"** di UI. **Jangan pernah memaksa `APPLY` di atas state yang bergeser.**
   5. **Jika cocok:** transisikan status ke `APPLYING` secara atomik (`WHERE status = 'AWAIT_APPROVAL' AND version = $expectedVersion`) lalu eksekusi langkah-langkah Compiler.

### Skenario 5: Browser Refresh / Disconnect / Double-Submit / Concurrent Tab saat `INSPECTING` / `APPLYING` / `VERIFYING`

**Masalah:** Di web app stateless Next.js/Vercel dengan SSE, user bisa me-refresh halaman, menutup laptop, mengklik tombol "Approve & Apply" 2 kali cepat, atau membuka sesi yang sama di 2 tab bersamaan.

**Solusi Best-Practice (LangGraph `MultitaskStrategy` + Vercel AI SDK `consumeStream()` + Postgres CAS):**

| Kasus Edge | Fase Baca (`INSPECTING` / `PLANNING` / `VALIDATING`) | Fase Mutasi (`APPLYING` / `VERIFYING` / `ROLLING_BACK`) |
| :--- | :--- | :--- |
| **Double-Submit / Klik Ganda / 2 Tab** | Kirim `clientMessageId` (UUID per submit) sebagai **idempotency key** unik di `session_messages`. Untuk run baca baru saat run lama masih berjalan, gunakan strategi **`reject` (409)** atau **`rollback`/supersede** via kolom `active_run_id` + conditional update (`WHERE active_run_id = $myRunId`) sehingga run lama yang terlambat selesai tidak bisa menimpa hasil run baru. | **Wajib `reject` (`409 Conflict`)** melalui 3 lapis sekaligus: (1) `idempotency_key` unik pada `apply` (klik ganda mengembalikan state/stream run yang sama, bukan menjalankan ulang), (2) atomic DB CAS `UPDATE change_proposals SET status='APPLYING' WHERE id=$id AND status='AWAIT_APPROVAL' AND version=$v RETURNING *`, (3) `router_locks` TTL per `router_target`. |
| **Browser Refresh / Tab Ditutup (Disconnect)** | Pantau `request.signal.aborted`: jika browser putus saat `INSPECTING`, boleh batalkan fetch RouterOS/Gemini secara bersih dan kembalikan `active_run_id = NULL` agar hemat kuota RPD. | **JANGAN batalkan eksekusi router saat SSE putus!** Pisahkan promise eksekusi dari `ReadableStream` SSE (tulis setiap progres langkah & `applied_resources` segera ke Neon Postgres di setiap iterasi loop, pola `consumeStream()` Vercel AI SDK + `after()`/`waitUntil` bila perlu). Jika browser di-refresh, klien memanggil `GET /api/sessions/[id]` → mendeteksi `proposal.status IN ('APPLYING','VERIFYING','ROLLING_BACK')` → otomatis polling ringan (tiap 1.5–2 detik) sampai status terminal tercapai. |
| **Serverless Crash / Timeout Mendadak** | `active_run_expires_at` (mis. 65 detik, sejajar `maxDuration = 60`) membuat lease baca otomatis *self-heal* bila fungsi Vercel terhenti. | `router_locks.expires_at` (120 detik) mencegah deadlock permanen; karena setiap `.id` MikroTik yang dibuat langsung ditulis ke `applied_resources` di Neon *segera setelah setiap langkah* (bukan menunggu akhir), user masih dapat memicu **Manual Rollback** bersih setelah reload. |

> **Anti Over-Engineering Note untuk RForge:** Tidak perlu menambah Redis Pub/Sub untuk *resumable SSE streams* (seperti `resumable-stream` di Vercel AI SDK) selama target deployment adalah sprint 21 hari di Vercel Hobby + Neon. **DB-backed step persistence + `GET /api/sessions/[id]` recovery polling** memberikan 100% keamanan data dan pemulihan UI pasca-reload dengan **0 infrastruktur tambahan**.

### Skenario 6: Persistensi Riwayat Multi-Turn Penuh (`session_messages`) vs Kolom Tunggal `brief` + `agent_answer`

**Masalah:** Di `src/db/schema.ts` saat ini, `agent_sessions` hanya memiliki `brief` (string tunggal) dan `agent_answer` (string tunggal). Ketika pengguna melakukan 5 turn percakapan (sapaan → diagnosa → klarifikasi → revisi → apply → pertanyaan lanjutan), turn sebelumnya tertimpa dan hilang saat reload halaman, dan `clarify_qa` terpaksa disalahgunakan sebagai penampung riwayat ad-hoc.

**Solusi Best-Practice (Vercel AI SDK `UIMessage` Parts + Anthropic Canonical Context Compaction):**
1. **Pisahkan *Display/Audit Transcript* dari *LLM Working Context*:**
   - **Untuk UI & Reload Persistence:** Simpan tabel **`session_messages`** (append-only, berurutan berdasarkan `seq` / `created_at`) dengan kolom `role` (`user | assistant | system`), `kind` (`text | answer_card | clarify_card | proposal_ref | tool_summary | execution_summary | router_switched`), `content_text`, `payload_json` (JSONB tervalidasi Zod), `proposal_id` (FK opsional), `router_target`, dan `client_message_id` (unique per session untuk dedup).
   - **Untuk LLM Working Context (Anti *Context Rot*):** Jangan kirim mentah semua `tool_summary` atau 50 pesan lama ke Gemini! Bentuk konteks prompt secara terkurasi (Anthropic Context Engineering):
     - **Turn Router:** 4–6 pesan teks terakhir + ringkasan 1 paragraf `active_proposal` (status, goal, pending questions).
     - **`INSPECT` / `PLAN` / `REVISE`:** `router_facts` segar teredaksi + `active_proposal.goal` + `active_proposal.clarify_qa` + `active_proposal.plan` terakhir (Canonical State Replacement) + maksimal 4 turn percakapan relevan terakhir.
2. **Keuntungan Langsung bagi RForge:**
   - `GET /api/sessions/[id]` mengembalikan `{ session, messages, activeProposal, proposals }` sehingga reload halaman merekonstruksi **100% feed chat + panel kanan** tanpa trik `localStorage` atau penyelundupan ke `clarify_qa`.
   - `agent_sessions.brief` tetap bisa dipertahankan sebagai *initial brief / subtitle* kompatibilitas mundur, sementara seluruh interaksi hidup di `session_messages` + `change_proposals`.

---

## 4. Cetak Biru Target Arsitektur untuk RForge (Neon + Drizzle + Next.js)

Skema berikut dirancang khusus agar **100% kompatibel dengan `drizzle-orm/neon-http`** (tanpa transaksi multi-round, mengandalkan query atomik / `db.batch()` dan *Optimistic Concurrency* via `version`):

### 4.1 Delta Skema Database (Drizzle / Neon PostgreSQL)

1. **`agent_sessions` (berperan sebagai *Conversation Thread*):**
   - `id`, `user_id`, `title`, `active_router_target` (mutable saat user ganti target), `active_proposal_id` (nullable UUID FK ke `change_proposals`), `active_run_id` (nullable UUID), `active_run_kind` (`'READ' | 'MUTATION' | null`), `active_run_expires_at` (timestamp TTL untuk self-healing lease), `created_at`, `updated_at`.
2. **`session_messages` (Append-Only Multi-Turn History):**
   - `id` (UUID), `session_id` (FK cascade), `seq` (serial/bigint atau timestamp + id), `client_message_id` (nullable text, unique index `(session_id, client_message_id)` untuk dedup double-submit), `role` (`user | assistant | system`), `kind` (`text | answer | clarify | proposal_update | execution_report | system_notice`), `router_target`, `proposal_id` (nullable FK), `content` (text), `payload` (jsonb tervalidasi Zod), `created_at`.
3. **`change_proposals` (Orthogonal Active/Historical Workflow Unit):**
   - `id` (UUID), `session_id` (FK cascade), `router_target` (**immutable** saat dibuat), `status` (`CLARIFYING | PLANNING | VALIDATING | AWAIT_APPROVAL | APPLYING | VERIFYING | ROLLING_BACK | DONE | DONE_WITH_WARNING | ROLLED_BACK | REJECTED | CANCELLED | SUPERSEDED | STALE | FAILED`), `version` (integer, default `1`, dinaikkan setiap mutasi/revisi untuk optimistic concurrency), `goal` (text), `clarify_qa` (jsonb), `router_facts` (jsonb), `facts_fingerprint` (text SHA-256), `facts_captured_at` (timestamp), `expires_at` (timestamp TTL approval), `plan` (jsonb), `validation` (jsonb), `revision_count` (integer), `apply_idempotency_key` (nullable text, unique), `applied_resources` (jsonb), `verification` (jsonb), `superseded_reason` (nullable text), `created_at`, `updated_at`.
4. **`router_locks` & `audit_logs` (tetap dipertahankan):**
   - Tambahkan kolom opsional `proposal_id` pada `audit_logs` agar audit trail per rencana/BAST dapat difilter bersih di thread multi-proposal.

### 4.2 Kontrak API yang Disarankan (Pemisahan Chat Plane vs Control Plane)

| Endpoint | Peran | Concurrency & Guardrail |
| :--- | :--- | :--- |
| `POST /api/sessions` | Buat thread baru + kirim pesan pertama (SSE). | Rate limit per user; langsung lewat **Turn Router** (sapaan tidak perlu `INSPECT`!). |
| `GET /api/sessions/[id]` | Ambil snapshot lengkap thread (`session`, `messages`, `activeProposal`, `proposals`, `auditLogs`). | Dipakai saat load awal, pindah sesi, dan recovery polling pasca-refresh. |
| `POST /api/sessions/[id]/messages` | Kirim pesan chat bebas kapan saja di thread (SSE). | Dedup via `clientMessageId`; tolak `409` hanya bila `active_run_kind === 'MUTATION'` (sedang `APPLY`/`ROLLBACK`); jalankan **Turn Router** sebelum `INSPECT`/`REVISE`/`CLARIFY`. |
| `PATCH /api/sessions/[id]/router` | Ganti `active_router_target` di dalam thread. | Tolak `409` bila sedang mutasi; otomatis tandai proposal aktif router lama `SUPERSEDED` + tambah `system_notice` ke `session_messages`. |
| `POST /api/proposals/[id]/cancel` | Tombol eksplisit "Batal" / "Reject" pada kartu Clarify atau Approval (0 LLM call). | Atomic CAS `WHERE status IN ('CLARIFYING','AWAIT_APPROVAL')`; tambah `system_notice`. |
| `POST /api/proposals/[id]/apply` | Tombol eksplisit "Approve & Apply" (SSE, run-to-completion). | Wajib `expectedVersion`, `idempotencyKey`, `highRiskConfirmed` (jika ada langkah high-risk); ambil `router_locks` → verifikasi `facts_fingerprint` & TTL → CAS ke `APPLYING` → eksekusi + persist per-step → `VERIFY` / `ROLLBACK`. |
| `POST /api/proposals/[id]/rollback` | Manual rollback pasca-apply atau recovery pasca-crash. | Ambil `router_locks`, baca `applied_resources` dari Neon, rollback urutan terbalik. |

### 4.3 Strategi *Turn Router* Hemat Kuota RPD (2 Lapis)

Agar tidak menguras kuota RPD Free Tier Gemini:
1. **Lapis 1 — Fast Deterministic Rules (0 LLM Call, <1 ms):**
   - Deteksi sapaan murni singkat (`"halo"`, `"hi"`, `"pagi"`, `"terima kasih"`, `"makasih"`, `"ok"`) saat tidak ada konteks teknis → balas langsung dari template kontekstual (menyebutkan router aktif & apa yang bisa dibantu, atau mengingatkan bila ada kartu klarifikasi/approval yang masih menunggu).
   - Deteksi pembatalan eksplisit (`"batal"`, `"cancel"`, `"gak jadi"`, `"reject"`) saat ada proposal aktif `CLARIFYING`/`AWAIT_APPROVAL` → langsung transisi `CANCELLED`/`REJECTED`.
2. **Lapis 2 — Lightweight Structured Classifier (1 Call Model Cepat, mis. `gemini-3.5-flash-lite`):**
   - Dipanggil untuk input non-trivial, menghasilkan Zod enum: `greeting_or_chitchat | meta_question | clarify_answer | plan_revision | cancel_proposal | read_only_diagnose | config_change | switch_router`.
   - Hanya `read_only_diagnose` dan `config_change` yang membuka gerbang `INSPECT` (memanggil 4 read tools RouterOS). `meta_question` dijawab langsung dari `proposal.plan` + `proposal.router_facts` tanpa menyentuh router!

---

## 5. Daftar Referensi Sumber Primer

1. **LangGraph — Persistence & Checkpointers:** [https://docs.langchain.com/oss/python/langgraph/persistence](https://docs.langchain.com/oss/python/langgraph/persistence)
2. **LangGraph — Interrupts & Human-in-the-Loop (`interrupt()`, `Command(resume=...)`):** [https://docs.langchain.com/oss/python/langgraph/interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts)
3. **LangGraph Platform — Double Texting & `MultitaskStrategy` (`enqueue`, `reject`, `interrupt`, `rollback`):** [https://docs.langchain.com/langgraph-platform/double-texting](https://docs.langchain.com/langgraph-platform/double-texting)
4. **Anthropic Engineering — Building Effective Agents (Workflows, Routing, Evaluator-Optimizer):** [https://www.anthropic.com/engineering/building-effective-agents](https://www.anthropic.com/engineering/building-effective-agents)
5. **Anthropic Engineering — Effective Context Engineering for AI Agents (Context Rot & Compaction):** [https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
6. **OpenAI Agents SDK (JS/TS) — Human-in-the-Loop (`needsApproval`, `RunState`, `approve`/`reject`):** [https://openai.github.io/openai-agents-js/guides/human-in-the-loop/](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/)
7. **OpenAI Agents SDK (Python) — Human-in-the-Loop:** [https://openai.github.io/openai-agents-python/human_in_the_loop/](https://openai.github.io/openai-agents-python/human_in_the_loop/)
8. **OpenAI Agents SDK (JS/TS) — Sessions (Conversation Memory vs RunState):** [https://openai.github.io/openai-agents-js/guides/sessions/](https://openai.github.io/openai-agents-js/guides/sessions/)
9. **OpenAI Platform Docs — Conversation State (Responses API):** [https://platform.openai.com/docs/guides/conversation-state](https://platform.openai.com/docs/guides/conversation-state)
10. **Vercel AI SDK — Chatbot Tool Usage (`needsApproval`, `addToolApprovalResponse`, `message.parts`):** [https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage)
11. **Vercel AI SDK — Chatbot Message Persistence (`consumeStream()`, `onFinish`, `validateUIMessages`):** [https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence)
12. **Vercel AI SDK — Chatbot Resume Streams (Disconnect vs Cancel):** [https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-resume-streams](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-resume-streams)
13. **AWS Bedrock Agents — Return of Control & Confirmation (`invocationId`, `CONFIRM`/`DENY`):** [https://docs.aws.amazon.com/bedrock/latest/userguide/agents-returncontrol.html](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-returncontrol.html)
14. **AWS Bedrock Agents — Control Session State (`sessionState`):** [https://docs.aws.amazon.com/bedrock/latest/userguide/agents-session-state.html](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-session-state.html)
15. **AG-UI Protocol — Architecture, Events, Shared State & Interrupts Draft:** [https://docs.ag-ui.com/concepts/architecture](https://docs.ag-ui.com/concepts/architecture) · [https://docs.ag-ui.com/concepts/events](https://docs.ag-ui.com/concepts/events) · [https://docs.ag-ui.com/concepts/state](https://docs.ag-ui.com/concepts/state) · [https://docs.ag-ui.com/drafts/interrupts](https://docs.ag-ui.com/drafts/interrupts)
16. **CopilotKit — Human-in-the-Loop & Shared State:** [https://docs.copilotkit.ai/](https://docs.copilotkit.ai/)
17. **Stately / XState — Parallel States (Orthogonal Regions):** [https://stately.ai/docs/parallel-states](https://stately.ai/docs/parallel-states)
18. **HashiCorp Terraform — `terraform plan` & State Locking (Stale Plan, `serial`, `lineage`):** [https://developer.hashicorp.com/terraform/cli/commands/plan](https://developer.hashicorp.com/terraform/cli/commands/plan) · [https://developer.hashicorp.com/terraform/language/state/locking](https://developer.hashicorp.com/terraform/language/state/locking)
19. **Kubernetes — API Concepts (`resourceVersion` Optimistic Concurrency & `409 Conflict`):** [https://kubernetes.io/docs/reference/using-api/api-concepts/](https://kubernetes.io/docs/reference/using-api/api-concepts/)
20. **Temporal — Durable Execution & Human-in-the-Loop Approval Pattern:** [https://docs.temporal.io/](https://docs.temporal.io/)
