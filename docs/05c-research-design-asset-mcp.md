# Riset Sumber Primer: Free Design Reference MCP & Custom Asset Generation MCP (`fal.ai`, `Higgsfield`, dll.) untuk Antigravity

> **Status:** 📚 Dokumen Riset Pendukung Implementasi UI & Aset Visual (Pasca-Finalisasi `docs/05-ui-design-system.md`)  
> **Tanggal Riset:** 16 Desember 2026  
> **Konteks Proyek:** **RForge (Router Forge)** — Next.js 16 + Tailwind CSS v4 + `shadcn/ui` (`--base radix`) + `@phosphor-icons/react` + **FigCraft** + **Google Antigravity** (sisa **20 hari** menuju deadline **6 Januari 2027**, tim 3 orang).  
> **Dasar Proyek:** [05-ui-design-system.md](./05-ui-design-system.md) · [05a-research-ui-design.md](./05a-research-ui-design.md) · [05b-research-frontend-stack.md](./05b-research-frontend-stack.md)  
> **Prinsip Riset:** Seluruh status rilis, lisensi, transport MCP, limit *free tier*, dan harga diverifikasi terhadap sumber primer resmi (dokumentasi resmi, repositori GitHub, halaman pricing/API, serta dokumentasi resmi MCP Google Antigravity per Desember 2026).

---

## Ringkasan Eksekutif (TL;DR)

1. **Jangan samakan *Real App Screen Galleries* (seperti Mobbin/Refero) dengan *Component Registries* (seperti `shadcn/ui`):**
   - Untuk **Real App Screen Inspiration (Mobbin-like)** yang benar-benar **gratis & punya MCP resmi/aktif**, opsi riil di akhir 2026 sangat terbatas: **`DesignTaste` (`https://designtaste.wtf/api/mcp/`)** (MIT, gratis 100%, *zero-auth*, fokus *website/landing inspiration*) dan **`A1 Gallery` (`https://www.a1.gallery/api/mcp`)** (*free tier* 50 tool call/hari, butuh akun gratis). Sementara **Refero MCP** ternyata **berbayar (Pro)**, **InspoAI Studio** berlisensi **non-komersial (PolyForm Noncommercial)**, dan **Dribbble / Behance / Pinterest / Land-book** tidak punya MCP resmi gratis (hanya scraper komunitas yang rapuh).
   - Untuk **Production UI Component & Block Registries**, pemenang mutlaknya adalah **Official `shadcn/ui` MCP** (`shadcn@latest mcp`, 100% gratis MIT). Cukup pasang **satu** MCP ini, lalu daftarkan registry pihak ketiga yang kompatibel (`@magicui`, `@originui` / `@coss`, `@aceternity`) di `components.json` agar Antigravity dapat mencari & memasang komponen langsung. Sebagai pembanding, **`21st.dev` MCP** (dulu *Magic MCP*) memang punya *free tier*, tetapi dibatasi hanya **2 install kode komponen per hari**.
2. **Custom Asset Generation MCP (`fal.ai` vs `Higgsfield AI` vs disambiguasi "fla AI"):**
   - **`fal.ai` Official MCP (`https://mcp.fal.ai/mcp`)** adalah pilihan **paling tepat & ekonomis** jika RForge butuh aset visual kustom di luar bawaan Antigravity: mendukung **Streamable HTTP** native untuk Antigravity, menyediakan **Recraft V3 SVG (native vector)**, **FLUX**, dan **BiRefNet v2 (background removal)**, tanpa biaya langganan bulanan (*pay-as-you-go prepaid credits*).
   - **`Higgsfield AI` Official MCP (`https://mcp.higgsfield.ai/mcp`)** memang ada (Streamable HTTP + OAuth 2.0), tetapi **TIDAK jalan di Free Tier** — wajib langganan web berbayar mulai **USD 19/bulan** (Starter), dan fokus utamanya adalah *cinematic video / product marketing visual* (kurang cocok untuk aset UI statis NetOps). Developer API `cloud.higgsfield.ai` berpola *pay-as-you-go* terpisah, tetapi hanya via REST API / SDK / `@higgsfield/cli` (bukan official API-key MCP).
   - **Disambiguasi "fla AI":** Jika yang dimaksud bukan `fal.ai`, ada **`FLORA AI` (`flora.ai` / `florafauna.ai`)** yang memiliki Official Streamable HTTP MCP di `https://agents.flora.ai/mcp`, dan **`Flair.ai`** (fotografi produk e-commerce) yang hanya memiliki Enterprise/Developer REST API tanpa official MCP server.
