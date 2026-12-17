# Fase 2 (Dokumen 2/4): Kontrak Data, Skema Database, API & Compiler — RForge (Router Forge)

> **Status:** 🟡 Draf untuk Review (16 Desember 2026)
> **Produk:** **RForge** (*Router Forge*)
> **Dasar:** [01-spec.md](./01-spec.md) · [02-system-architecture.md](./02-system-architecture.md) · [02-research-agentic-design.md](./02-research-agentic-design.md)
> **Fungsi Dokumen:** Kontrak kerja paralel bagi **P1 (UI + Agent)**, **P2 (API + Neon + Executor)**, dan **P3 (Verifikasi RouterOS v7)** agar dapat ngoding serentak tanpa saling tunggu.

---

## 1. Skema Database Neon (Drizzle ORM `drizzle-orm/neon-http` + Better Auth)

Seluruh state hidup di PostgreSQL Neon (nol state di RAM Vercel Fluid Compute). Agar tidak bentrok dengan tabel `session` milik Better Auth, tabel sesi agen MikroTik diberi nama **`agent_sessions`**.

### 1.1 Autentikasi: Better Auth (`better-auth` + Drizzle Adapter)

Menjamin **RForge** adalah aplikasi web utuh (Register, Login, Logout, manajemen sesi aman, riwayat terisolasi per teknisi), sekaligus mendukung **tombol 1-klik Akun Demo** bagi juri.

- **Tabel Bawaan Better Auth (digenerate via CLI `@better-auth/cli` + Drizzle):** `user`, `session`, `account`, `verification`.
- **Mode Aktif:** `emailAndPassword: { enabled: true }` dengan cookie `HttpOnly` bertanda tangan (`BETTER_AUTH_SECRET`).
- **Pre-seeded Demo Accounts (di-seed lewat `auth.api.signUpEmail`, tercantum di README bagian *Demo Credentials*):**
  - `demo@rforge.dev` / `rforge2026` (tombol 1-klik *"Masuk sebagai Teknisi Demo"* di halaman Login)
  - `juri2@rforge.dev` / `rforge2026` (akun cadangan agar 2 juri dapat menguji dengan riwayat terpisah)
- **Endpoint Auth Tunggal:** `/api/auth/[...all]` (catch-all handler resmi Better Auth untuk sign-up, sign-in, sign-out, dan get-session).

### 1.2 Tabel `agent_sessions` (State Machine & Canonical State)

