# Sistem Administrasi dan Manajemen Dokumen Sekolah

Aplikasi web administrasi sekolah untuk mengelola struktur Folder Sekolah, dokumen terpusat di Google Drive satu akun sekolah, hak akses berbasis role dan permission folder, surat-menyurat Tata Usaha (TU), serta audit log.

Dokumen acuan utama: `PRD_Sistem_Administrasi_Sekolah.md`.

## Prasyarat

- **Node.js:** v20.9+ (teruji pada v26.5.0)
- **Package manager:** npm
- **Akun Supabase:** Project Supabase untuk Auth & PostgreSQL (Fase 1+)

## Setup Lokal

1. Salin file contoh environment:

   ```bash
   cp .env.example .env.local
   ```

   _(Di PowerShell: `Copy-Item .env.example .env.local`)_

2. Instal dependensi:

   ```bash
   npm install
   ```

3. **Konfigurasi Supabase (Fase 1):**
   - Buat project di Supabase Dashboard.
   - Buka **Authentication > Providers > Email**, pastikan aktif, dan matikan pendaftaran publik (_Allow new users to sign up = OFF_).
   - Buka **Project Settings > API**, salin `Project URL`, `anon public key`, dan `service_role key` ke `.env.local`:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY` _(khusus server & script lokal; jangan pernah pakai awalan `NEXT_PUBLIC_`)_
   - Jalankan isi file `supabase/migrations/0001_phase1_profiles_and_roles.sql` melalui **SQL Editor** di Supabase Dashboard (atau `npx supabase db push` jika memakai Supabase CLI).

4. **Buat Admin Pertama (Bootstrap Aman):**

   ```bash
   npm run bootstrap:admin
   ```

   Masukkan nama lengkap, email, dan kata sandi sementara saat diminta di terminal.

5. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000/login` di browser.

## Perintah Penting

- `npm run dev` — Menjalankan server pengembangan lokal
- `npm run build` — Memverifikasi build produksi
- `npm run start` — Menjalankan hasil build produksi
- `npm run lint` — Memeriksa aturan ESLint
- `npm run typecheck` — Memeriksa tipe TypeScript (`tsc --noEmit`)
- `npm test` — Menjalankan test unit & authorization (`vitest run`)
- `npm run format:check` — Memeriksa format kode Prettier
- `npm run bootstrap:admin` — Membuat akun Admin pertama secara lokal

## Status Pengembangan Bertahap

- **Fase 0 (Selesai):** Fondasi Next.js App Router, TypeScript strict, Tailwind CSS, layout responsif, komponen dasar, `.env.example`, dan dokumentasi setup.
- **Fase 1 (Selesai):** Supabase Auth, pemisahan client browser/server/admin, migrasi `profiles` + `app_role`, RLS + trigger proteksi, `proxy.ts`, navigasi & proteksi route per 4 role, halaman Manajemen Pengguna Admin (`/admin/users`), script bootstrap Admin, dan test Vitest.
- **Fase 2–6:** Folder Sekolah & permission, Google Drive OAuth, Manajemen Dokumen, Surat-Menyurat TU, serta Hardening & Deployment.