3. **Verdict Pragmatis RForge (Sisa 20 Hari ke 6 Jan 2027):**
   - **Baseline Wajib (USD 0, 5 menit setup):** Pakai **Antigravity built-in `image-generator`** + **Official `shadcn/ui` MCP** + **`@phosphor-icons/react`** + **FigCraft** (opsional tambah **`DesignTaste` MCP** karena *zero-auth* & gratis).
   - **Ekstensi Opsional (USD 5–10 sekali top-up):** Tambahkan **`fal.ai` Official MCP** *hanya jika* tim butuh vektor **SVG Recraft V3** atau **potong background transparan BiRefNet** untuk hero 3D industrial. **Skip** Higgsfield MCP, Mobbin/Refero MCP, dan 21st.dev berbayar selama sprint 20 hari ini.

---

## 1. Free Design Reference / Inspiration & UI Pattern MCP Servers (Alternatif Mobbin)

Sebelum memilih MCP, penting memisahkan **dua kategori yang sangat berbeda**:

1. **Kategori A — Real App Screen & Web Inspiration Galleries (Mobbin-like):** Menyimpan tangkapan layar (*screenshots*), *user flows*, dan *visual design DNA* dari produk/website nyata untuk inspirasi tata letak, hierarki, dan estetika.
2. **Kategori B — Production UI Component & Block Registries:** Menyediakan kode komponen/blok UI siap pasang (React + Tailwind CSS + Radix/Base UI) beserta skema dependensinya.

### 1.1 Kategori A: Real App Screen & Web Inspiration Galleries (Mobbin-like)