| Kolom                 | Tipe PostgreSQL                                           | Keterangan                                                                                                                                                                                                                            |
| --------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `UUID PRIMARY KEY DEFAULT gen_random_uuid()`            | ID sesi (dipakai pada tag `comment="agent:<id>"`)                                                                                                                                                                                   |
| `user_id`           | `TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE` | Pemilik sesi (merujuk ID string tabel `user` Better Auth)                                                                                                                                                                           |
| `title`             | `TEXT NOT NULL DEFAULT 'Sesi Baru'`                     | Judul ringkas 1 baris untuk sidebar & fitur `Ubah nama` (`PATCH /api/sessions/[id]`)                                                                                                                                                |
| `router_target`     | `TEXT NOT NULL`                                         | ID profil router (`'chr-vps' \| 'chr-local' \| 'hap-fisik' \| 'mock'`)                                                                                                                                                                 |
| `status`            | `TEXT NOT NULL`                                         | 11 state: `CREATED`, `INSPECTING`, `AWAIT_CLARIFY`, `PLANNING`, `VALIDATING`, `AWAIT_APPROVAL`, `APPLYING`, `VERIFYING`, `ROLLING_BACK`, `DONE`, `DONE_WITH_WARNING`, `ROLLED_BACK`, `REJECTED`, `FAILED` |
| `brief`             | `TEXT NOT NULL`                                         | Instruksi awal teknisi                                                                                                                                                                                                                |
| `clarify_qa`        | `JSONB`                                                 | Objek `{ pending?: ClarifyOutput, history: { question, answer }[] }` bila melewati `AWAIT_CLARIFY`                                                                                                                                                                 |
| `router_facts`      | `JSONB`                                                 | Hasil `INSPECT` yang sudah ter-sanitasi & IP WAN ter-masking                                                                                                                                                                        |
| `agent_answer`      | `TEXT`                                                  | Diisi jika tipe output adalah `answer` (read-only)                                                                                                                                                                                  |
| `plan`              | `JSONB`                                                 | **Canonical State** `Plan` versi terbaru (termasuk `assumptions[]` & `unsupportedNotes[]`)                                                                                                                                |
| `validation`        | `JSONB`                                                 | Hasil `Validator` (`valid`, `errors[]`, `highestRisk`, `requiresSecondConfirm`)                                                                                                                                             |
| `applied_resources` | `JSONB NOT NULL DEFAULT '[]'`                           | Daftar berurutan `AppliedResourceRecord[]` (`created` \| `modified`) untuk *Ordered Rollback*                                                                                                                                 |
| `verification`      | `JSONB`                                                 | `VerificationReport` terakhir (hasil `VERIFY` / `Re-Test`)                                                                                                                                                                      |
| `revision_count`    | `INTEGER NOT NULL DEFAULT 0`                            | Counter revisi *Canonical State* (batas anti-spam maks 10 di demo publik)                                                                                                                                                           |
| `created_at`        | `TIMESTAMPTZ NOT NULL DEFAULT NOW()`                    | Waktu dibuat                                                                                                                                                                                                                          |
| `updated_at`        | `TIMESTAMPTZ NOT NULL DEFAULT NOW()`                    | Waktu diperbarui                                                                                                                                                                                                                      |

### 1.3 Tabel `audit_logs` (Audit Trail Transparan)

| Kolom                  | Tipe PostgreSQL                                                   | Keterangan                                                                               |
| ---------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `id`                 | `UUID PRIMARY KEY DEFAULT gen_random_uuid()`                    | ID log                                                                                   |
| `session_id`         | `UUID NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE` | Sesi terkait                                                                             |
| `phase`              | `TEXT NOT NULL`                                                 | `INSPECT \| PLAN \| VALIDATE \| REVISE \| APPROVE \| APPLY \| VERIFY \| ROLLBACK`             |
| `tool_name`          | `TEXT NOT NULL`                                                 | Nama tool/aksi (mis. `get_topology`, `llm_plan`, `apply_step`, `second_confirm`) |
| `model_used`         | `TEXT`                                                          | Nama model Gemini yang melayani call (jika fase LLM)                                     |
| `fallback_triggered` | `BOOLEAN NOT NULL DEFAULT FALSE`                                | Menandai apakah *Model Fallback Chain* aktif                                           |
| `summary`            | `TEXT NOT NULL`                                                 | Ringkasan Bahasa Indonesia untuk ditampilkan di panel kiri                               |
| `payload`            | `JSONB`                                                         | Detail teknis (ter-sanitasi, tanpa password/rahasia)                                     |
| `status`             | `TEXT NOT NULL`                                                 | `'ok' \| 'warning' \| 'error'`                                                           |
| `created_at`         | `TIMESTAMPTZ NOT NULL DEFAULT NOW()`                            | Timestamp                                                                                |

### 1.4 Tabel `router_locks` (Atomic Concurrency Lock)

| Kolom                 | Tipe PostgreSQL                        | Keterangan                                              |
| --------------------- | -------------------------------------- | ------------------------------------------------------- |
| `router_target`     | `TEXT PRIMARY KEY`                   | 1 kunci aktif per target router                         |
| `session_id`        | `UUID NOT NULL`                      | Sesi yang memegang kunci                                |
| `locked_by_user_id` | `TEXT NOT NULL`                      | Teknisi/juri yang sedang eksekusi (ID user Better Auth) |
| `locked_at`         | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Waktu mulai kunci                                       |
| `expires_at`        | `TIMESTAMPTZ NOT NULL`               | TTL otomatis `NOW() + INTERVAL '3 minutes'`           |

