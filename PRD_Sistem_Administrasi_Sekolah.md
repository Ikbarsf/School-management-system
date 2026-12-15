# PRD — Sistem Administrasi dan Manajemen Dokumen Sekolah

**Status:** Draft awal untuk MVP  
**Bahasa aplikasi:** Indonesia  
**Target platform:** Web responsif (desktop-first, tetap nyaman di tablet/ponsel)  
**Mode penyimpanan dokumen:** Google Drive milik satu akun pusat  
**Database dan autentikasi aplikasi:** Supabase  
**Dokumen ini ditujukan untuk:** OpenCode sebagai konteks produk dan panduan implementasi

---

## 0. Instruksi utama untuk OpenCode

Baca seluruh dokumen ini sebelum mengubah atau membuat kode.

1. **Jangan langsung membangun seluruh aplikasi sekaligus.** Kerjakan bertahap sesuai urutan pada bagian 13.
2. Jika repository sudah berisi kode, periksa dan pahami struktur, dependensi, serta konvensi yang sudah ada sebelum mengubah apa pun. Jangan menimpa konfigurasi yang masih berguna.
3. Sebelum setiap fase, tulis ringkasan rencana, file yang akan dibuat/diubah, migration yang diperlukan, dan cara mengujinya. Setelah itu implementasikan fase tersebut.
4. Jangan mengarang kredensial. Buat `.env.example` berisi nama variabel dan placeholder kosong. Jangan pernah meminta pengguna menempelkan secret ke chat atau menaruh secret di source code.
5. Jangan pernah mengekspos `SUPABASE_SERVICE_ROLE_KEY`, Google Client Secret, Google Refresh Token, atau encryption key ke browser, repository, log, atau variabel `NEXT_PUBLIC_*`.
6. Jangan gunakan link Google Drive publik untuk melewati kontrol akses. Seluruh akses file harus melalui backend setelah permission Supabase diperiksa.
7. Terapkan validasi server-side, RLS Supabase, penanganan error, loading state, empty state, dan feedback yang jelas.
8. Buat migration SQL yang dapat diulang/diterapkan dengan jelas. Jangan hanya membuat tabel manual tanpa migration.
9. Tambahkan test untuk aturan akses dan operasi penting. Jangan menyatakan test berhasil jika belum dijalankan.
10. Jika ada keputusan yang belum ditentukan, gunakan asumsi yang paling aman, dokumentasikan, dan jangan memperluas scope tanpa alasan.

### Prompt awal yang dapat diberikan kepada OpenCode

> Baca `PRD_Sistem_Administrasi_Sekolah.md` sampai selesai dan jadikan sebagai sumber kebutuhan utama proyek. Untuk tahap pertama, jangan implementasikan seluruh aplikasi. Periksa repository dan lingkungan yang tersedia, lalu buat rencana implementasi Fase 0 dan Fase 1 saja. Laporkan struktur proyek yang disarankan, dependensi yang diperlukan, desain database awal, risiko keamanan, serta langkah konfigurasi Supabase. Tunggu persetujuanku sebelum membuat perubahan besar. Jangan mengarang credential atau menaruh secret di frontend.

---

## 1. Ringkasan produk

Bangun aplikasi web administrasi sekolah yang memusatkan pengelolaan dokumen sekolah dan membantu staf Tata Usaha (TU) membuat serta mengarsipkan surat resmi.

Aplikasi memiliki empat role:

- **Admin** — mengelola akun, pengaturan, struktur Folder Sekolah, permission, kategori, template, dan audit.
- **Guru** — melihat dan mengelola dokumen pada folder yang diberikan akses kepadanya.
- **Staff TU** — mengelola dokumen administrasi TU dan membuat surat dari template.
- **Kepala Sekolah** — memantau dokumen dan laporan yang diizinkan, umumnya read-only.

### Tujuan utama

1. Mengorganisasi dokumen sekolah melalui struktur folder yang dikelola dari website.
2. Memberi akses dokumen berdasarkan role dan permission folder, bukan berdasarkan role saja.
3. Menyimpan file fisik di Google Drive satu akun pusat, sementara metadata disimpan di Supabase.
4. Membantu Staff TU menghasilkan surat berdasarkan template, mengurangi pekerjaan mengetik ulang.
5. Menyediakan arsip dan pencarian dokumen/surat yang aman.
6. Memulai dengan biaya serendah mungkin, mengutamakan tier gratis selama masih sesuai batas dan ketentuan penyedia layanan.

### Bukan tujuan MVP

- Sistem akademik lengkap (nilai, rapor, jadwal, presensi, pembayaran).
- LMS atau pembelajaran daring.
- Aplikasi mobile native.
- Multi-sekolah / multi-tenant.
- Tanda tangan elektronik tersertifikasi.
- Sinkronisasi dua arah bebas antara semua isi Google Drive dan website.
- Semua pengguna menghubungkan Google Drive pribadi masing-masing.

---

## 2. Prinsip produk dan keputusan desain

### 2.1 Folder Sekolah sebagai konsep utama

Untuk versi awal hanya gunakan **Folder Sekolah**. Folder dibuat dan dikelola oleh Admin atau pengguna yang secara eksplisit diberi kewenangan mengelola folder.

- Guru dan Staff TU tidak dapat membuat folder root atau mengubah struktur utama secara bebas.
- Pengguna hanya melihat folder dan dokumen yang boleh diaksesnya.
- Admin dapat mendelegasikan kemampuan pengelolaan folder kepada pengguna tertentu tanpa menambah role baru.
- Folder dapat memiliki subfolder.
- Izin pada folder induk diwariskan ke subfolder secara default, kecuali Admin mengatur pengecualian pada tahap lanjutan.
- Folder dan file dikelola melalui website. Google Drive menjadi storage backend, bukan UI utama bagi guru/TU.