Sumber primer: [DesignTaste (`ethanplusai/designtaste`)](https://github.com/ethanplusai/designtaste) · [DesignTaste Live Site](https://designtaste.wtf) · [A1 Gallery](https://www.a1.gallery) · [Refero Pricing & MCP](https://refero.design) · [InspoAI Studio GitHub](https://github.com/inspoai-studio/inspoai-studio) · [Monet Registry GitHub](https://github.com/monet-design/monet-registry) · [Pinterest MCP Community (`Nuu-maan/pinterest-mcp`)](https://github.com/Nuu-maan/pinterest-mcp)

| Platform / Repo | Status MCP & Transport | Gratis vs Berbayar (Fakta Primer Des 2026) | Jenis Konten | Status Maintenance & Catatan Kritis |
|---|---|---|---|---|
| **DesignTaste** (`ethanplusai/designtaste`) | **Resmi (Open-Source)** — Streamable HTTP: `https://designtaste.wtf/api/mcp/` | **100% Gratis (MIT License)** — *Zero-auth*, tanpa akun, tanpa API key | Galeri website terkurasi, *screenshots*, *design DNA* (warna, tipografi, struktur layout) | Aktif (~350+ GitHub stars). **Terbaik di kelas gratis**, tetapi fokusnya *web/landing page inspiration*, bukan *multi-step SaaS/mobile user flow* sedalam Mobbin. |
| **A1 Gallery** (`a1.gallery`) | **Resmi (Hosted)** — Streamable HTTP: `https://www.a1.gallery/api/mcp` | **Freemium** — *Free tier* **50 tool calls/hari** (perlu akun A1 gratis); Pro hingga 2.000 calls/hari | Seksi web nyata (*hero*, *pricing*, dll.) beserta metrik keras (spacing, warna, border radius) | Aktif & berguna untuk referensi *section* landing page. Memerlukan pendaftaran akun gratis. |
| **Refero** (`refero.design`) | **Resmi (Hosted)** — `https://api.refero.design/mcp` | **BERBAYAR untuk MCP** — *Free tier* web terbatas & **TIDAK mendapat akses MCP/Figma plugin**. Wajib Pro (~USD 10–20/bln tergantung siklus tagihan). | Layar produk nyata & *user flows* (paling mirip Mobbin) | Aktif & berkualitas tinggi, tetapi **bukan alternatif gratis** untuk MCP. |
| **InspoAI Studio** (`inspoai-studio/inspoai-studio`) | **Resmi (Self-hostable / Built-in MCP)** | **Waspada Lisensi:** *Source-available* dengan **PolyForm Noncommercial License 1.0.0** (dilarang untuk penggunaan komersial tanpa lisensi terpisah) | Generator UI & referensi layar produk nyata | ~45+ stars; relatif baru. Hindari jika ingin lisensi permisif bebas risiko komersial/kompetisi. |
| **Monet** (`monet-design/monet-registry`) | **Belum fokus native MCP** (fokus CLI & registry komponen React) | Gratis di GitHub, namun **belum mencantumkan file lisensi OSI standar** | Registry komponen React yang dipasarkan sebagai "penerus open-source Mobbin" | ~430+ stars; sebenarnya lebih dekat ke *component registry* daripada galeri *app flow* murni. |
| **Godly** (`godly-mcp-server`) | **Unofficial Community MCP** (GitHub) | Gratis (open-source scraper atas `godly.design`) | Tangkapan layar & referensi web *award-winning* dari Godly | Tidak resmi; rentan rusak jika struktur halaman `godly.design` berubah. |
| **Dribbble / Behance / Pinterest / Land-book** | **TIDAK ADA Official MCP Gratis** — hanya *community wrappers* / scraper (mis. `Nuu-maan/pinterest-mcp`, `terryso/mcp-pinterest`, atau konektor pihak ketiga Composio/Corsair) | Scraper butuh cookie sesi browser / headless browser; API resmi Pinterest lebih condong ke manajemen board/Ads | Shots kreatif, moodboard, portofolio visual | **Tidak direkomendasikan untuk RForge.** Rapuh terhadap *rate-limit*/anti-bot, sering tidak dirawat, dan inspirasi Dribbble/Pinterest cenderung berupa konsep artistik daripada pola UX produk nyata. |

> **Kejujuran Realistis:** Hingga Desember 2026, **belum ada MCP server 100% gratis yang setara 1:1 dengan kedalaman *multi-screen SaaS/mobile product flows* milik Mobbin atau Refero Pro**. Jika membutuhkan referensi *web/landing page* langsung di dalam agen secara gratis, **`DesignTaste` MCP** (dan opsional **`A1 Gallery`**) adalah pilihan paling jujur dan bebas friksi. Untuk referensi *UX flow* SaaS NetOps RForge, riset arsitektur informasi & `05-ui-design-system.md` yang sudah selesai jauh lebih akurat daripada menebak dari galeri generik.

---

### 1.2 Kategori B: Production UI Component & Block Registries

Sumber primer: [shadcn/ui Official MCP Docs](https://ui.shadcn.com/docs/mcp) · [shadcn/ui Registry Directory](https://ui.shadcn.com/docs/registry) · [21st.dev MCP & Pricing](https://21st.dev/mcp) · [GitHub `21st-dev/magic-mcp`](https://github.com/21st-dev/magic-mcp) · [Magic UI MCP Docs](https://magicui.design/docs/mcp) · [GitHub `magicuidesign/mcp`](https://github.com/magicuidesign/mcp) · [GitHub `cosscom/ui` (Origin UI / COSS UI)](https://github.com/cosscom/ui) · [Aceternity UI Registry](https://ui.aceternity.com) · [HyperUI GitHub (`markmead/hyperui`)](https://github.com/markmead/hyperui) · [daisyUI Blueprint MCP](https://daisyui.com) · [Tailwind Plus Community MCP (`@willis84/tailwindplus-mcp`)](https://github.com/willis84/tailwindplus-mcp)

| Library / Registry | Status MCP & Transport | Gratis vs Berbayar (Fakta Primer Des 2026) | Cara Integrasi Terbaik ke Antigravity | Kecocokan untuk RForge |
|---|---|---|---|---|
| **Official `shadcn/ui` MCP** (`shadcn@latest mcp`) | **Resmi (First-Party)** — Stdio via `npx shadcn@latest mcp` | **100% Gratis (MIT)**, tanpa API key, tanpa kuota | Langsung di `mcp_config.json`. **Bonus terbesar:** Otomatis membaca semua *third-party registries* di `components.json`! | **WAJIB (Sangat Cocok).** Stack RForge sudah mengunci `shadcn/ui --base radix` + Tailwind v4. |
| **Magic UI** (`magicui.design`) | **Resmi** — via `@magicui` registry di `shadcn` MCP *atau* repo resmi `magicuidesign/mcp` (`@magicuidesign/cli`) | **Freemium** — 150+ komponen animasi dasar **gratis (MIT)**; *templates/blocks Pro* berbayar | Cukup tambahkan `"@magicui": "https://magicui.design/r/{name}.json"` di `components.json` (tak perlu server MCP terpisah!) | **Opsional ringan** (hanya untuk aksen halus landing page; hati-hati RForge menghindari bloat Framer Motion/`motion`). |
| **Origin UI / COSS UI** (`originui.com` / `coss.com/ui`) | **Native `shadcn` Registry** + community MCP (`kelvinchng/origin-ui-mcp`) | **100% Gratis (MIT)** | Tambahkan `"@coss": "https://coss.com/ui/r/{name}.json"` atau `"@originui": "https://originui.com/r/{name}.json"` di `components.json` | **Sangat Baik** untuk pola *form controls*, *inputs*, *stepper*, *badges*, dan *tables* yang bersih & fungsional. |
| **Aceternity UI** (`ui.aceternity.com`) | **Native `shadcn` Registry** (`registry.json`) + community MCP (`rudra016/aceternityui-mcp`) | **Freemium** — komponen inti gratis (MIT); paket komponen/template Pro berbayar | Tambahkan `"@aceternity": "https://ui.aceternity.com/registry/{name}.json"` di `components.json` | **Kurang Cocok** untuk RForge (estetika Aceternity cenderung *dark glow / heavy Framer Motion*, bertabrakan dengan desain *Light-First 3D Tactile Industrial* tanpa `motion`). |
| **21st.dev MCP** *(rebranded dari Magic MCP `@21st-dev/magic`)* | **Resmi (First-Party)** — Streamable HTTP (`https://21st.dev/api/mcp` + header `x-api-key`) atau legacy Stdio (`@21st-dev/magic@latest`) | **Freemium Ketat:** Pencarian 12.000+ komponen gratis unlimited, tetapi **dibatasi hanya 2 install kode komponen per hari** di Free Tier. Builder Plan mulai ~USD 6/bln (tagihan tahunan) untuk unlimited; Builder + AI ~USD 15/bln. | Streamable HTTP di `mcp_config.json` dengan `x-api-key` | **Opsional rendah.** Batas 2 install/hari di *free tier* terlalu sempit untuk sprint cepat, sedangkan `shadcn` MCP + `@coss`/`@originui` sudah gratis unlimited. |
| **HyperUI** (`markmead/hyperui`) | **Tidak ada official npm MCP server** — menyediakan Markdown / `llms.txt` & *agent skills* di repositori | **100% Gratis (MIT)** | Referensikan langsung file Markdown/HTML Tailwind dari web/repo bila butuh blok sederhana | **Cukup sebagai referensi manual**, tidak perlu pasang MCP. |
| **daisyUI** (`daisyui.com`) | **Official `daisyUI Blueprint` MCP = BERBAYAR** (lisensi komersial); gratis hanya via `llms.txt` / wrapper komunitas | Library CSS gratis (MIT), tetapi **MCP resminya berbayar** | Tidak relevan | **SKIP.** RForge memakai `shadcn/ui` + Tailwind v4 murni, bukan daisyUI. |
| **Tailwind Plus** *(dulu Tailwind UI)* | **Tidak ada official MCP** — hanya community indexer lokal (`@willis84/tailwindplus-mcp`, `mcp-tailwindplus`) | **BERBAYAR (Lisensi komersial Tailwind Plus)** — community MCP hanya mengindeks file ekspor yang sudah Anda beli | Tidak relevan tanpa lisensi berbayar | **SKIP.** |

#### Trik Arsitektur "1 MCP untuk Semua Registry" (`components.json`)

Alih-alih memenuhi `mcp_config.json` dengan 4–5 MCP komponen berbeda (yang memboroskan context window Antigravity), cukup jalankan **Official `shadcn/ui` MCP** saja lalu daftarkan registry gratis di `components.json` proyek Next.js RForge:

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "registries": {
    "@coss": "https://coss.com/ui/r/{name}.json",
    "@originui": "https://originui.com/r/{name}.json",
    "@magicui": "https://magicui.design/r/{name}.json"
  }
}
```

Dengan konfigurasi ini, Antigravity dapat menanyakan komponen dari `shadcn`, `@coss`/`@originui`, maupun `@magicui` lewat **satu** server MCP resmi dengan **biaya USD 0**.

---

## 2. Custom Asset Generation MCP untuk Antigravity: `fal.ai`, `Higgsfield AI`, & Disambiguasi "fla AI"

### 2.1 `fal.ai` (Official First-Party MCP Server)

Sumber primer: [fal.ai Official MCP Docs](https://fal.ai/docs/mcp) · [fal.ai MCP Overview](https://fal.ai) · [fal.ai Models — Recraft V3](https://fal.ai/models/fal-ai/recraft/v3/text-to-image) · [fal.ai Models — BiRefNet v2](https://fal.ai/models/fal-ai/birefnet/v2) · [fal.ai Pricing & Billing](https://fal.ai/pricing)

- **Status MCP:** **Resmi (First-Party)**, dikelola langsung oleh tim fal.ai dan membuka akses ke 600–1.000+ model generatif (gambar, vektor SVG, video, audio, 3D, *background removal*).
- **Transport & Endpoint (Kompatibel Penuh dengan Antigravity):**
  1. **Streamable HTTP + API Key (Paling stabil untuk Antigravity `mcp_config.json`):**
     - Endpoint: `https://mcp.fal.ai/mcp`
     - Auth Header: `Authorization: Bearer YOUR_FAL_KEY`  
     *(Catatan kritis: Jangan tertukar dengan Platform MCP `https://api.fal.ai/v1/mcp/platform` yang memakai skema `Authorization: Key YOUR_FAL_KEY`; endpoint generation MCP `https://mcp.fal.ai/mcp` memakai **`Bearer`** sesuai dokumentasi resmi fal.ai).*
  2. **Streamable HTTP + Browser OAuth Relay:**
     - Endpoint: `https://mcp.fal.ai/mcp-relay` (login browser OAuth tanpa menyimpan API key manual).
- **Tools Utama yang Diekspos ke Antigravity:**
  - *Discovery & Cost Guard:* `search_models`, `get_model_schema`, `get_pricing` (estimasi biaya sebelum generate!), `recommend_model`, `search_docs`.
  - *Execution:* `run_model` (sinkron), `submit_job` & `check_job` (asinkron untuk model berat), `upload_file` (unggah aset lokal ke CDN fal sebagai input *img2img* / *background removal*).
- **Model Terbaik di `fal.ai` untuk Custom UI Assets RForge:**

| Kebutuhan Aset UI RForge | Model Endpoint di `fal.ai` | Estimasi Biaya (Des 2026) | Catatan Penggunaan untuk RForge |
|---|---|---|---|
| **Ilustrasi Vektor Asli (SVG)** *(hero diagram isometrik / empty state editorial)* | `fal-ai/recraft/v3/text-to-image` *(style `vector_illustration`)* atau Recraft V4 | ~USD 0,04/gambar (raster) · **~USD 0,08/gambar (SVG vektor)** | Menghasilkan **true SVG** yang tajam di layar Retina & mudah di-theme. *(Ingat: ikon UI tetap 100% `@phosphor-icons/react`, Recraft hanya untuk ilustrasi besar!).* |
| **Visual Hero 3D Tactile Industrial** *(perangkat router/rack hardware estetik)* | **FLUX 3 / FLUX 3 Klein** atau **FLUX Schnell / Dev** | ~USD 0,003–0,014 (Schnell/Klein draft) · **~USD 0,048 / 1 MP image** (FLUX 3 standard) | Cocok membuat 1–2 aset hero *industrial hardware* bergaya palet `#D8DBDA`, `#515558`, `#0D0D0D`, `#FF1E01`. |
| **Background Removal** *(agar aset transparan mulus di Light & Dark Mode)* | `fal-ai/birefnet/v2` atau `Rmbg` | **~USD 0,000575 / detik komputasi** (< USD 0,01 per gambar) hingga ~USD 0,018/gambar | Memotong latar belakang hero 3D / stiker secara presisi agar tidak terlihat kotak putih saat pengguna menekan Dark Toggle. |

- **Model Harga & Free Credits (Jujur):**
  - Menghubungkan MCP server **gratis (USD 0 langganan bulanan)**.
  - Sistem tagihan adalah **prepaid pay-as-you-go credits**: Anda hanya membayar output yang berhasil (*server error* & waktu antre tidak dicas), dan permintaan otomatis berhenti (`402 error`) jika saldo habis — aman dari tagihan tak terduga.
  - **Tidak ada permanent free tier** atau jaminan kredit gratis baku untuk setiap akun baru (terkadang ada kredit trial/promo terbatas, namun tidak bisa diandalkan). Meski begitu, top-up kecil **USD 5–10** sudah cukup untuk menghasilkan **50–150+ aset UI berkualitas produksi** plus *background removal*.

---

### 2.2 `Higgsfield AI` ("highfield") — Official MCP vs Developer API

Sumber primer: [Higgsfield Official MCP](https://mcp.higgsfield.ai/mcp) · [Higgsfield Web & Pricing](https://higgsfield.ai) · [Higgsfield Developer Portal (`open.higgsfield.ai`)](https://open.higgsfield.ai) · [Higgsfield API Keys Dashboard (`cloud.higgsfield.ai`)](https://cloud.higgsfield.ai/api-keys) · [npm `@higgsfield/cli`](https://www.npmjs.com/package/@higgsfield/cli)

Higgsfield AI per akhir 2026 **memisahkan dua ekosistem secara tegas** — sangat penting untuk tidak tertukar:

| Dimensi | **1. Higgsfield Official MCP (`https://mcp.higgsfield.ai/mcp`)** | **2. Higgsfield Developer API (`https://api.higgsfield.ai` via `cloud.higgsfield.ai`)** |
|---|---|---|
| **Transport & Integrasi** | **Streamable HTTP** (`https://mcp.higgsfield.ai/mcp`) — bisa langsung ke Antigravity `mcp_config.json` (atau lewat `npx -y mcp-remote`) | **REST API / Python SDK (`higgsfield-client`) / CLI (`@higgsfield/cli`)** — tidak menyediakan official API-key remote MCP server |
| **Autentikasi** | **OAuth 2.0 (PKCE + DCR)** via login browser akun web `higgsfield.ai` (tanpa API key) | **API Key + Secret** (`Authorization: Key <HF_API_KEY_ID>:<HF_API_KEY_SECRET>`) dari `cloud.higgsfield.ai/api-keys` |
| **Harga & Free Tier** | **TIDAK JALAN di Free Tier!** Wajib langganan web berbayar: **Starter USD 19/bln** (270 kredit), **Plus USD 59/bln** (1.200 kredit), **Ultra USD 129+/bln** (3.000–9.000 kredit). Bahkan akun dengan kuota "Unlimited" di web tetap memotong kredit saat lewat MCP/CLI. | **Pay-as-you-go (Prepaid USD Balance)**, tanpa biaya langganan bulanan; berhenti otomatis saat saldo 0. Terpisah dari langganan web. |
| **Kekuatan Aset** | Video sinematik AI (Seedance, Kling, Wan, MiniMax), model gambar native **Soul 2**, Nano Banana 2, karakter konsisten, visual iklan/produk; tersedia juga `@higgsfield/video-editor-mcp` untuk *video editing timeline*. | Sama (akses terprogram ke katalog video/image/audio Higgsfield Cloud). |

- **Cara Koneksi ke Antigravity:**
  - **Jika sudah berlangganan web Higgsfield (Starter USD 19/bln+):** Cukup masukkan `url: "https://mcp.higgsfield.ai/mcp"` di `mcp_config.json` (Antigravity mendukung OAuth 2.0 DCR/PKCE otomatis pada Streamable HTTP) — atau lewat Stdio bridge `npx -y mcp-remote https://mcp.higgsfield.ai/mcp`.
  - **Jika TIDAK ingin langganan bulanan:** Jangan pakai Official MCP; gunakan **Developer API (`cloud.higgsfield.ai`)** atau **`@higgsfield/cli`** (`npm i -g @higgsfield/cli`) yang dijalankan Antigravity lewat terminal saat dibutuhkan (misalnya hanya untuk membuat 1 video teaser pendek Tech League 2026).
- **Verdict untuk UI RForge:** **Overkill & tidak hemat biaya** untuk pembuatan aset UI statis (tidak punya spesialisasi SVG vektor / *iconography* seperti Recraft V3 di `fal.ai`, dan MCP resminya dikunci di balik langganan USD 19/bulan).

---

### 2.3 Disambiguasi "fla AI": Cek Singkat `FLORA AI` & `Flair.ai`

Jika "fla AI" yang dimaksud pengguna bukan `fal.ai`, berikut status resmi dua platform bernama mirip per Desember 2026:

- **`FLORA AI` (`flora.ai` / `florafauna.ai`)** — Kanvas kreatif visual berbasis *node* (multi-model teks, gambar, video, audio):
  - **Punya Official Remote MCP Server (Streamable HTTP):** `https://agents.flora.ai/mcp` — mendukung OAuth 2.1 maupun API Key (`Authorization: Bearer <key>`), plus REST API resmi di `https://app.flora.ai/api/v1` ([developer.flora.ai](https://developer.flora.ai)).
  - Lebih cocok untuk alur kreatif kolaboratif *moodboard/node-graph* dibanding pemanggilan aset tunggal cepat dari IDE.
- **`Flair.ai` (`flair.ai`)** — Platform fotografi produk e-commerce & *brand asset staging* AI:
  - Menyediakan **Enterprise / Developer REST API** (mis. `https://enterprise-api-v1.flair.ai/custom-model`) untuk *on-model photography* dan *product staging* massal ([flair.ai](https://flair.ai)).
  - **Tidak memiliki official dedicated MCP server** (hati-hati tertukar dengan MCP milik *Flare.io* threat intelligence atau *Flare* error tracking). Fokusnya fotografi produk fisik ritel, bukan aset UI aplikasi NetOps.

---

## 3. Rekomendasi Pragmatis untuk RForge (Sisa 20 Hari menuju 6 Jan 2027)

Mengacu pada [05-ui-design-system.md](./05-ui-design-system.md), RForge sudah mengunci desain sistem **3D Tactile Industrial Forge** (Light-First + Dark Toggle), komponen `shadcn/ui` (`--base radix`), ikon `@phosphor-icons/react` (*zero hand-rolled SVG icons*), dan **FigCraft**. Kebutuhan aset visual kustom RForge sebenarnya sangat kecil dan terukur:
- **0 custom SVG untuk ikon UI** (100% `@phosphor-icons/react` `bold` / `duotone`).
- **Hanya 1–3 aset visual kustom** (mis. ilustrasi hero industrial router di halaman Login/Landing dan/atau visual *empty state* ringan).

### 3.1 Perbandingan Strategi Tooling untuk Sprint 20 Hari

| Opsi Strategi | Komponen Stack | Total Biaya | Waktu Setup | Risiko Context / Maintenance | Rekomendasi RForge |
|---|---|---|---|---|---|
| **Tier 1: Lean Core *(Rekomendasi Utama)*** | Antigravity **built-in `image-generator`** + **Official `shadcn/ui` MCP** (`+ @coss/@originui` di `components.json`) + **`@phosphor-icons/react`** + **FigCraft** + *(opsional)* **`DesignTaste` MCP** | **USD 0** | ~5 menit | **Sangat Rendah** — 0 API key baru, 0 kuota harian yang memblokir, nol biaya | **PILIH INI SEKARANG.** Mencukupi 95%+ kebutuhan implementasi RForge hingga 6 Jan 2027. |
| **Tier 2: Lean Core + `fal.ai` MCP *(Opsional Aset Pro)*** | Semua di Tier 1 + **`fal.ai` Official MCP** (`Recraft V3 SVG` + `FLUX` + `BiRefNet v2`) | **USD 5–10** *(sekali top-up, tanpa langganan)* | ~10 menit | **Rendah** — hanya tambah 1 Streamable HTTP server resmi dengan `get_pricing` | Tambahkan **hanya jika** butuh **vektor SVG asli** atau **cutout transparan presisi** untuk hero landing page. |
| **Tier 3: Heavy External Stack *(Tidak Disarankan)*** | Tambah **Higgsfield MCP** (USD 19/bln) + **Refero/Mobbin Pro** (USD 10–20/bln) + **21st.dev Pro** (USD 6/bln) | **USD 35–45+/bulan** | 30–60 menit | **Tinggi** — *tool bloat* di context window, risiko *scope creep* di sisa 20 hari | **SKIP.** Menguras fokus tim dari fitur inti (RouterOS diff, safety lock, SSE streaming, BAST PDF). |

### 3.2 Kenapa Built-in `image-generator` Antigravity Cukup untuk 90% Kasus RForge?
- Antigravity sudah memiliki subagent **`image-generator`** bawaan yang langsung menyimpan file PNG/asset ke disk lokal tanpa setup `mcp_config.json`, tanpa API key tambahan, dan tanpa biaya terpisah.
- Alur kerja paling cepat untuk RForge:
  1. Gunakan **`shadcn` MCP** untuk merakit komponen UI (`Button`, `Dialog`, `AlertDialog`, `Collapsible`, `Sheet`, `Tabs`, `Table`, `Badge`) dan pola form dari `@coss`/`@originui`.
  2. Gunakan **`@phosphor-icons/react`** untuk semua ikon (termasuk status diff `+`, `~`, `⊘`, `HIGH RISK`, tombol 3D, dan sidebar).
  3. Gunakan **Antigravity `image-generator`** untuk menghasilkan 1 ilustrasi hero industrial hardware RForge (dengan prompt latar warna `#F8F9FA` atau `#0D0D0D` agar menyatu dengan kanvas) — lalu sematkan ke **FigCraft** & `public/images/`.
  4. Hanya jika ingin versi **vektor SVG asli** atau **PNG transparan 100%** untuk kedua mode (Light & Dark), baru aktifkan **`fal.ai` MCP** (`Recraft V3 SVG` / `BiRefNet v2`).

---

## 4. Konfigurasi Siap Pakai `mcp_config.json` untuk Antigravity (Windows)

Sumber primer: [Google Antigravity Official MCP Docs](https://antigravity.google/docs/mcp.md) · Antigravity Built-in MCP Guide (`~/.gemini/antigravity/builtin/skills/agy-customizations/docs/mcp_servers.md`)

### Aturan Teknis Penting Antigravity `mcp_config.json`
1. **Lokasi File:**
   - **Global (direkomendasikan untuk server yang menyimpan API key):** `C:\Users\acer\.gemini\config\mcp_config.json`
   - **Workspace (aman di-commit untuk server tanpa rahasia):** `d:\routerosagent\.agents\mcp_config.json`
2. **Transport yang Didukung:**
   - **Stdio (lokal):** `"command"`, `"args"`, `"env"`. **Khusus Windows:** bungkus `npx` dengan `"command": "cmd"` dan `"args": ["/c", "npx", "-y", ...]` agar terhindar dari kegagalan spawn biner Windows.
   - **Streamable HTTP (remote):** `"url"` *(alias resmi `"serverUrl"` juga diterima)* + opsional `"headers"` (untuk API key/Bearer token) atau otomatis **OAuth 2.0 PKCE/DCR** jika tanpa `headers`.
   - **TIDAK didukung:** Legacy HTTP+SSE (`2024-11-05` `/sse`, key `sseUrl` / `httpUrl`). Jika ada server lama berbasis SSE, wajib lewat bridge `npx -y mcp-remote <URL>`.
3. **Jangan Timpa Server yang Sudah Ada:** Gabungkan entri di bawah ini ke dalam blok `"mcpServers": { ... }` milik Anda **tanpa menghapus konfigurasi `figcraft`** yang sudah terpasang.

### 4.1 Snippet A — Rekomendasi Default RForge (USD 0, Zero API Key)

Gabungkan blok `shadcn` (dan opsional `designtaste`) ke dalam `C:\Users\acer\.gemini\config\mcp_config.json` (atau `d:\routerosagent\.agents\mcp_config.json`):

```json
{
  "mcpServers": {
    "shadcn": {
      "command": "cmd",
      "args": [
        "/c",
        "npx",
        "-y",
        "shadcn@latest",
        "mcp",
        "--cwd",
        "d:\\routerosagent"
      ]
    },
    "designtaste": {
      "url": "https://designtaste.wtf/api/mcp/"
    }
  }
}
```

> **Catatan `--cwd`:** Menambahkan `"--cwd", "d:\\routerosagent"` memastikan server `shadcn` MCP di Windows selalu membaca `components.json` proyek RForge (termasuk registry tambahan `@coss` / `@originui` / `@magicui`), bukan direktori home user. Jika proyek Next.js RForge berada di subfolder (mis. `d:\routerosagent\apps\web`), arahkan path `--cwd` ke folder yang berisi `components.json`.

### 4.2 Snippet B — Menambahkan `fal.ai` Official MCP (Opsional untuk Recraft V3 SVG / FLUX / BiRefNet)

Tambahkan ke **`C:\Users\acer\.gemini\config\mcp_config.json`** (simpan di config global agar `FAL_KEY` tidak pernah ikut ter-commit ke Git):

```json
{
  "mcpServers": {
    "fal-ai": {
      "url": "https://mcp.fal.ai/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_FAL_KEY"
      }
    }
  }
}
```

*(Alternatif OAuth Browser tanpa API key manual: ganti `"url"` menjadi `"https://mcp.fal.ai/mcp-relay"` dan hapus blok `"headers"`).*

### 4.3 Snippet C — Referensi Tambahan (Hanya Jika Dibutuhkan di Masa Depan)

Simpan sebagai referensi — **tidak perlu diaktifkan** pada sprint 20 hari RForge kecuali Anda sudah memiliki akun berbayar/kebutuhan khusus:

```json
{
  "mcpServers": {
    "21st-dev": {
      "url": "https://21st.dev/api/mcp",
      "headers": {
        "x-api-key": "YOUR_21ST_API_KEY"
      }
    },
    "a1-gallery": {
      "url": "https://www.a1.gallery/api/mcp"
    },
    "higgsfield": {
      "url": "https://mcp.higgsfield.ai/mcp"
    },
    "flora-ai": {
      "url": "https://agents.flora.ai/mcp"
    }
  }
}
```

> **Catatan OAuth (`higgsfield`, `a1-gallery`, `flora-ai`):** Jika klien memerlukan *fallback* Stdio bridge untuk alur OAuth browser tertentu di Windows, ganti konfigurasi `"url"` menjadi `"command": "cmd"`, `"args": ["/c", "npx", "-y", "mcp-remote", "<ENDPOINT_URL>"]`. Ingat bahwa **`higgsfield` MCP hanya akan berhasil mengonsumsi tool jika akun web `higgsfield.ai` Anda berstatus langganan berbayar (Starter USD 19/bln ke atas)**.

---

## 5. Daftar Sumber Primer yang Diverifikasi

- **Google Antigravity MCP Docs:** [https://antigravity.google/docs/mcp.md](https://antigravity.google/docs/mcp.md)
- **shadcn/ui Official MCP & Registries:** [https://ui.shadcn.com/docs/mcp](https://ui.shadcn.com/docs/mcp) · [https://ui.shadcn.com/docs/registry](https://ui.shadcn.com/docs/registry)
- **21st.dev MCP & Pricing:** [https://21st.dev/mcp](https://21st.dev/mcp) · [https://github.com/21st-dev/magic-mcp](https://github.com/21st-dev/magic-mcp)
- **DesignTaste (Open-Source Zero-Auth MCP):** [https://github.com/ethanplusai/designtaste](https://github.com/ethanplusai/designtaste) · [https://designtaste.wtf](https://designtaste.wtf)
- **A1 Gallery:** [https://www.a1.gallery](https://www.a1.gallery)
- **Refero Design & Pricing:** [https://refero.design](https://refero.design)
- **InspoAI Studio & Monet Registry:** [https://github.com/inspoai-studio/inspoai-studio](https://github.com/inspoai-studio/inspoai-studio) · [https://github.com/monet-design/monet-registry](https://github.com/monet-design/monet-registry)
- **Magic UI / Origin UI (COSS UI) / Aceternity UI / HyperUI / daisyUI / Tailwind Plus:** [https://magicui.design/docs/mcp](https://magicui.design/docs/mcp) · [https://github.com/magicuidesign/mcp](https://github.com/magicuidesign/mcp) · [https://github.com/cosscom/ui](https://github.com/cosscom/ui) · [https://ui.aceternity.com](https://ui.aceternity.com) · [https://github.com/markmead/hyperui](https://github.com/markmead/hyperui) · [https://daisyui.com](https://daisyui.com) · [https://github.com/willis84/tailwindplus-mcp](https://github.com/willis84/tailwindplus-mcp)
- **fal.ai Official MCP & Models:** [https://fal.ai/docs/mcp](https://fal.ai/docs/mcp) · [https://fal.ai/models/fal-ai/recraft/v3/text-to-image](https://fal.ai/models/fal-ai/recraft/v3/text-to-image) · [https://fal.ai/models/fal-ai/birefnet/v2](https://fal.ai/models/fal-ai/birefnet/v2) · [https://fal.ai/pricing](https://fal.ai/pricing)
- **Higgsfield AI (Official MCP, Developer Cloud & CLI):** [https://higgsfield.ai](https://higgsfield.ai) · [https://open.higgsfield.ai](https://open.higgsfield.ai) · [https://cloud.higgsfield.ai/api-keys](https://cloud.higgsfield.ai/api-keys) · [https://www.npmjs.com/package/@higgsfield/cli](https://www.npmjs.com/package/@higgsfield/cli)
- **FLORA AI & Flair.ai:** [https://developer.flora.ai](https://developer.flora.ai) · [https://flora.ai](https://flora.ai) · [https://flair.ai](https://flair.ai)
