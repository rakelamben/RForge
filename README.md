# RForge (Router Forge)

**AI Agen untuk Konfigurasi MikroTik RouterOS v7** — ubah brief kebutuhan jaringan dalam bahasa alami menjadi rencana konfigurasi tervalidasi deterministik, tinjau *diff* sebelum diterapkan (*Human-in-the-Loop*), eksekusi aman dengan *ordered auto-rollback*, dan cetak laporan serah terima (**BAST A4**).

> **Status:** Fase 3 (Implementasi) — Tiket 01 selesai (Fondasi Next.js 16, Drizzle Neon, Better Auth + 1-Klik Demo, Landing Page Frame 1).

## Tech Stack
- **Core:** Next.js 16 (App Router, Turbopack, `proxy.ts`), React 19, TypeScript
- **UI & Styling:** Tailwind CSS v4 (`@theme inline`), `shadcn/ui` (`radix-ui`), `@phosphor-icons/react`, `IBM Plex Sans` + `JetBrains Mono`, `next-themes`, `sonner`
- **Database & Auth:** Neon PostgreSQL (`drizzle-orm/neon-http`) + Better Auth (`emailAndPassword` + 2 akun demo pre-seeded)
- **Testing:** Vitest + Testing Library

## Menjalankan Lokal
1. Salin `.env.example` menjadi `.env.local` lalu isi `DATABASE_URL` (Neon PostgreSQL) dan `BETTER_AUTH_SECRET`.
2. Install dependensi dan dorong skema + seed akun demo:
   ```bash
   npm install
   npm run db:push
   npm run db:seed
   ```
3. Jalankan server dev:
   ```bash
   npm run dev
   ```
4. Buka `http://localhost:3000` dan gunakan tombol **Masuk sebagai Teknisi Demo** (`demo@rforge.dev` / `rforge2026`).

## Dokumentasi Desain & Arsitektur
- [Spec Fase 1](docs/01-spec.md)
- [Arsitektur Sistem](docs/02-system-architecture.md)
- [Kontrak Data, Skema & API](docs/03-contracts-and-schemas.md)
- [Keamanan Agen & Rencana Evaluasi](docs/04-agent-safety-and-eval.md)
- [UI Design System](docs/05-ui-design-system.md)

## Lisensi
MIT