**Tidak termasuk MVP:** folder pribadi, undangan folder antar-guru secara bebas, dan public sharing.

### 2.2 Role bukan satu-satunya kontrol akses

Gunakan kombinasi:

- Role untuk kemampuan umum pengguna di aplikasi.
- Permission folder untuk menentukan akses terhadap konten tertentu.

Permission minimum:

| Permission | Arti                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| `view`     | Melihat folder dan metadata dokumen di dalamnya                                                              |
| `download` | Mengunduh atau membuka isi file                                                                              |
| `upload`   | Mengunggah file ke folder                                                                                    |
| `manage`   | Mengelola file/folder pada ruang lingkup yang diberikan, termasuk rename, pindah, dan hapus sesuai kebijakan |

`manage` harus mencakup `view`, `download`, dan `upload`. `upload` tidak otomatis berarti pengguna boleh melihat seluruh dokumen lama kecuali permission `view` juga diberikan.

### 2.3 Asumsi permission awal

- Admin mengelola struktur folder dan penugasan permission. Pada instalasi awal, Admin diberi akses pengelolaan untuk folder utama agar dapat menyiapkan sistem. Sekolah dapat mengurangi akses konten pada folder sensitif kemudian.
- Guru hanya melihat folder yang diberi akses melalui role `guru` atau akun tertentu.
- Staff TU mendapatkan akses ke folder administrasi/TU yang ditugaskan; akses dokumen kesiswaan atau data sensitif tidak otomatis diberikan.
- Kepala Sekolah mendapat akses `view` (dan `download` bila kebijakan sekolah mengizinkan) untuk folder pengawasan umum. Folder yang sangat sensitif tidak otomatis terbuka; Admin harus mengatur secara eksplisit.
- Pengguna yang membuat/unggah file tidak mendapat hak istimewa permanen yang melampaui permission folder.
- Tidak ada pendaftaran publik. Admin membuat akun atau mengaktifkan akun pengguna.

Asumsi ini harus mudah diubah melalui pengaturan permission tanpa mengganti kode role.

---

## 3. Role dan hak akses

| Kapabilitas                              |                        Admin |                         Guru |                     Staff TU |                        Kepala Sekolah |
| ---------------------------------------- | ---------------------------: | ---------------------------: | ---------------------------: | ------------------------------------: |
| Login aplikasi                           |                           Ya |                           Ya |                           Ya |                                    Ya |
| Mengelola akun dan role                  |                           Ya |                        Tidak |                        Tidak |                                 Tidak |
| Mengelola pengaturan sekolah             |                           Ya |                        Tidak |                     Terbatas |                                 Tidak |
| Membuat/mengubah struktur Folder Sekolah |                           Ya |     Hanya jika didelegasikan |     Hanya jika didelegasikan |              Hanya jika didelegasikan |
| Mengatur permission folder               |                           Ya | Tidak, kecuali didelegasikan | Tidak, kecuali didelegasikan |                                 Tidak |
| Melihat folder/dokumen                   | Berdasarkan permission Admin |  Berdasarkan permission Guru |    Berdasarkan permission TU | Berdasarkan permission Kepala Sekolah |
| Upload dokumen                           |       Berdasarkan permission |       Berdasarkan permission |       Berdasarkan permission |                         Default tidak |
| Rename/move/delete dokumen               |       Berdasarkan permission |                Default tidak |       Berdasarkan permission |                                 Tidak |
| Membuat surat dari template              |                  Tidak wajib |                        Tidak |                           Ya |                           Tidak wajib |
| Mengelola template surat                 |                           Ya |                        Tidak |            Dapat diberi izin |                                 Tidak |
| Melihat audit log                        |                           Ya |                        Tidak |     Terbatas bila dibutuhkan |    Laporan ringkasan bila diberi izin |

Catatan: role tidak boleh ditentukan dari input frontend atau metadata user yang dapat diubah pengguna. Role disimpan dan dikelola secara server-side.

---

## 4. Kebutuhan fungsional

### 4.1 Autentikasi dan manajemen pengguna

- Login menggunakan Supabase Auth email/password.
- Tidak ada self-signup publik.
- Admin dapat membuat, menonaktifkan, dan mengubah profil pengguna.
- Profil pengguna minimal memiliki nama lengkap, email, role, status aktif, dan waktu dibuat.
- Pengguna nonaktif tidak boleh mengakses data aplikasi meskipun sesi login masih ada; lakukan pemeriksaan status di server.
- Sediakan logout dan penanganan sesi kedaluwarsa.
- Login aplikasi Supabase **berbeda** dari koneksi Google Drive. Pengguna sekolah tidak perlu menghubungkan akun Google mereka satu per satu.

### 4.2 Dashboard

Dashboard menyesuaikan role dan permission pengguna.

Komponen:

- Ringkasan jumlah folder dan dokumen yang dapat diakses pengguna.
- Dokumen terbaru yang boleh dilihat.
- Aktivitas terbaru yang relevan.
- Pencarian dokumen.
- Shortcut ke area yang sering digunakan.
- Status koneksi Google Drive hanya terlihat untuk Admin.

Jangan menampilkan angka global atau nama dokumen yang tidak boleh diketahui oleh pengguna.

### 4.3 Manajemen Folder Sekolah

