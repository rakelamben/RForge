# Riset Sumber Primer: Evaluasi Model LLM Open-Source / Open-Weights untuk Agen AI MikroTik

> **Status:** 📚 Dokumen Riset Tambahan Pra-Fase 2 (System Design — Evaluasi Alternatif & Fallback LLM)  
> **Tanggal Riset:** 16 Desember 2026  
> **Konteks Proyek:** Agen AI Setup MikroTik RouterOS v7 ([01-spec.md](./01-spec.md), [02-research-agentic-design.md](./02-research-agentic-design.md), [mikrotik-agent-context.md](../mikrotik-agent-context.md))  
> **Batasan Kritis:** Deadline submission **6 Januari 2027** (target kirim 5 Jan, *feature freeze* 1 Jan — tersisa ±16 hari kerja implementasi), anggaran cadangan total **< Rp200.000**, hosting web di **Vercel**, UI & penjelasan **Bahasa Indonesia**, pola **Split 2-Call** (`INSPECT` memakai *Function Calling* + `tool_choice` wajib pada turn 1; `PLAN` memakai *Structured Output* ketat ke 3 cabang `answer | clarify | plan` + 8 *intent* Zod).  
> **Prinsip Riset:** Seluruh klaim faktual diverifikasi terhadap dokumentasi resmi vendor per Desember 2026 (DeepSeek, Alibaba Cloud Model Studio/Qwen, Groq, OpenRouter, Cerebras, Together AI, Cloudflare Workers AI, Ollama, vLLM, dan Google Gemini API).

---

## Ringkasan Eksekutif & Rekomendasi Tegas

### 5 Temuan & Jebakan Kompatibilitas Paling Kritis (*Compatibility Traps*)

1. **Jebakan DeepSeek — `json_object` Longgar & Larangan `tool_choice: "required"` saat Thinking:** Pada endpoint standar Chat Completions DeepSeek (`/chat/completions`), `response_format` hanya mendukung `{"type": "json_object"}` (tidak menegakkan skema JSON; wajib menyebut kata `"json"` di prompt), sementara mode *strict* JSON Schema hanya tersedia di **beta tool-calling** (`https://api.deepseek.com/beta`) atau pada **Responses API** terpisah. Lebih kritis lagi, pada *thinking/reasoning mode*, DeepSeek **menolak `tool_choice: "required"` dengan error `400`** dan mewajibkan replay field non-standar `reasoning_content` di tiap *multi-turn tool call*. Selain itu, DeepSeek **tidak punya Free Tier berkelanjutan** (saldo $0 → `402 Insufficient Balance`), tidak menyediakan jaminan ZDR eksplisit, dan memproses data di server **RRC**.
2. **Jebakan Groq Free Tier — Batas TPM Sangat Sempit (~8.000 TPM) & `strict: true` Terbatas:** Meski Groq menyediakan Free Tier tanpa kartu kredit serta kebijakan **No-Training + ZDR toggle**, kuota token per menit (*TPM*) pada Free Tier untuk model utama dibatasi sangat rendah (~8.000 TPM). Satu panggilan fase `PLAN` yang memuat *system prompt*, `router_facts`, dan definisi skema 8 *intent* dapat langsung terkena `429 Too Many Requests` atau `413 Request Too Large` bahkan pada request pertama. Selain itu, mode *constrained decoding* `strict: true` hanya tersedia di subset model tertentu dan mensyaratkan semua properti `required` + `additionalProperties: false`.
3. **Jebakan OpenRouter `:free` — Batas 50 RPD, Privasi Training Opt-In, & Heterogenitas Endpoint:** Akun tanpa deposit dibatasi **20 RPM / 50 RPD** (cukup hanya ±15–20 sesi per hari). Lebih berbahaya, banyak penyedia endpoint `:free` di OpenRouter **merekam/melatih model dengan prompt** (OpenRouter memisahkan kontrol privasi model gratis vs berbayar; memblokir provider yang melatih akan menyingkirkan banyak model `:free`). Selain itu, dukungan `json_schema` ditentukan **per-provider**, bukan per-model, sehingga wajib menyertakan parameter routing `require_parameters: true`.
4. **Kandidat Open-Weights Cloud Terkuat = Qwen (Alibaba Cloud Model Studio — Region Singapore):** Jika tim memang membutuhkan provider open-weights cloud, **Alibaba Cloud Model Studio (Singapore, `dashscope-intl.aliyuncs.com/compatible-mode/v1`)** jauh mengungguli DeepSeek/Groq Free/OpenRouter Free: mendukung `response_format: { type: "json_schema", strict: true }`, latensi rendah ke Indonesia, kualitas Bahasa Indonesia sangat matang, **no-training + ZDR tersedia**, serta **kuota gratis 1 juta token per model (90 hari)** dengan sakelar *"Free quota only"* anti-overcharge. Syarat utamanya: tetap nonaktifkan `enable_thinking` pada fase `INSPECT` (karena `enable_thinking=True` menolak `tool_choice: "required"`), dan akun internasional memerlukan verifikasi KYC/kartu.
5. **Self-Hosted (Ollama / vLLM) Mustahil di Vercel, tetapi Senjata Kuat untuk Narasi Pasca-Lomba:** Vercel Serverless tidak memiliki GPU dan tidak bisa menjalankan Ollama/vLLM, sementara VPS murah (< Rp200.000, tanpa GPU) terlalu lambat dan sempit RAM untuk model 14B–32B yang andal dalam tool calling + Bahasa Indonesia. Namun, karena Ollama dan vLLM keduanya mengekspos endpoint OpenAI-compatible (`/v1/chat/completions`) dengan dukungan `json_schema` + `tools`, menjaga seam `LlmGateway` tetap **vendor-agnostic** memberi jalur produksi **100% on-premise / zero-cloud-leak** yang sangat kuat untuk Proposal, Pitch Deck, dan Skripsi.