**Pola SQL Atomik (1 Query di `drizzle-orm/neon-http`, anti *race condition* & anti *clock skew*):**

```sql
-- Acquire Lock: sukses jika belum ada baris ATAU kunci lama sudah kedaluwarsa (expires_at < NOW())
INSERT INTO router_locks (router_target, session_id, locked_by_user_id, locked_at, expires_at)
VALUES ($1, $2, $3, NOW(), NOW() + INTERVAL '3 minutes')
ON CONFLICT (router_target) DO UPDATE
  SET session_id = EXCLUDED.session_id,
      locked_by_user_id = EXCLUDED.locked_by_user_id,
      locked_at = NOW(),
      expires_at = NOW() + INTERVAL '3 minutes'
  WHERE router_locks.expires_at < NOW()
RETURNING *;
-- Jika mengembalikan 0 baris -> router sedang dipakai sesi lain -> HTTP 409 Conflict!

-- Safe Release Lock: hanya boleh melepas milik session_id sendiri
DELETE FROM router_locks
WHERE router_target = $1 AND session_id = $2;
```

---

## 2. Kontrak Zod v4 (Shared Frontend ↔ Backend ↔ LLM)

Seluruh skema menggunakan **Zod v4** (`z.toJSONSchema(schema)`) untuk *Structured Output* Call 2 Gemini serta divalidasi ulang via `.safeParse()`.

### 2.1 Router Profile & 4 Grouped Read Tools (`INSPECT`)

```TypeScript
// Profil router dari konfigurasi server (.env / registry, anti-SSRF)
type RouterProfile = {
  id: "chr-vps" | "chr-local" | "hap-fisik" | "mock";
  label: string;
  host: string;                   // Hanya di server, tidak dikirim ke browser
  wanInterface: string;           // Mis. "ether1"
  protectedInterfaces: string[];  // Mis. ["ether1", "ether2", "lo"] (dilarang dimodifikasi/masuk bridge)
  hasWifi: boolean;               // false di CHR, true di hAP
  wifiDriver?: "wifi" | "wireless"; // Diisi setelah P3 cek hAP
};

// 4 Grouped Read Tools yang diekspos ke Gemini (Call 1, Turn 1 mode: "ANY")
// 1. get_topology()         -> system resource + interfaces (exclude secret) + bridges + bridge ports
// 2. get_ip_and_dhcp()      -> ip/address (WAN masked + NAT/CGNAT tag) + pools + dhcp networks/servers + dns
// 3. get_security_and_qos() -> firewall filter + nat + simple queues + audit read-only ip/service (telnet/ftp)
// 4. run_ping_check({ target: "8.8.8.8" | "1.1.1.1", count: 1..4 }) -> hasil ping terbatas
```

### 2.2 Output Diskriminasi Agen (`AgentOutput` — Call 2)

```ts
type AgentOutput =
  | {
      type: "answer";
      summary: string;            // Jawaban ringkas Bahasa Indonesia (tanpa Approval Gate)
      findings: Array<{ severity: "info" | "warning" | "critical"; title: string; detail: string }>;
      recommendations: string[];
    }
  | {
      type: "clarify";
      contextSummary: string;     // Fakta router yang baru dibaca (buktikan Read Before Ask)
      questions: Array<{
        id: string;
        question: string;
        recommendedDefault: string;
      }>; // 1..3 pertanyaan bisnis singkat
    }
  | {
      type: "plan";
      summary: string;
      assumptions: string[];       // Wajib tampil di kotak "Asumsi yang Dipakai"
      unsupportedNotes: string[];  // Transparan bila sebagian brief di luar 8 intent v1
      steps: IntentStep[];         // Minimal 1 intent baku
    };
```