- Admin/pengelola berwenang dapat membuat, mengubah nama, mengarsipkan, dan mengelola subfolder.
- Struktur folder ditampilkan dalam navigasi tree/breadcrumb.
- Setiap folder dapat memiliki nama, deskripsi, kategori, parent folder, ID folder Google Drive, pembuat, dan waktu pembuatan.
- Folder tidak boleh dihapus jika masih berisi data, kecuali ada proses konfirmasi dan kebijakan penghapusan yang aman.
- Folder dapat diarsipkan agar tidak muncul sebagai tujuan upload baru tetapi histori tetap tersimpan.
- Permission dapat diberikan kepada role atau pengguna tertentu.
- Permission diwariskan dari induk ke anak secara default.
- Semua operasi sensitif dicatat di audit log.

Contoh kategori/struktur awal (seed data boleh dibuat dan dapat diubah Admin):

- Pembelajaran
  - Modul Ajar
  - Perangkat Pembelajaran
  - Evaluasi
- Kesiswaan
  - Administrasi Siswa
  - Kegiatan Siswa
- Kurikulum
- Tata Usaha
  - Surat Masuk
  - Surat Keluar
  - Administrasi Umum
- Dokumen Sekolah Umum

Struktur tersebut contoh awal, bukan struktur permanen yang dikunci di kode.

### 4.4 Manajemen Dokumen

- Upload file ke folder yang pengguna memiliki permission `upload`.
- Format awal yang diizinkan: PDF, DOCX, XLSX, PPTX, JPG, JPEG, PNG. Daftar format diletakkan dalam konfigurasi server.
- Batas ukuran awal yang dapat dikonfigurasi: 20 MB per file. Tampilkan batas ini di UI.
- Validasi nama, ekstensi, MIME type, dan ukuran file di server. Jangan hanya mempercayai `Content-Type` browser.
- Simpan file fisik di Google Drive dan metadata di Supabase.
- Simpan `drive_file_id`, nama file, mime type, ukuran byte, folder, pengunggah, dan timestamp di database.
- Pengguna dapat mencari berdasarkan nama dokumen, folder, kategori, dan rentang waktu yang diizinkan.
- Pengguna dapat mengunduh/membuka file hanya setelah permission diperiksa di backend.
- Jangan menaruh file sekolah ke folder publik atau membagikan `Anyone with the link`.
- Jika upload Google Drive berhasil tetapi penyimpanan metadata gagal, lakukan kompensasi dengan menghapus file Drive yang baru dibuat atau catat sebagai orphan untuk rekonsiliasi. Hindari metadata aktif yang menunjuk file yang gagal diunggah.
- Catat upload, download, rename, move, archive, dan delete pada audit log.

### 4.5 Integrasi Google Drive

Detail arsitektur pada bagian 7 dan panduan konfigurasi pada bagian 8.

Fitur:

- Halaman integrasi hanya untuk Admin.
- Tombol `Hubungkan Google Drive` memulai OAuth.
- Setelah berhasil, backend membuat satu root folder aplikasi di My Drive, misalnya `Arsip Sekolah - Sistem Administrasi`.
- Semua subfolder dan file aplikasi dibuat di bawah root tersebut melalui Google Drive API.
- Simpan `root_folder_id` dan ID folder/file pada Supabase.
- Status koneksi menampilkan akun Google yang terhubung, status token/koneksi, dan tombol putuskan koneksi.
- Tidak perlu menampilkan refresh token atau access token kepada pengguna.
- Jika token dicabut/kedaluwarsa, tampilkan status disconnected dan minta Admin menghubungkan ulang.
- Jangan mencoba membaca seluruh isi My Drive. Sistem hanya mengelola file yang dibuat oleh aplikasi dalam root foldernya.

### 4.6 Fitur surat-menyurat Staff TU

Tujuan: membuat surat dari template tanpa mengetik ulang format surat dari awal.

Fitur yang direncanakan:

- Daftar template surat.
- Admin dapat mengunggah/mengelola template DOCX; Staff TU dapat menggunakan template yang aktif.
- Template memiliki placeholder seperti `{{nama_siswa}}`, `{{tanggal_surat}}`, `{{keperluan}}`, dan `{{nomor_surat}}`.
- Form input dibuat berdasarkan daftar placeholder yang telah dikonfigurasi.
- Preview data surat sebelum dibuat.
- Generate DOCX dari template.
- Simpan arsip metadata surat dan file hasil generate di Google Drive.
- Pencarian arsip berdasarkan nomor, jenis surat, nama penerima, tanggal, dan pembuat.
- Status surat minimal: draft dan final.
- Nomor surat harus dibuat secara konsisten dan tidak boleh duplikat; gunakan transaksi/sequence database, bukan sekadar menghitung jumlah surat.

**Urutan pengembangan:** mulai dari template DOCX dan arsip metadata. Implementasi konversi PDF boleh menyusul setelah opsi konversi tanpa biaya dan kompatibilitas hosting diuji. Jangan mengasumsikan LibreOffice/Puppeteer tersedia di semua serverless host.

### 4.7 Audit log

Catat minimal:

- Login/logout (jika sesuai kebutuhan dan tidak menyimpan credential).
- Pembuatan/perubahan role dan status akun.
- Pembuatan/perubahan folder dan permission.
- Upload, download, rename, move, archive, dan delete file.
- Pembuatan dan finalisasi surat.
- Perubahan koneksi integrasi Google Drive.

Audit log bersifat append-only untuk pengguna aplikasi biasa. Jangan menyimpan token, password, isi dokumen, atau data sensitif berlebihan di metadata log.