### Keputusan Rekomendasi untuk Deadline 6 Januari 2027

| Horizon | Pilihan Direkomendasikan | Alasan Singkat |
| :--- | :--- | :--- |
| **Versi Lomba (16 Des 2026 – 6 Jan 2027)** | **Opsi A: Gemini-Only Fallback** (`GEMINI_MODEL_PRIMARY` → `GEMINI_MODEL_FALLBACK`) di balik kontrak `LlmGateway` yang **vendor-agnostic** | Risiko teknis terendah untuk sisa ±16 hari kerja; 1 SDK (`@google/genai`), 1 kontrak JSON Schema, bucket RPD terpisah antar model Flash & Flash-Lite, dan opsi asuransi Paid Tier 1 (~$5 / Rp80rb) jauh lebih hemat jam kerja daripada men-debug dua mesin *constrained decoding*. |
| **Stretch Goal (hanya jika inti beres ≤ 29 Des) / Roadmap v2** | **Opsi B: Tambah 1 `OpenAICompatibleLlmGateway`** (target utama: **Qwen Singapore** untuk cloud fallback, dan **Ollama/vLLM** untuk mode lokal/on-premise) | Satu adapter ~180–250 baris membuka akses sekaligus ke Qwen, Groq, OpenRouter, vLLM, dan Ollama tanpa menyentuh Validator, Compiler, Executor, atau UI. |

---

## 1. API First-Party Open-Weights (DeepSeek & Qwen)

### 1.1 DeepSeek API (`api-docs.deepseek.com`)