### 2.3 Daftar 8 Intent Baku v1 (`IntentStep`)

Setiap langkah punya `stepId: string` dan `humanSummary: string` (penjelasan Bahasa Indonesia ramah non-jaringan). **Tier risiko TIDAK ditentukan oleh LLM — selalu dihitung ulang oleh `Validator`!**

| # | `intent`                                                                   | Parameter Utama (Zod)                                                                                                                                                                                                            | Tier Risiko (Ditentukan Validator)                                                              |
| - | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1 | `create_bridge`                                                            | `{ name: string, ports: string[] }`                                                                                                                                                                                            | `normal` *(ditolak jika memuat `protectedInterfaces` / `lo`)*                           |
| 2 | `add_ip_address`                                                           | `{ interface: string, addressCidr: string }` *(mis. `"192.168.10.1/24"`)*                                                                                                                                                  | `normal` *(`high` jika interface sudah aktif memiliki IP)*                                |
| 3 | `setup_dhcp_server`                                                        | `{ interface: string, networkCidr: string, gatewayIp: string, poolRange: string, dnsServers?: string[] }`                                                                                                                      | `normal`                                                                                      |
| 4 | `add_nat_masquerade`                                                       | `{ outInterface: string }` *(harus cocok dengan `profile.wanInterface`)*                                                                                                                                                   | **`high`** *(konfirmasi kedua wajib)*                                                 |
| 5 | `set_dns_servers`                                                          | `{ servers: string[], allowRemoteRequests: boolean }`                                                                                                                                                                          | `normal`                                                                                      |
| 6 | `add_simple_queue`                                                         | `{ name: string, targetCidr: string, maxLimitUpload: string, maxLimitDownload: string }` *(mis. `"10M"`)*                                                                                                                  | `normal`                                                                                      |
| 7 | **Policy Firewall** (`isolate_subnet` \| `block_mgmt_from_subnet`) | • `isolate_subnet`: `{ sourceSubnet: string, blockedTargetSubnets: string[] }`• `block_mgmt_from_subnet`: `{ sourceSubnet: string, ports?: number[] }` *(default WinBox 8291, WebFig 80/443, SSH 22, API 8728/8729)* | **`high`** *(konfirmasi kedua wajib)*                                                 |
| 8 | `configure_wifi`                                                           | `{ masterSsid: string, passphrase: string, bridge: string, guestSsid?: string, guestPassphrase?: string, guestBridge?: string }`                                                                                               | `normal` *(auto-skip dengan status `skipped_no_wifi` jika `profile.hasWifi === false`)* |

### 2.4 Bentuk `AppliedResourceRecord` (Union untuk Rollback & Singleton Snapshot)

```ts
type AppliedResourceRecord =
  | {
      kind: "created";
      stepId: string;
      menu: string;        // Mis. "/interface/bridge", "/ip/pool", "/ip/firewall/filter"
      routerId: string;    // ".id" dari RouterOS, mis. "*5"
      rollbackRank: number; // Urutan prioritas Reverse Dependency (semakin besar dihapus lebih dulu)
      label: string;
    }
  | {
      kind: "modified";    // Khusus singleton /ip/dns atau WiFi master yang tidak bisa di-DELETE
      stepId: string;
      menu: string;        // Mis. "/ip/dns" atau "/interface/wifi"
      routerId?: string;   // Opsional (kosong untuk singleton /ip/dns)
      previousState: Record<string, string>; // Snapshot sebelum diubah
      rollbackRank: number;
      label: string;
    };
```

---

## 3. Kontrak API Routes Next.js + Typed SSE Protocol

Semua endpoint non-auth memverifikasi sesi via `auth.api.getSession({ headers })` Better Auth (`401 Unauthorized` bila belum login).