---

## 5. Non-functional requirements

### Keamanan

- Terapkan Supabase Row Level Security pada seluruh tabel yang berisi data aplikasi.
- Validasi identitas, status aktif, role, dan folder permission di server untuk setiap operasi.
- Gunakan prinsip least privilege.
- Semua Google Drive API dipanggil dari server, bukan langsung dari browser.
- Semua file tetap private di Google Drive.
- Jangan pernah mengirim service role key, Google client secret, refresh token, atau encryption key ke client.
- Gunakan OAuth `state` acak, validasi callback, dan proteksi CSRF.
- Batasi jenis/ukuran file dan sanitasi nama file.
- Jangan gunakan URL file sebagai bukti akses; selalu cek permission berdasarkan ID dokumen di Supabase.
- Tambahkan rate limiting pada login, upload, dan endpoint sensitif bila tersedia pada platform.

### Keandalan

- Semua operasi upload/download harus memiliki error handling dan pesan yang dapat dipahami.
- Gunakan pagination untuk daftar dokumen.
- Gunakan pagination untuk audit log.
- Jangan mengambil seluruh dokumen sekaligus.
- Terapkan soft delete/archive sebelum hard delete.
- Sediakan prosedur backup database dan ekspor konfigurasi penting sebelum penggunaan operasional sekolah.

### UX dan aksesibilitas

- Responsif pada desktop, tablet, dan ponsel.
- Gunakan label form yang jelas, keyboard focus, kontras memadai, dan konfirmasi sebelum tindakan destruktif.
- Sediakan loading, empty, success, dan error state.
- Gunakan bahasa Indonesia pada antarmuka.

---

## 6. Rekomendasi tech stack

Gunakan stack berikut kecuali repository yang sudah ada memiliki alasan kuat untuk tidak menggantinya:

| Area              | Teknologi                                                           |
| ----------------- | ------------------------------------------------------------------- |
| Framework         | Next.js App Router (versi stabil yang kompatibel saat implementasi) |
| Bahasa            | TypeScript dengan strict mode                                       |
| UI                | Tailwind CSS                                                        |
| Komponen UI       | shadcn/ui atau komponen aksesibel sejenis                           |
| Ikon              | lucide-react                                                        |
| Auth              | Supabase Auth                                                       |
| Database          | Supabase PostgreSQL                                                 |
| Authorization     | PostgreSQL RLS + server-side permission helpers                     |
| Storage           | Google Drive API v3                                                 |
| Google API client | `googleapis` untuk Node.js                                          |
| DOCX templating   | Evaluasi `docxtemplater` untuk fase surat-menyurat                  |
| Validation        | Zod atau library validasi TypeScript yang konsisten                 |
| Testing           | Vitest/Jest untuk unit, Playwright untuk alur UI bila sesuai        |
| Version control   | Git + GitHub                                                        |

Gunakan komponen server/client Next.js secara tepat. Jangan menaruh akses database privileged atau Google API di Client Components.

### Rekomendasi visual

Gaya: sederhana, modern, rapi, profesional, dan berorientasi administrasi.

- Background utama putih/abu sangat muda.
- Sidebar navy/slate gelap atau netral dengan kontras jelas.
- Konten memakai card sederhana, border tipis, radius sedang, dan whitespace cukup.
- Aksen warna biru untuk aksi utama; hijau hanya untuk status berhasil; merah untuk tindakan berbahaya.
- Font sans-serif yang mudah dibaca (misalnya Inter atau font sistem).
- Efek seperlunya: hover halus, transisi 150–200 ms, skeleton loading, dropdown/popover, dan dialog konfirmasi.
- Hindari animasi berlebihan, gradient besar, glassmorphism, dan dashboard penuh dekorasi.
- Sidebar berisi menu sesuai role; jangan hanya menyembunyikan menu, backend tetap wajib memvalidasi permission.

---

## 7. Arsitektur data dan integrasi

### 7.1 Gambaran alur

```text
Browser (Next.js UI)
       |
       v
Next.js Server / Route Handlers / Server Actions
       |                         |
       |                         +---- Google Drive API v3
       |                                  |
       v                                  v
Supabase Auth + PostgreSQL          Google Drive (akun pusat)
       |
       +-- users/profiles
       +-- folders and permissions
       +-- documents metadata
       +-- letter templates and archive metadata
       +-- audit logs
```

### 7.2 Prinsip source of truth

- Supabase adalah sumber kebenaran untuk user, role, permission, struktur folder yang terlihat aplikasi, kategori, dan metadata dokumen.
- Google Drive adalah lokasi file binary.
- Jangan membangun daftar dokumen dengan membaca seluruh Drive. Ambil daftar dari Supabase berdasarkan permission, lalu gunakan `drive_file_id` saat file perlu diakses.
- Google Drive `fileId` dan `folderId` harus disimpan sebagai ID, bukan hanya URL.
- Jangan mengandalkan `webViewLink` sebagai kontrol akses aplikasi.

### 7.3 OAuth dan akses Drive

Karena menggunakan satu akun Gmail pusat untuk percobaan:

- Admin menghubungkan satu akun Google melalui OAuth Web Server flow.
- Pengguna Guru/TU/Kepala Sekolah login melalui Supabase dan **tidak** perlu mengautorisasi Google Drive.
- Gunakan scope minimum `https://www.googleapis.com/auth/drive.file` untuk file yang dibuat/dikelola aplikasi. Semua folder dan file aplikasi harus dibuat melalui API dalam root folder aplikasi. Hindari scope penuh `drive`.
- Request offline access agar backend mendapat refresh token.
- Simpan refresh token secara aman dan hanya server yang dapat membacanya. Pilihan implementasi: simpan terenkripsi di tabel integrasi yang RLS-nya menolak seluruh akses client; encryption key hanya di environment server. Untuk local development, rahasia dapat memakai `.env.local` yang tidak masuk Git. Jangan simpan token plaintext di tabel profil atau log.
- Jika Google tidak mengembalikan refresh token pada koneksi ulang, jangan menimpa token lama dengan nilai kosong; lakukan reconnect dengan consent yang benar.
- Validasi `state` pada callback OAuth.
- Jangan menaruh Google token di `localStorage`, browser session, atau response API client.

### 7.4 Alur upload file

1. Client mengirim file ke endpoint server aplikasi.
2. Server memverifikasi sesi Supabase, akun aktif, role, permission `upload`, MIME, ekstensi, dan ukuran.
3. Server memastikan folder tujuan memiliki `drive_folder_id` yang valid.
4. Server upload ke Google Drive dalam folder yang sesuai.
5. Google mengembalikan file ID dan metadata.
6. Server menyimpan metadata ke Supabase.
7. Jika langkah 6 gagal, hapus file Drive yang baru dibuat atau catat status gagal untuk rekonsiliasi.
8. Catat audit event.

### 7.5 Alur buka/download file

1. Client meminta dokumen berdasarkan ID metadata Supabase.
2. Server memverifikasi sesi, status aktif, dan permission `view` serta `download` sesuai operasi.
3. Server mengambil `drive_file_id` dari database, bukan dari input bebas client.
4. Server mengambil content file dari Google Drive API.
5. Server melakukan stream/return file dengan header yang aman.
6. Catat audit event download/open.

Untuk MVP, batasi ukuran file dan implementasikan streaming/penanganan memori secara hati-hati. Jangan mengirim link publik ke Drive.

### 7.6 Google Drive API scope

Gunakan scope minimum:

```text
https://www.googleapis.com/auth/drive.file
```

Scope ini dirancang agar aplikasi membuat file baru atau mengubah file tertentu yang dibuat/dibuka/dibagikan dengan aplikasi. Aplikasi tidak boleh mengandalkan scope ini untuk mengelola seluruh file lama yang dibuat manual di My Drive. Root folder awal harus dibuat oleh aplikasi sendiri.

---

## 8. Panduan menyiapkan Google Drive API untuk Gmail pribadi

Instruksi ini untuk pengembangan lokal. Nama menu Google Cloud dapat berubah, tetapi alur umumnya tetap melalui Google Auth Platform dan Credentials.

### 8.1 Buat Google Cloud Project

1. Buka https://console.cloud.google.com/.
2. Login menggunakan Gmail pribadi yang akan menjadi akun penyimpanan pusat sementara.
3. Buat project baru, misalnya `school-admin-dev`.
4. Pilih project tersebut.
5. Buka **APIs & Services / Library** atau halaman API Library.
6. Cari **Google Drive API**, lalu klik **Enable**.

### 8.2 Konfigurasikan OAuth consent / Google Auth Platform

Untuk proyek yang akan dikembangkan dan kelak mungkin digunakan oleh sekolah lain, pilih konfigurasi **External** dengan status **Testing**:

1. Buka **Google Auth Platform**.
2. Pada **Branding**, isi nama aplikasi (misalnya `School Administration Dev`) dan email dukungan.
3. Pada **Audience**, pilih **External**.
4. Biarkan publishing status pada **Testing** selama pengembangan.
5. Di bagian **Test users**, tambahkan Gmail pribadi yang akan digunakan untuk menyambungkan Google Drive.
6. Pada **Data Access**, tambahkan scope minimum:
   `https://www.googleapis.com/auth/drive.file`
7. Simpan konfigurasi.

Catatan:

- Untuk Gmail pribadi, jangan memilih `Internal`, karena Internal hanya untuk akun dalam organisasi Google Workspace yang sesuai.
- Pengguna yang dapat menyetujui aplikasi selama status Testing hanya akun yang tercantum sebagai test user.
- Refresh token untuk aplikasi External yang masih Testing dapat kedaluwarsa setelah 7 hari bila meminta scope selain scope identitas dasar. Karena itu, selama pengembangan mungkin perlu menghubungkan ulang Google Drive setiap minggu.
- Google juga menyediakan **Personal mode** untuk aplikasi yang hanya akan digunakan oleh pembuatnya sendiri. Mode tersebut tidak memiliki batas kedaluwarsa token 7 hari, tetapi hanya bisa digunakan oleh akun pembuat dan tidak dapat diubah menjadi External/Internal. Karena proyek ini direncanakan berkembang ke sekolah, gunakan External + Testing untuk dev yang lebih fleksibel.

### 8.3 Buat OAuth Client ID untuk Web Application

1. Buka **Google Auth Platform > Clients**.
2. Klik **Create Client**.
3. Pilih **Application type: Web application**.
4. Beri nama misalnya `School Admin Local Web`.
5. Tambahkan Authorized redirect URI berikut (harus persis sama dengan callback route di aplikasi):

```text
http://localhost:3000/api/integrations/google-drive/callback
```

6. Simpan.
7. Salin **Client ID** dan **Client Secret** ke environment lokal. Jangan commit ke Git.

Untuk server-side web OAuth, redirect URI harus cocok persis. Localhost boleh menggunakan HTTP untuk pengembangan; deployment publik harus memakai HTTPS dan redirect URI produksi tersendiri.