Berdasarkan dokumentasi resmi DeepSeek API ([Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing), [JSON Output](https://api-docs.deepseek.com/guides/json_mode), [Function Calling](https://api-docs.deepseek.com/guides/tool_calls), [Terms & Privacy](https://www.deepseek.com/)):

- **Model Aktif & Harga (Akhir 2026):**
  DeepSeek memberlakukan skema harga dinamis **Off-Peak** (diskon 50%) dan **Peak** (Senin–Jumat 01:00–04:00 & 06:00–10:00 UTC, alias **08:00–11:00 & 13:00–17:00 WIB** — tepat di jam kerja & jam presentasi final Indonesia!):

| Model | Konteks | Input Cache Miss (Off-Peak / Peak) | Input Cache Hit (Off-Peak / Peak) | Output (Off-Peak / Peak) |
| :--- | :---: | :---: | :---: | :---: |
| **`deepseek-flash`** (*DeepSeek-V4.1-Flash*) | 1M | \$0.15 / \$0.30 per 1M | \$0.003 / \$0.006 per 1M | \$0.60 / \$1.20 per 1M |
| **`deepseek-v4-pro`** (*DeepSeek-V4-Pro*) | 1M | \$0.66 / \$1.32 per 1M | \$0.022 / \$0.044 per 1M | \$1.98 / \$3.96 per 1M |

  *(Alias standar seperti `deepseek-chat` dan `deepseek-reasoner` masih digunakan pada sejumlah endpoint kompatibilitas.)*
- **Model Bisnis / Free Tier:** **Tidak ada Free Tier berkelanjutan.** Akun memerlukan saldo prabayar (*top-up* non-nol); bila saldo habis, API mengembalikan **`402 Insufficient Balance`** (tersedia endpoint cek saldo `/api/get-user-balance`).
- **Jebakan Structured Output (`json_object` vs `json_schema`):**
  - Pada **Chat Completions** standar (`https://api.deepseek.com/chat/completions`), `response_format` utamanya hanya mendukung **`{"type": "json_object"}`** (*loose JSON*). Ini hanya menjamin sintaks JSON valid — **tidak menjamin** kepatuhan terhadap *discriminated union* `answer | clarify | plan` maupun 8 *intent* kita. Selain itu, prompt **wajib mengandung kata `"json"`** dan menyertakan contoh struktur, serta berisiko respons terpotong atau diganti spasi jika gagal parse.
  - Mode **`strict: true`** di endpoint beta (`https://api.deepseek.com/beta`) hanya berlaku untuk **parameter Function/Tool Calling**, bukan untuk `response_format` Chat Completions.
  - Dukungan `response_format: { type: "json_schema" }` secara eksplisit didokumentasikan pada **Responses API** terpisah — artinya tidak *drop-in compatible* dengan `OpenAICompatibleAdapter` berbasis Chat Completions standar.
- **Jebakan Function Calling + Reasoning / Thinking Mode:**
  - Ketika mode berpikir (*thinking mode* / `deepseek-reasoner`) aktif, **`tool_choice: "required"` dan named tool choice DILARANG (`400 Bad Request`)**; hanya `auto` dan `none` yang diizinkan. Ini bertabrakan dengan jaminan kode *Read Before Ask* di turn 1 fase `INSPECT` kecuali *thinking mode* dimatikan.
  - Pada percakapan *multi-turn tool calls* dalam *thinking mode*, DeepSeek mewajibkan aplikasi **mengembalikan field `reasoning_content`** pada riwayat pesan assistant sebelumnya; jika klien OpenAI standar membuangnya, API langsung menolak dengan error `400: The reasoning_content in the thinking mode must be passed back to the API`.
- **Privasi & Residensi Data:**
  - Tidak ada jaminan eksplisit **Zero Data Retention (ZDR)** maupun klausa *blanket no-training* untuk API standar pada dokumentasi publiknya (kebijakan privasi umum mencakup penggunaan input untuk peningkatan layanan/model).
  - Seluruh data diproses dan disimpan di server **Republik Rakyat Tiongkok (PRC)**. Bagi agen jaringan yang membaca topologi router klien, ketiadaan ZDR dan residensi data di luar yurisdiksi regional menjadi poin rentan saat tanya jawab juri (meski kita sudah punya redaksi/masking).

---

### 1.2 Qwen / Alibaba Cloud Model Studio (`alibabacloud.com/help/en/model-studio`)

Berdasarkan dokumentasi resmi Alibaba Cloud Model Studio Internasional ([Model Studio Docs](https://www.alibabacloud.com/help/en/model-studio/), [OpenAI-Compatible API & Structured Outputs](https://www.alibabacloud.com/help/en/model-studio/structured-output), [Function Calling](https://www.alibabacloud.com/help/en/model-studio/qwen-function-calling), [Data Privacy & ZDR](https://www.alibabacloud.com/help/en/model-studio/data-security)):

- **Endpoint Internasional (Singapore — Latensi Rendah ke Indonesia):**
  `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` (OpenAI-compatible penuh dengan `DASHSCOPE_API_KEY`).
- **Model Aktif, Harga & Kuota Gratis (Region Singapore, Akhir 2026):**

| Model ID / Varian | Input (per 1M token) | Output (per 1M token) | Kuota Gratis Pengguna Baru (Singapore, 90 hari) |
| :--- | :---: | :---: | :---: |
| **`qwen3.8-flash`** | \$0.15 | \$0.47 | **1 Juta Token** |
| **`qwen3.7-flash`** (≤ 32K input) | \$0.03 | \$0.13 | — |
| **`qwen4-35b-a3b`** *(open-weight hosted)* | \$0.06 | \$0.36 | **1 Juta Token** |
| **`qwen3.7-plus`** (≤ 256K input) | \$0.40 | \$1.60 | **1 Juta Token** |
| **`qwen4-max`** | \$1.50 | \$4.50 | **1 Juta Token** |

  - **Keunggulan Kontrol Biaya:** Model Studio menyediakan pengaturan **"Free quota only"** di konsol billing sehingga panggilan otomatis berhenti jika kuota 1 juta token gratis habis (tanpa risiko tagihan kejutan). Untuk proyek kita (~10K token total per sesi), 1 juta token gratis pada 1 model saja sudah setara **±80–100 sesi penuh gratis**!
  - **Hambatan Aktivasi:** Akun Alibaba Cloud Internasional umumnya memerlukan verifikasi identitas (KYC) dan penautan metode pembayaran/kartu saat pendaftaran.
- **Structured Outputs (`json_schema`) & Function Calling:**
  - Mendukung penuh **`response_format: { type: "json_schema", json_schema: { name, strict: true, schema } }`** langsung di endpoint OpenAI-compatible (`/compatible-mode/v1`), selain `json_object` (yang juga mewajibkan kata `"json"` di prompt).
  - Mendukung Function Calling (`tools`) secara native.
  - **Jebakan yang Wajib Dihindari:** Sama seperti DeepSeek, bila fitur penalaran mendalam **`enable_thinking=True`** diaktifkan, parameter **`tool_choice: "required"` atau object-form akan memicu error kompatibilitas** (hanya `tool_choice: "auto"` yang didukung saat thinking aktif). Solusinya mudah: set `enable_thinking: false` secara eksplisit pada panggilan fase `INSPECT` (sehingga `tool_choice: "required"` berjalan normal).
- **Privasi & Residensi Data:**
  - **Komitmen No-Training Eksplisit:** Alibaba Cloud Model Studio secara tegas menyatakan data input/output pelanggan **tidak digunakan untuk melatih atau menyempurnakan model Qwen**.
  - **Residensi Singapore & Zero Data Retention (ZDR):** Default retensi operasional maksimal 30 hari, namun tersedia kontrol **ZDR per-workspace** di region **Singapore** yang menjamin prompt dan respons tidak ditulis ke penyimpanan persisten.

---

## 2. Platform Inferensi & Router Open-Weights (Groq, OpenRouter, Cerebras, Together, Cloudflare)

Berikut perbandingan faktual dari dokumentasi resmi masing-masing platform per akhir 2026:

| Platform & Docs Primer | Model Open-Weights Relevan | Free Tier & Rate Limit | Strict `json_schema` | `tool_choice: "required"` | Privasi / Training Free Tier | Verdict untuk Proyek Ini |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Groq**<br>([Docs](https://console.groq.com/docs/rate-limits), [Structured Outputs](https://console.groq.com/docs/structured-outputs), [Data Controls](https://console.groq.com/docs/your-data)) | `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, lini Llama terbaru | Tanpa kartu kredit. ~10–30 RPM, 100–1.000 RPD, **tetapi TPM sangat ketat (~8.000 TPM)** pada Free Tier (batas dibagi per organisasi) | `strict: true` (token-level) hanya di subset model tertentu (wajib semua field `required` + `additionalProperties: false`); lainnya `best-effort` | Ya (`auto`, `none`, `required`) | **Sangat Baik:** No-training pada semua tier + **ZDR toggle** tersedia di Console | **Tidak aman sebagai Free Tier** karena **8.000 TPM** rawan memicu `429`/`413` pada payload `PLAN` + `router_facts`. Layak hanya di Developer Plan (pay-as-you-go). |
| **OpenRouter**<br>([Docs](https://openrouter.ai/docs), [Structured Outputs](https://openrouter.ai/docs/features/structured-outputs), [Privacy](https://openrouter.ai/docs/features/privacy-and-logging)) | Router ke puluhan model `:free` (mis. Gemma 4, Qwen, Llama, atau auto-router `openrouter/free`) | Tanpa deposit: **20 RPM & 50 RPD**. Deposit ≥\$10: hingga 1.000 RPD (tetap 20 RPM) | Didukung **per-endpoint** (tidak semua provider mendukung); **wajib** set `provider: { require_parameters: true }` | Ya, bergantung endpoint terpilih | **Jebakan Besar di `:free`:** Banyak endpoint gratis merekam/melatih pada prompt; kontrol privasi gratis terpisah dari berbayar (`provider.zdr: true` memangkas opsi gratis) | **Berisiko untuk produksi/demo lomba:** 50 RPD terlalu kecil, risiko privasi di `:free`, dan kualitas respons tidak konsisten jika memakai `openrouter/free`. |
| **Cerebras**<br>([Inference Docs](https://inference-docs.cerebras.ai/), [Structured Outputs](https://inference-docs.cerebras.ai/capabilities/structured-outputs)) | `gpt-oss-120b`, `qwen-3.8-27b` | Free tier / kredit promo awal (mis. \$5) dengan limit RPM/TPM ketat | Ya (`type: "json_schema"`, `strict: true`) | Ya (mendukung strict tool schemas & parallel calls) | Kebijakan cloud standar (cek DPA/tier aktif di konsol) | Latensi super cepat, bagus untuk eksperimen, namun bukan pengganti free-tier permanen. |
| **Together AI**<br>([Structured Outputs](https://docs.together.ai/docs/json-mode), [Function Calling](https://docs.together.ai/docs/function-calling)) | Katalog luas Qwen, Llama, DeepSeek | Free tier eksperimental berbatas ketat; utama pay-as-you-go | Ya (*server-side constrained decoding* pada level sampler) | Ya (multi-turn `tool_calls`) | Kontrol privasi enterprise pada tier berbayar | Solid untuk pay-as-you-go, tetapi tidak lebih murah/dekat daripada Qwen Singapore. |
| **Cloudflare Workers AI**<br>([Workers AI Docs](https://developers.cloudflare.com/workers-ai/), [JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)) | Model open-weights edge (Llama, Qwen, Gemma, dll.) | **10.000 Neurons/hari gratis** tanpa kartu kredit | Ya (`response_format: { type: "json_schema" }`) | Ya (native & `@cloudflare/ai-utils`) | Infrastruktur edge Cloudflare | Model pada free neuron umumnya kelas kecil–menengah; kurang optimal dibanding Flash/Qwen3.8 untuk skema 8-intent + Bahasa Indonesia kompleks. |

### Ringkasan Jebakan Teknis Lintas-Platform

1. **Perbedaan Dialek `strict: true` pada JSON Schema:**
   OpenAI-style *strict structured outputs* (dipakai oleh Groq, Qwen, Cerebras, OpenRouter) menegakkan aturan lebih kaku daripada JSON Schema umum: setiap objek **wajib** memiliki `additionalProperties: false`, **semua properti wajib masuk array `required`** (field opsional harus ditulis sebagai nullable `["string", "null"]`), dan beberapa engine menolak `oneOf` di *top-level* (harus diratakan atau memakai `anyOf` / wrapper object). Artinya, satu skema Zod yang lulus di `responseJsonSchema` Gemini **belum tentu otomatis diterima** oleh `strict: true` di Groq/Qwen tanpa fungsi normalisasi skema tambahan.
2. **Batas TPM Free Tier Sering Lebih Mematikan daripada RPD:**
   Tim sering hanya melihat angka RPD (mis. 1.000 RPD di Groq), padahal pada arsitektur agen dengan *tool definitions* + *router snapshot JSON* + *8-intent schema*, ukuran 1 prompt mudah menyentuh **4.000–7.000 token**. Limit 8.000 TPM membuat 2 panggilan dalam 1 menit (atau 1 retry Validator!) langsung terkena `429`.

---

## 3. Self-Hosted / Lokal Open-Source (Ollama & vLLM)

Berdasarkan dokumentasi resmi [Ollama OpenAI Compatibility & Structured Outputs](https://ollama.com/blog/structured-outputs) ([Docs](https://docs.ollama.com/)) dan [vLLM Structured Outputs & Tool Calling](https://docs.vllm.ai/en/latest/features/structured_outputs.html):

- **Kapabilitas Teknis:** Keduanya sudah matang untuk pola Split 2-Call kita:
  - **Ollama (`/v1/chat/completions`, port `11434`):** Mendukung `response_format: { type: "json_schema", ... }` (atau parameter native `format`) serta `tools` / `tool_calls` (direkomendasikan `temperature: 0` untuk kepatuhan skema).
  - **vLLM (`/v1/chat/completions`, port `8000`):** Mendukung *guided decoding* berkecepatan tinggi melalui backend **XGrammar / Outlines / Guidance** (`response_format: { type: "json_schema" }`) dan *tool calling* native (`--enable-auto-tool-choice` + `--tool-call-parser`).

### 3.1 Mengapa TIDAK Layak untuk Deployment Lomba 21 Hari (Vercel)

1. **Ketidakcocokan Arsitektur Vercel:** Vercel menjalankan *Serverless Functions* tanpa GPU, batas ukuran bundle kecil, dan siklus hidup *ephemeral*. Ollama/vLLM **tidak dapat dijalankan di Vercel**.
2. **Ketidaklayakan di VPS Murah (< Rp200.000):** VPS KVM Rp50.000–Rp150.000/bulan hanya menyediakan 2–4 vCPU dan 2–8 GB RAM tanpa GPU.
   - Model kecil 3B–4B yang muat di CPU/RAM tersebut **tidak cukup andal** untuk *tool selection*, penalaran konflik subnet/NAT, skema 8 *intent* kompleks, dan penjelasan Bahasa Indonesia yang natural.
   - Model open-weights yang cukup andal untuk *agentic tool calling* + Bahasa Indonesia (minimal kelas **14B–32B kuantisasi 4-bit**, seperti Qwen 14B/32B) membutuhkan **10–24 GB VRAM/RAM** dan GPU agar latensi tetap di bawah 5–15 detik per panggilan. Sewa VPS GPU komersial per bulan jauh melampaui anggaran Rp200.000.

### 3.2 Mengapa SANGAT Bernilai untuk Narasi Pasca-Lomba, Produksi & Skripsi

Meski tidak di-deploy untuk demo publik juri, jalur **Local Open-Weights (Ollama / vLLM)** adalah jawaban arsitektural paling kuat untuk keberatan utama teknisi jaringan: **"Bagaimana jika klien saya melarang data topologi/config router dikirim ke cloud LLM mana pun?"**

- **Sinergi dengan Roadmap v2 (Desktop App / Local Connector di `01-spec.md`):** Pada v2 (Electron/Tauri yang berjalan di laptop teknisi di LAN klien agar mendukung auto-discovery MNDP), laptop teknisi modern (Apple Silicon 24–32 GB atau laptop GPU 12–16 GB VRAM) atau server GPU internal perusahaan (vLLM) dapat menjalankan model lokal Qwen/Llama.
- **Zero-Refactor di Inti Sistem:** Karena **Validator, Compiler, Executor, Verifier, dan Rollback seluruhnya deterministik dan terpisah di balik seam `LlmGateway`**, berpindah dari Gemini Cloud ke Ollama/vLLM lokal hanya membutuhkan satu adapter OpenAI-compatible dengan `LLM_BASE_URL=http://localhost:11434/v1` — **0% data konfigurasi router keluar dari LAN**, sekaligus menghilangkan biaya token bulanan.
- **Nilai Tambah Skripsi:** Membuka eksperimen pembandingan terukur (*ablation study*) antara Gemini Cloud vs Qwen/Llama Lokal pada metrik *schema validity rate*, *plan accuracy*, latensi, dan kepatuhan keselamatan terhadap set *Golden Prompt* UMKM.

---

## 4. Analisis Trade-Off Rekayasa & Kompetisi (3 Opsi)

### Estimasi Biaya Nyata per 100 Sesi Penuh

Asumsi 1 sesi agen penuh (1× `INSPECT` paralel + 1× `PLAN` + rata-rata 0,5× revisi/retry) ≈ **8.000 input token + 2.000 output token** (kurs acuan **\$1 ≈ Rp16.000**):

| Provider & Model | Harga per 1M Token (In / Out) | Estimasi per 1 Sesi | Estimasi 100 Sesi (Dev + Demo + Penjurian) | Catatan Kuota & Privasi |
| :--- | :---: | :---: | :---: | :--- |
| **Gemini 3.8 Flash** (Free Tier) | \$0 | Rp0 | **Rp0** | 5–10 RPM, ~20–250 RPD per proyek; **ada risiko review/training** (redaksi wajib) |
| **Gemini 3.5 Flash-Lite** (Free Tier) | \$0 | Rp0 | **Rp0** | ~15 RPM, ~500 RPD (bucket terpisah dari 3.8 Flash); **ada risiko review/training** |
| **Gemini 3.8 Flash** (Paid Tier 1) | \$0.75/\$3.75 (s.d. 31 Des) → \$1.50/\$7.50 (mulai 1 Jan) | ~Rp240 → ~Rp480 | **~Rp24.000 – Rp48.000** *(prepay min \$5 ≈ Rp80.000)* | Limit tinggi, **No-Training** |
| **Gemini 3.5 Flash-Lite** (Paid Tier 1) | \$0.30 / \$2.50 | ~Rp120 | **~Rp12.000** *(bagian dari saldo \$5 yang sama)* | Limit sangat tinggi, **No-Training** |
| **Qwen3.8-Flash** (Alibaba Cloud SG) | \$0.15 / \$0.47 *(Free quota 1M token / 90 hari)* | Rp0 *(atau ~Rp34 pasca-kuota)* | **Rp0** *(dalam 1M token gratis)* | **No-Training + ZDR**, latensi SG rendah; perlu KYC/kartu akun Alibaba Cloud |
| **DeepSeek `deepseek-flash`** | \$0.15–\$0.30 / \$0.60–\$1.20 | ~Rp38 – Rp77 | **~Rp4.000 – Rp8.000** *(wajib top-up)* | **Tanpa ZDR/no-training jelas**, server RRC, hanya `json_object` di Chat Completions |

> **Catatan Anggaran Tim (< Rp200.000):** Setelah pendaftaran lomba reguler (**Rp79.000**) dan 1 bulan VPS KVM murah untuk CHR Sandbox (**±Rp40.000–Rp60.000**), sisa dana cadangan realistis adalah **±Rp60.000–Rp80.000**. Artinya, bila tim ingin jaminan anti-429 saat pekan penjurian (6–19 Jan), dana sisa tersebut cukup untuk **1 akun Paid Tier 1 Gemini (\$5 ≈ Rp80.000)** jika diperlukan, sementara seluruh fase pengembangan tetap **Rp0** menggunakan Free Tier + `ScriptedLlmGateway`.

---

### Perbandingan Objektif 3 Opsi Arsitektur

| Dimensi Evaluasi | Opsi A: Gemini-Only Fallback (`3.8-flash` → `3.5-flash-lite`) | Opsi B: Hybrid Cross-Provider (`Gemini` + `OpenAICompatibleAdapter` ke Qwen/Groq) | Opsi C: Open-Weights sebagai Primary (mis. Qwen SG menggantikan Gemini) |
| :--- | :--- | :--- | :--- |
| **Usaha Kode & Integrasi** | **Sangat Rendah (~30–50 baris)** — 1 `GeminiLlmGateway`, cukup loop fallback model saat status `429`/`503` + retry eksponensial. | **Menengah–Tinggi (~180–250 baris + 1–2 hari uji)** — butuh `OpenAICompatibleLlmGateway`, normalizer JSON Schema untuk `strict: true`, mapping `tool_calls`, dan dua kali *Golden Prompt Evaluation*. | **Menengah (~150–200 baris)** — mengganti `@google/genai` dengan `openai` SDK / `fetch` ke `dashscope-intl.aliyuncs.com`; tetap perlu normalizer JSON Schema & uji Bahasa Indonesia penuh. |
| **Risiko Kompatibilitas Skema & Tool Calling** | **Rendah (1 target untuk diverifikasi)** — cukup pastikan `z.toJSONSchema()` + Split 2-Call (`mode: 'ANY'` → `responseJsonSchema`) lolos 100% di lini Gemini. | **Sedang–Tinggi** — harus menjaga 1 skema Zod 3-cabang × 8-intent agar sinkron di dua mesin decoding berbeda (Gemini vs OpenAI `strict: true`), plus menghindari jebakan `enable_thinking`/`reasoning_content`/8K TPM. | **Sedang** — Qwen Singapore mendukung `json_schema` `strict: true` + `tools`, namun harus mematikan `enable_thinking` saat `tool_choice: "required"` dan tidak memakai `oneOf` bermasalah. |
| **Ketahanan Rate Limit & Outage saat Demo Live** | **Baik** — fallback `3.8-flash` → `3.5-flash-lite` memakai **bucket RPD berbeda** (+500 RPD gratis); satu-satunya risiko tersisa adalah outage global seluruh layanan Google Gemini. | **Terbaik secara teori** — tahan outage single-vendor, *tetapi* hanya jika provider kedua bukan Groq Free (8K TPM) atau OpenRouter Free (50 RPD), melainkan Qwen SG atau akun berbayar. | **Baik (Qwen SG)** — 1M token gratis untuk 100 sesi; tetapi tetap *single-vendor* jika tidak punya fallback kedua. |
| **Kualitas Bahasa Indonesia & Penalaran Jaringan** | **Sangat Baik** — Gemini Flash sangat kuat dalam Bahasa Indonesia informal UMKM + istilah MikroTik. | **Tergantung fallback** — jika jatuh ke Qwen3.8-Flash/Plus tetap sangat baik; jika jatuh ke model kecil (Llama 8B/27B) kualitas penjelasan Bahasa Indonesia & kepatuhan intent bisa turun. | **Sangat Baik (Qwen3.7-Plus / 3.8-Flash)** — Qwen seri 3.x/4 memiliki performa Bahasa Indonesia & teknis jaringan yang kuat; model Llama/DeepSeek lebih sering mencampur bahasa atau bertele-tele. |
| **Privasi Data Jaringan** | Free Tier: risiko review manusia (dimitigasi **Redaksi & Masking wajib**). Paid Tier 1: **No-Training**. | Jika fallback ke **Qwen SG (ZDR)** atau **Groq (ZDR)**: privasi kuat. Jika fallback ke DeepSeek/OpenRouter `:free`: **memperburuk privasi**. | **Qwen SG unggul di Free Quota** (No-Training + ZDR bahkan di kuota gratis 1M token). |
| **Kesesuaian Konteks Lomba (GDGoC IPB & Deadline 6 Jan)** | **Paling Optimal** — nol utang teknis baru di sprint 16 hari, sangat rapi untuk rubrik *Fungsionalitas & Stabilitas* (20%) serta *Penguasaan Teknis* (25% final, 1 kode jalur LLM yang dikuasai semua 3 anggota). | **Over-engineering jika dikerjakan sebelum inti stabil** — risiko membuang 2 hari krusial yang seharusnya dipakai untuk hardening CHR/hAP, Ordered Auto-Rollback, dan video demo 1-take. | **Kurang strategis untuk lomba ini** — membuang investasi desain `@google/genai` yang sudah matang di `01-spec.md`, menambah friksi pendaftaran KYC/kartu Alibaba Cloud, tanpa menaikkan skor rubrik secara langsung. |

---

## 5. Implikasi Langsung & Rencana Aksi untuk Fase 2 (System Design)

1. **Kunci Opsi A untuk Versi Lomba (6 Januari 2027), tetapi Jaga Seam `LlmGateway` 100% Vendor-Agnostic:**
   - Definisikan antarmuka `LlmGateway` dengan tipe domain internal proyek (bukan tipe dari `@google/genai`):
     - `inspectWithTools(input: InspectRequest): Promise<InspectTurnResult>`
     - `generateDecision(input: DecisionRequest): Promise<AgentDecision>` (divalidasi oleh Zod `AgentDecisionSchema`)
   - Implementasi produksi v1: `GeminiLlmGateway` yang membaca env var `GEMINI_MODEL_PRIMARY` (mis. `gemini-3.8-flash`) dan `GEMINI_MODEL_FALLBACK` (mis. `gemini-3.5-flash-lite`), otomatis *failover* ketika menerima error transient (`429`, `500`, `503`, timeout).
   - Implementasi uji: `ScriptedLlmGateway` untuk seluruh *automated tests* (0 token terbakar).
2. **Strategi Anti-429 Tanpa Membakar Hari Kerja:**
   - Cek kuota aktual di `https://aistudio.google.com/rate-limit` pada Hari 1 Fase 2.
   - Terapkan `rate limit` per IP di API Route + *parallel function calling* di fase `INSPECT` agar 1 sesi normal hanya memakai **2–3 panggilan LLM**.
   - Jika kuota Free Tier terasa sempit saat mendekati 6 Januari, aktifkan **Paid Tier 1 Google AI Studio** (\$5 prepay ≈ Rp80.000, masih masuk batas anggaran cadangan < Rp200.000) dengan *budget alert* ketat — ini menyelesaikan masalah limit sekaligus privasi (*no-training*) dalam 15 menit tanpa menambah 1 baris kompleksitas adapter.
3. **Posisi Opsi B & Open-Weights dalam Roadmap (Stretch Goal & Nilai Jual Proposal/Pitch Deck):**
   - **Jangan** bangun `OpenAICompatibleLlmGateway` sebelum seluruh jalur inti (CHR + hAP + Validator + Ordered Auto-Rollback + Verifier + Handover Pack) lulus pengujian 30+ kali sebelum *feature freeze* 1 Januari.
   - Jika seluruh fitur inti sudah hijau sebelum 29 Desember, barulah tambahkan `OpenAICompatibleLlmGateway` (target utama **Alibaba Cloud Model Studio Singapore `qwen3.8-flash`** dengan `enable_thinking: false`) sebagai *optional fallback* melalui env var `FALLBACK_OPENAI_BASE_URL` & `FALLBACK_OPENAI_MODEL`.
   - Di **Proposal Teknis (Bab Dampak & Keberlanjutan)** dan **Pitch Deck**, tekankan keunggulan desain *Dependency Inversion* pada `LlmGateway`:
     > *"Karena seluruh logika keselamatan (Validator, Compiler, Executor, Rollback) bersifat deterministik dan terisolasi di balik antarmuka `LlmGateway`, sistem tidak terkunci pada satu vendor LLM. Untuk adopsi produksi di lingkungan dengan kebijakan privasi jaringan ketat, backend dapat diarahkan ke model open-weights lokal (seperti Qwen atau Llama melalui Ollama/vLLM pada workstation teknisi) tanpa mengubah satu baris pun mesin eksekusi RouterOS."*

---

## Daftar Sumber Primer

1. **DeepSeek API Documentation** — Models & Pricing (`deepseek-flash`, `deepseek-v4-pro`, Peak/Off-Peak): [https://api-docs.deepseek.com/quick_start/pricing](https://api-docs.deepseek.com/quick_start/pricing)
2. **DeepSeek API Documentation** — JSON Output (`response_format: json_object`): [https://api-docs.deepseek.com/guides/json_mode](https://api-docs.deepseek.com/guides/json_mode)
3. **DeepSeek API Documentation** — Function Calling, Strict Mode Beta, & Thinking Mode `tool_choice` / `reasoning_content` constraints: [https://api-docs.deepseek.com/guides/tool_calls](https://api-docs.deepseek.com/guides/tool_calls)
4. **Alibaba Cloud Model Studio (International / Singapore)** — OpenAI Compatibility, Structured Output (`json_schema`), Function Calling (`enable_thinking` constraints), Free Quota, & Zero Data Retention (ZDR): [https://www.alibabacloud.com/help/en/model-studio/](https://www.alibabacloud.com/help/en/model-studio/)
5. **GroqCloud Documentation** — Rate Limits (Free Tier vs Developer Plan), Structured Outputs (`strict: true` vs `best-effort`), Tool Use, & Data Controls / ZDR: [https://console.groq.com/docs/rate-limits](https://console.groq.com/docs/rate-limits), [https://console.groq.com/docs/structured-outputs](https://console.groq.com/docs/structured-outputs), [https://console.groq.com/docs/your-data](https://console.groq.com/docs/your-data)
6. **OpenRouter Documentation** — Free Models (`:free`, `openrouter/free`), Rate Limits, Structured Outputs (`require_parameters`), & Privacy / Logging / ZDR: [https://openrouter.ai/docs](https://openrouter.ai/docs), [https://openrouter.ai/docs/features/structured-outputs](https://openrouter.ai/docs/features/structured-outputs), [https://openrouter.ai/docs/features/privacy-and-logging](https://openrouter.ai/docs/features/privacy-and-logging)
7. **Cerebras Inference Documentation** — Structured Outputs & Tool Calling: [https://inference-docs.cerebras.ai/](https://inference-docs.cerebras.ai/)
8. **Together AI Documentation** — Structured Outputs (Constrained Decoding) & Function Calling: [https://docs.together.ai/docs/json-mode](https://docs.together.ai/docs/json-mode), [https://docs.together.ai/docs/function-calling](https://docs.together.ai/docs/function-calling)
9. **Cloudflare Workers AI Documentation** — Free Tier (Neurons), JSON Mode, & Function Calling: [https://developers.cloudflare.com/workers-ai/](https://developers.cloudflare.com/workers-ai/)
10. **Ollama Documentation & Blog** — Structured Outputs (`json_schema`), Tool Calling, & OpenAI Compatibility (`/v1/chat/completions`): [https://ollama.com/blog/structured-outputs](https://ollama.com/blog/structured-outputs), [https://docs.ollama.com/](https://docs.ollama.com/)
11. **vLLM Documentation** — Structured Outputs (XGrammar/Outlines/Guidance) & OpenAI-Compatible Tool Calling Server: [https://docs.vllm.ai/en/latest/features/structured_outputs.html](https://docs.vllm.ai/en/latest/features/structured_outputs.html)
12. **Google Gemini Developer API Documentation** — Pricing (Paid Tier 1), Rate Limits, & Data Privacy: [https://ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing), [https://ai.google.dev/gemini-api/docs/rate-limits](https://ai.google.dev/gemini-api/docs/rate-limits)