| Endpoint                          | Metode         | `maxDuration` | Fungsi & Status Error Penting                                                                                                                                                                                                                                          |
| --------------------------------- | -------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/auth/[...all]`            | `GET \| POST` | 15s             | Catch-all handler resmi **Better Auth** (sign-up, sign-in email/password & 1-klik demo, sign-out, get-session)                                                                                                                                                   |
| `/api/routers`                  | `GET`        | 15s             | Kembalikan daftar profil router (tanpa kredensial/IP sensitif) + status *online/offline* paralel (`GET /system/resource` timeout 2 dtk)                                                                                                                            |
| `/api/routers/bootstrap-script` | `GET`        | 15s             | Kembalikan template 1-klik skrip RouterOS v7 (`.rsc`) untuk setup SSL, `www-ssl`, dan `agent-svc`                                                                                                                                                                |
| `/api/sessions`                 | `GET`        | 15s             | Daftar riwayat sesi milik user login (untuk sidebar)                                                                                                                                                                                                                   |
| `/api/sessions`                 | `POST`       | **60s**   | Buat sesi → **SSE Stream**: `INSPECT` (Call 1) → `DECIDE/PLAN` (Call 2) → `VALIDATE` (self-correct ≤2x). Cek rate limit (`429`).                                                                                                                     |
| `/api/sessions/[id]`            | `GET`        | 15s             | Muat state penuh sesi dari Neon (juga dipakai pemulihan otomatis saat browser refresh di tengah `APPLYING`)                                                                                                                                                          |
| `/api/sessions/[id]/reply`      | `POST`       | **60s**   | Kirim jawaban `AWAIT_CLARIFY` **atau** instruksi revisi *Canonical State* (`AWAIT_APPROVAL`, maks `revision_count < 10`) → **SSE Stream**                                                                                                         |
| `/api/sessions/[id]/approve`    | `POST`       | **120s**  | Validasi ulang `secondConfirm === true` bila `requiresSecondConfirm`, ambil `router_locks` (`409 Conflict` bila sibuk), jalankan `APPLY` (+ opsional `simulateFailureLastStep: boolean`) → `VERIFY` (atau `ORDERED ROLLBACK`) → **SSE Stream** |
| `/api/sessions/[id]/reject`     | `POST`       | 15s             | Ubah status sesi `AWAIT_APPROVAL` → `REJECTED`                                                                                                                                                                                                                    |
| `/api/sessions/[id]/retest`     | `POST`       | 30s             | Jalankan ulang `VERIFY` (`Configuration Test`) kapan saja                                                                                                                                                                                                          |
| `/api/sessions/[id]/rollback`   | `POST`       | **60s**   | **Manual Rollback** (khusus dari `DONE_WITH_WARNING` atau `DONE`), memakai `applied_resources` sesi tersebut                                                                                                                                               |
| `/api/sandbox/reset`            | `POST`       | **60s**   | Hapus semua objek ber-`comment` awalan `agent:` pada target sandbox (`chr-vps` / `chr-local`) dalam *Reverse Dependency Order* (mengambil `router_locks` dulu)                                                                                             |

### Typed SSE Event Protocol (Header: `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`)

Setiap event dikirim dalam format `event: <type>\ndata: <JSON>\n\n` dan dibaca di frontend memakai `fetch().body.getReader()`:

- `session_created`: `{ sessionId, status }`
- `phase_changed`: `{ phase, message }`
- `tool_call_started` / `tool_call_done`: `{ toolName, summary, warnings? }`
- `self_correction`: `{ attempt, errors }`
- `answer_ready` / `clarify_needed` / `plan_ready`: `{ session }`
- `step_applied`: `{ stepId, index, total, status: "applied" | "skipped" | "failed", detail }`
- `rollback_started` / `rollback_step`: `{ label, status }`
- `session_finished`: `{ status, session }`
- `error`: `{ code, message }`

---

## 4. Tabel Pemetaan Compiler: 8 Intent → REST RouterOS v7 & Reverse Rollback Order

Setiap panggilan `PUT` wajib menyertakan `comment: "agent:<session_id>"`.

| Urutan Apply | Intent                                              | Panggilan REST RouterOS v7                                                                                                                                                                                                                         | Tipe Rollback & Rank (Hapus Terbesar Dulu)                                                          | Verifikasi (`VERIFY`)                                                                     |
| ------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1            | `create_bridge`                                   | 1. `PUT /rest/interface/bridge` (`{ name, comment }`)2. Per port: `PUT /rest/interface/bridge/port` (`{ bridge, interface, comment }`)                                                                                                     | `created` — Bridge: **Rank 10**, Bridge Port: **Rank 20**                            | `GET /rest/interface/bridge?name=...` (`running === "true"`)                            |
| 2            | `add_ip_address`                                  | `PUT /rest/ip/address` (`{ address, interface, comment }`)                                                                                                                                                                                     | `created` — **Rank 30**                                                                    | `GET /rest/ip/address?comment=...`                                                        |
| 3            | `setup_dhcp_server`                               | 1. `PUT /rest/ip/pool` (`{ name, ranges, comment }`)2. `PUT /rest/ip/dhcp-server/network` (`{ address, gateway, dns-server, comment }`)3. `PUT /rest/ip/dhcp-server` (`{ name, interface, address-pool, disabled: "false", comment }`) | `created` — Pool: **Rank 40**, Network: **Rank 50**, DHCP Server: **Rank 60**  | `GET /rest/ip/dhcp-server?comment=...` (`invalid !== "true"` & `disabled !== "true"`) |
| 4            | `set_dns_servers`                                 | 1. `GET /rest/ip/dns` (simpan `previousState`!)2. `POST /rest/ip/dns/set` (`{ servers, "allow-remote-requests": "true" \| "false" }`; **jangan** `PATCH /rest/ip/dns` — HTTP 400 di v7.25.3)                                                               | **`modified` (Snapshot)** — **Rank 70** *(restore via `POST /rest/ip/dns/set`)*              | `GET /rest/ip/dns` (cek `servers` memuat target DNS)                                    |
| 5            | `add_nat_masquerade`                              | `PUT /rest/ip/firewall/nat` (`{ chain: "srcnat", "out-interface": wanInterface, action: "masquerade", comment }`)                                                                                                                              | `created` — **Rank 80**                                                                    | `GET /rest/ip/firewall/nat?comment=...`                                                   |
| 6            | `configure_wifi` *(hAP only; auto-skip di CHR)* | Driver `/interface/wifi` *(atau `/interface/wireless` — cek P3)*: snapshot radio master + `PATCH` SSID/passphrase + `PUT` Virtual AP tamu + `PUT /rest/interface/bridge/port`                                                         | Master: **`modified` (Snapshot) Rank 85**; Virtual AP & port: `created` **Rank 88** | `GET /rest/interface/wifi` (atau `/wireless`) read-back SSID                            |
| 7            | `add_simple_queue`                                | `PUT /rest/queue/simple` (`{ name, target, "max-limit": "<up>/<down>", comment }`)                                                                                                                                                             | `created` — **Rank 90**                                                                    | `GET /rest/queue/simple?comment=...`                                                      |
| 8            | `isolate_subnet` & `block_mgmt_from_subnet`     | `PUT /rest/ip/firewall/filter` (1–2 rule deterministik: `chain: "forward"` drop antar-subnet + `chain: "input"` drop port manajemen dari `sourceSubnet`; mendukung `"place-before": "*<id>"` langsung pada `PUT`)                          | `created` — **Rank 100** *(dihapus paling pertama!)*                                     | `GET /rest/ip/firewall/filter?comment=...`                                                |

> **Ringkasan Urutan Reverse Dependency Rollback (Rank 100 → 10):**
> `100 Firewall` → `90 Queue` → `88/85 WiFi` → `80 NAT` → `70 DNS (restore snapshot)` → `60 DHCP Server` → `50 DHCP Network` → `40 IP Pool` → `30 IP Address` → `20 Bridge Port` → `10 Bridge`.

### ✅ Hasil Verifikasi 3 Quirk RouterOS v7.25.3 (Lulus di CHR `192.168.56.101`, 16 Des 2026)

1. **DNS Singleton (`/ip/dns`):**
   - `PATCH /rest/ip/dns` **ditolak** (`HTTP 400: missing or invalid resource identifier`).
   - Wajib gunakan **`POST /rest/ip/dns/set`** (`HTTP 200 []`) baik saat apply maupun saat restore `previousState`.
   - Input `"true"` / `"false"` (maupun `"yes"`) diterima, dan read-back selalu `"true"` / `"false"` — standarisasi di `"true"` / `"false"`.
2. **Firewall Ordering (`/ip/firewall/filter`):**
   - **`PUT /rest/ip/firewall/filter` mendukung `"place-before": "*<id>"` secara langsung** (`HTTP 201`, rule baru langsung terpasang sebelum target ID dan mengembalikan `.id`).
   - `POST /rest/ip/firewall/filter/move` (`{ numbers, destination }`) juga berhasil (`HTTP 200 []`) bila sewaktu-waktu perlu reorder.
3. **Ping dengan `agent-svc` (`POST /rest/ping`):**
   - **Berhasil (`HTTP 200`)** dengan kredensial `agent-svc` (`{ address: "8.8.8.8", count: "2" }`).
   - **Catatan Parser:** Response berupa array objek kumulatif per paket (`seq: "0"`, `seq: "1"`, dst.). Ambil elemen **terakhir** untuk ringkasan kumulatif (`sent`, `received`, `packet-loss`, `avg-rtt`); nilai RTT berformat durasi RouterOS (mis. `"157ms220us"`), dan `Number(received) > 0` menandakan koneksi aktif meski paket pertama sempat `timeout`.
4. **Bonus Verified:** `?.proplist=...` bekerja penuh (`HTTP 200`) pada `/interface` dan `/ip/service` (field kosong seperti `comment` otomatis tidak dikirim).

---

## 5. Kontrak 2 Testing Seams (Interface Vendor-Agnostic)

```ts
// Seam 1: RouterClient (RealRouterClient ↔ InMemoryRouterClient)
interface RouterClient {
  pingStatus(): Promise<{ online: boolean; version?: string; boardName?: string }>;
  getTopology(): Promise<SanitizedTopology>;
  getIpAndDhcp(): Promise<SanitizedIpDhcp>;
  getSecurityAndQos(): Promise<SanitizedSecurityQos>;
  runPingCheck(target: string, count: number): Promise<PingCheckResult>;
  // Write methods (HANYA dipanggil oleh Executor & Rollback, dilengkapi Allowlist keras)
  add(menu: AllowedWriteMenu, body: Record<string, unknown>): Promise<{ ".id": string }>;
  set(menu: AllowedWriteMenu, body: Record<string, unknown>, id?: string): Promise<void>;
  remove(menu: AllowedWriteMenu, id: string): Promise<void>;
  getRaw(menu: AllowedReadMenu, query?: Record<string, string>): Promise<Record<string, string>[]>;
}

// Seam 2: LlmGateway (GeminiLlmGateway ↔ ScriptedLlmGateway)
// 100% vendor-agnostic: tidak ada tipe @google/genai yang bocor keluar
interface LlmGateway {
  inspectWithTools(input: InspectInput, toolRunner: ReadToolRunner): Promise<InspectResult>;
  decideOrPlan(input: PlanInput): Promise<{ output: AgentOutput; modelUsed: string; fallbackTriggered: boolean }>;
  revisePlanCanonical(input: CanonicalRevisionInput): Promise<{ output: PlanOutput; modelUsed: string; fallbackTriggered: boolean }>;
}
```