### 8.4 Environment variables

Buat `.env.local` berdasarkan `.env.example`. Nama variabel yang disarankan:

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000

NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3000/api/integrations/google-drive/callback
GOOGLE_TOKEN_ENCRYPTION_KEY=
```

Catatan:

- `NEXT_PUBLIC_*` hanya untuk nilai yang memang aman diketahui browser.
- `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_CLIENT_SECRET`, dan `GOOGLE_TOKEN_ENCRYPTION_KEY` hanya server-side.
- Refresh token didapat dari proses OAuth. Simpan secara terenkripsi pada konfigurasi integrasi server-side; jangan tambahkan ke `.env.example`, jangan mencetaknya ke log, dan jangan menampilkannya di UI.
- Tambahkan `.env.local`, file credential JSON, dan file secret lain ke `.gitignore`.

### 8.5 OAuth flow yang harus dibuat

- Admin membuka Settings > Integrasi > Google Drive.
- Admin klik `Hubungkan Google Drive`.
- Server membuat `state` acak dan menyimpannya secara aman dengan masa berlaku singkat.
- Server redirect ke Google dengan `access_type=offline`, `include_granted_scopes=true`, scope minimum `drive.file`, dan `prompt=consent` ketika koneksi awal/reconnect dibutuhkan.
- Google mengembalikan authorization code ke callback route.
- Server memvalidasi `state`, menukar code menjadi token, mengambil identitas email akun Google, mengenkripsi dan menyimpan refresh token, lalu menghapus state sementara.
- Server membuat root folder aplikasi jika belum tersedia dan menyimpan root folder ID.
- UI menampilkan status terhubung dan email akun Google.
- Sediakan `Putuskan koneksi` yang menghapus token tersimpan dan menonaktifkan integrasi; jangan menghapus file Drive secara otomatis.

### 8.6 Checklist uji integrasi

- [ ] OAuth berjalan dengan Gmail test user.
- [ ] Callback menerima dan memvalidasi `state`.
- [ ] Akun Google yang tampil sesuai dengan akun penyimpanan yang dipilih.
- [ ] Root folder berhasil dibuat di My Drive.
- [ ] Backend dapat membuat subfolder di root aplikasi.
- [ ] Backend dapat upload file uji ke subfolder.
- [ ] `fileId` tersimpan di Supabase.
- [ ] File dapat diunduh melalui endpoint aplikasi setelah permission lolos.
- [ ] User tanpa permission ditolak walaupun mengetahui document ID.
- [ ] File di Google Drive tidak diset publik.
- [ ] Refresh token tidak muncul di browser atau log.
- [ ] Aplikasi menangani token dicabut/kedaluwarsa dan menyediakan reconnect.

---

## 9. Rancangan database awal

Nama tabel dan kolom dapat disesuaikan saat implementasi, tetapi relasi dan tujuan harus dipertahankan.

### `profiles`

- `id` UUID primary key, relasi ke `auth.users.id`
- `full_name` text
- `email` text
- `role` enum: `admin`, `guru`, `staff_tu`, `kepala_sekolah`
- `is_active` boolean
- `created_at`, `updated_at`

### `school_settings`

- `id`
- `school_name`
- `school_address`
- `school_phone` nullable
- `school_logo_drive_file_id` nullable
- `created_at`, `updated_at`

### `document_categories`

- `id`
- `name`
- `description` nullable
- `is_active`
- `created_at`, `updated_at`

### `folders`

- `id` UUID
- `parent_id` nullable, FK ke `folders.id`
- `category_id` nullable
- `name`
- `description` nullable
- `drive_folder_id` unique
- `created_by` FK ke `profiles.id`
- `is_archived` boolean
- `created_at`, `updated_at`

### `folder_permissions`

- `id`
- `folder_id` FK
- `principal_type`: `role` atau `user`
- `principal_role` nullable
- `principal_user_id` nullable
- `can_view` boolean
- `can_download` boolean
- `can_upload` boolean
- `can_manage` boolean
- `granted_by` FK ke `profiles.id`
- `created_at`, `updated_at`

Tambahkan constraint agar tepat satu principal dipilih: role atau user. Buat unique constraint yang mencegah permission ganda untuk folder dan principal yang sama. Tentukan dengan jelas aturan permission inheritance melalui folder parent.

### `documents`

- `id` UUID
- `folder_id` FK
- `name`
- `description` nullable
- `drive_file_id` unique
- `mime_type`
- `file_size_bytes`
- `uploaded_by` FK ke `profiles.id`
- `status`: `active`, `archived`, `upload_failed` (atau enum yang sepadan)
- `created_at`, `updated_at`

### `drive_integrations`

- `id` (singleton atau unique provider)
- `provider` (`google_drive`)
- `connected_email`
- `root_folder_id`
- `status`
- encrypted refresh token fields (misalnya ciphertext, nonce/IV, auth tag) atau mekanisme secret server-side setara
- `connected_at`, `updated_at`

Tabel ini tidak boleh dapat dibaca oleh client. Token hanya boleh didekripsi di server dengan key dari environment.

### `audit_logs`

- `id`
- `actor_id` FK ke `profiles.id`
- `action`
- `entity_type`
- `entity_id`
- `metadata` JSONB yang sudah disanitasi
- `created_at`

### Tabel fase surat-menyurat

`letter_templates`:

- `id`, `name`, `description`, `drive_file_id`, `placeholders` JSONB, `is_active`, `created_by`, timestamps.

`letters`:

- `id`, `template_id`, `letter_number`, `recipient_name`, `form_data` JSONB, `generated_drive_file_id`, `status`, `created_by`, `created_at`, `finalized_at`.

Buat unique constraint untuk nomor surat sesuai format/periode kebijakan sekolah.

---

## 10. Aturan RLS dan authorization

Ini adalah area kritis. OpenCode harus merancang dan menguji kebijakan RLS, bukan hanya menambahkan komponen UI.

1. `profiles`: user dapat membaca profil sendiri; Admin dapat mengelola profil sesuai kebijakan. User tidak boleh mengubah role atau `is_active` miliknya sendiri.
2. `folders`: user hanya dapat membaca folder jika memiliki effective `view` permission. Admin/pengelola yang berwenang dapat mengelola struktur.
3. `folder_permissions`: hanya Admin atau pihak yang diberi kewenangan dapat membuat/mengubah/menghapus grants.
4. `documents`: list/read metadata berdasarkan permission folder. Upload/update/delete berdasarkan permission terkait.
5. `drive_integrations`: deny seluruh akses langsung dari client; hanya service server yang dapat membaca token.
6. `audit_logs`: user biasa tidak boleh update/delete. Pembacaan dibatasi untuk Admin dan pihak yang diberi izin.
7. Fungsi permission harus memeriksa role/user grants dan inheritance folder secara konsisten.
8. Jangan mempercayai `role`, `user_id`, `folder_id`, `drive_file_id`, atau permission yang dikirim browser tanpa verifikasi server/database.
9. Endpoint download harus mengambil `drive_file_id` berdasarkan `document_id` dari database setelah authorization; jangan menerima `drive_file_id` bebas dari client.
10. Tambahkan automated tests untuk skenario izin: boleh lihat, tidak boleh lihat, boleh upload, tidak boleh upload, inheritance parent, dan akses Kepala Sekolah pada folder yang dibatasi.

---

## 11. Struktur navigasi aplikasi

### Admin

- Dashboard
- Manajemen Pengguna
- Folder Sekolah
- Kategori Dokumen
- Permission Folder
- Template Surat
- Arsip Surat
- Audit Log
- Pengaturan Sekolah
- Integrasi Google Drive

### Guru

- Dashboard
- Dokumen Sekolah
- Pencarian Dokumen
- Dokumen Terbaru

Menu hanya muncul jika pengguna mempunyai hak akses. Isi halaman tetap difilter berdasarkan permission.

### Staff TU

- Dashboard
- Dokumen Administrasi
- Surat Keluar / Generator Surat
- Template Surat (jika diberi izin)
- Arsip Surat

### Kepala Sekolah

- Dashboard Pengawasan
- Dokumen Sekolah yang Diizinkan
- Arsip Surat yang Diizinkan
- Laporan Aktivitas/Ringkasan

---

## 12. Acceptance criteria MVP

MVP minimum dianggap berjalan jika:

1. Empat role dapat login dengan akun yang dibuat Admin.
2. Role dan status akun ditetapkan server-side dan tidak dapat dimodifikasi pengguna biasa.
3. Admin dapat membuat folder root dan subfolder Sekolah.
4. Admin dapat memberi permission berdasarkan role atau user.
5. Guru/TU/Kepala Sekolah hanya melihat folder yang boleh diakses.
6. Pengguna yang tidak memiliki permission ditolak oleh backend walaupun memanggil endpoint secara langsung.
7. Admin dapat menghubungkan satu akun Google Drive.
8. Sistem membuat root folder Drive dan menyimpan ID-nya.
9. Pengguna yang punya permission upload dapat mengunggah file ke folder yang diizinkan.
10. File benar-benar tersimpan di Google Drive dan metadata tersimpan di Supabase.
11. File private dan tidak dibagikan publik.
12. Pengguna yang berhak dapat mengunduh file melalui backend setelah pengecekan permission.
13. Operasi utama tercatat di audit log.
14. UI memiliki loading, empty, success, dan error state serta responsif.
15. Ada dokumentasi setup lokal dan `.env.example` tanpa secret.

Fitur surat generator dapat menjadi milestone MVP berikutnya setelah fondasi auth, permission, folder, dan Drive stabil.

---

## 13. Workflow implementasi bertahap

### Fase 0 — Repository dan fondasi

- Periksa repository, versi Node.js, package manager, struktur folder, dan environment.
- Jika belum ada project, siapkan Next.js App Router + TypeScript + Tailwind CSS.
- Pasang linting, formatting, dan struktur komponen dasar.
- Siapkan layout responsif, sidebar, header, dan halaman login placeholder.
- Buat `.env.example`, `.gitignore`, dan README setup.
- Jangan integrasikan Drive dulu.

**Output:** project dapat dijalankan lokal, layout dasar siap, dokumentasi awal tersedia.

### Fase 1 — Supabase Auth dan Role

- Konfigurasi Supabase client untuk browser dan server secara terpisah.
- Buat migration `profiles` dan role enum.
- Buat bootstrap Admin pertama dengan langkah aman yang didokumentasikan.
- Implementasikan login/logout, session handling, middleware/protection yang sesuai dengan versi Next.js.
- Buat route/layout per role.
- Buat RLS dan test akses profil.

**Output:** empat role dapat login dan menu dasar berubah sesuai role.

### Fase 2 — Folder Sekolah dan permission

- Buat migration categories, folders, folder_permissions.
- Implementasikan permission helper yang server-side dan SQL/RLS policy yang konsisten.
- Implementasikan CRUD folder untuk Admin/pengelola.
- Implementasikan tree view dan breadcrumb.
- Terapkan filter folder sesuai akses role/user.
- Test inheritance dan penolakan akses.

**Output:** struktur Folder Sekolah dan kontrol akses berjalan tanpa file upload dahulu.

### Fase 3 — Google Drive OAuth dan storage adapter

- Buat halaman Settings > Integrasi Google Drive.
- Buat OAuth connect/callback/disconnect dengan `state`.
- Simpan refresh token secara aman.
- Buat root folder otomatis.
- Buat service module khusus, misalnya `src/lib/google-drive/`, agar UI tidak memanggil Google API langsung.
- Buat operasi create folder, upload, get metadata, download, delete.
- Uji koneksi dan token refresh.

**Output:** Admin dapat menghubungkan Drive dan aplikasi dapat membuat folder/file uji.

### Fase 4 — Manajemen Dokumen

- Buat migration documents dan audit logs.
- Implementasikan upload dengan validasi file.
- Implementasikan list, search, pagination, preview/download sesuai permission.
- Implementasikan archive, rename, dan delete sesuai hak akses.
- Implementasikan kompensasi kegagalan Drive/Supabase.
- Uji akses negatif dan upload/download.

**Output:** dokumen dapat dikelola melalui website dengan file tersimpan di Drive.

### Fase 5 — Surat-menyurat TU

- Rancang template DOCX dan placeholder.
- Implementasikan manajemen template.
- Implementasikan form dinamis dan preview data.
- Implementasikan nomor surat yang aman dari duplikasi.
- Generate DOCX dan simpan hasil di Drive.
- Simpan metadata arsip surat di Supabase.
- Evaluasi pilihan konversi PDF yang dapat berjalan pada hosting target sebelum diimplementasikan.

**Output:** TU dapat membuat dan mengarsipkan surat dari template.

### Fase 6 — Hardening dan deployment

- Audit RLS, secrets, OAuth redirect, upload validation, dan log.
- Tambahkan test end-to-end untuk alur login, permission, upload, download, dan surat.
- Siapkan kebijakan backup database dan prosedur pemulihan.
- Periksa batas paket gratis dan ketentuan penggunaan host sebelum deployment.
- Konfigurasikan production env vars dan redirect URI HTTPS.
- Jangan gunakan data siswa/dokumen sensitif nyata sebelum mendapat persetujuan sekolah dan melakukan pemeriksaan keamanan.

**Output:** kandidat rilis awal yang terdokumentasi dan siap diuji oleh pihak sekolah.

---

## 14. Batasan dan risiko yang harus dipahami

- Paket gratis Supabase, hosting, dan Google Drive memiliki batas penggunaan, kuota, dan ketentuan yang dapat berubah. Jangan menjanjikan operasional gratis tanpa batas.
- Akun Gmail pribadi hanya cocok untuk uji coba. Untuk operasional sekolah, lebih baik gunakan akun yang dimiliki/dikendalikan sekolah atau Google Workspace jika tersedia.
- Akun pusat merupakan single point of failure. Amankan akun dengan 2-Step Verification, recovery method, dan pemilik organisasi yang jelas.
- OAuth External Testing dapat mengharuskan otorisasi ulang karena refresh token testing memiliki masa berlaku terbatas.
- Google Drive API memiliki kuota. Terapkan pagination, retry dengan backoff untuk error sementara, dan hindari polling berlebihan.
- File di Drive dan metadata di Supabase tidak berada dalam satu transaksi database. Implementasikan cleanup/rekonsiliasi saat salah satu operasi gagal.
- Jika akun Google pusat dihapus, kehilangan akses, atau storage penuh, file aplikasi dapat terdampak. Buat rencana backup dan pemindahan kepemilikan sebelum produksi.
- Pengelolaan dokumen sekolah dapat melibatkan data pribadi. Ikuti kebijakan sekolah dan ketentuan perlindungan data yang berlaku.

---

## 15. Referensi resmi

- Google Drive API — Node.js Quickstart: https://developers.google.com/workspace/drive/api/quickstart/nodejs
- Google Drive API — Create and manage files: https://developers.google.com/workspace/drive/api/guides/create-file
- Google Drive API — Choose scopes: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- Google OAuth — Web server applications: https://developers.google.com/identity/protocols/oauth2/web-server
- Google OAuth — Token lifetime and refresh tokens: https://developers.google.com/identity/protocols/oauth2
- Google Auth Platform — Personal mode / Audience: https://support.google.com/cloud/answer/15544987
- Supabase Docs: https://supabase.com/docs
- Next.js Docs: https://nextjs.org/docs

---

## 16. Keputusan yang masih perlu dikonfirmasi sebelum production

Jangan blokir pengembangan awal karena daftar ini; gunakan asumsi MVP di atas. Namun, catat untuk diskusi sebelum aplikasi digunakan sekolah sungguhan:

1. Akun Google penyimpanan permanen: Gmail sementara atau akun resmi sekolah.
2. Kebijakan retensi dan penghapusan arsip dokumen.
3. Siapa saja yang boleh mengakses folder Kesiswaan dan dokumen siswa yang sensitif.
4. Apakah Kepala Sekolah boleh mengunduh semua dokumen yang dapat dilihat atau hanya preview.
5. Format penomoran surat dan jenis surat resmi yang dibutuhkan sekolah.
6. Apakah hasil surat harus DOCX saja atau DOCX + PDF.
7. Platform hosting yang memenuhi ketentuan penggunaan dan kebutuhan operasional sekolah.
8. Kebijakan backup dan pemulihan jika akun Google atau database bermasalah.

**Akhir dokumen PRD.**
