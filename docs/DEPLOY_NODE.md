# Deployment Node.js dengan TiDB dan R2

Aplikasi memakai Prisma 7 dengan driver MariaDB untuk koneksi MySQL ke TiDB.
Target deployment adalah satu proses Node.js 24 yang menjalankan `next start`.
Database tetap di TiDB Cloud dan berkas tetap di Cloudflare R2.

## Alternatif VPS Ubuntu 22.04 dengan MySQL lokal dan Caddy

Script `scripts/setup-vps-ubuntu.sh` memasang Node.js 24, npm, Git, PM2,
MySQL Server, dan Caddy. Jalankan dari root repository di VPS Ubuntu 22.04:

```bash
sudo bash scripts/setup-vps-ubuntu.sh
```

Script membuat database `kp_db` dan user `kp_app` yang hanya dapat terhubung
dari VPS. Password acak disimpan dengan permission `0600` di
`/root/kp-vps-credentials.env`; salin nilainya secara aman ke environment
aplikasi. Script tidak memindahkan data dari TiDB Cloud, mengatur DNS, atau
membuat konfigurasi domain Caddy.

Setelah repository aplikasi tersedia di VPS, isi environment produksi dengan
kredensial database lokal tersebut, `JWT_SECRET`, `APP_ORIGIN`, serta kredensial
R2. Jalankan `npm ci`, `npm run build`, lalu jalankan `npm start` di bawah PM2
sebagai user aplikasi non-root. Konfigurasikan Caddy untuk proxy domain HTTPS
ke `127.0.0.1:3000`. Izinkan port 80 dan 443 pada firewall VPS/provider, dan
jangan membuka port MySQL 3306 ke internet.

Database lokal yang dibuat script masih kosong. Jika ingin mempertahankan data
production dari TiDB Cloud, ekspor dan impor data secara terpisah sebelum
mengarahkan aplikasi ke MySQL lokal. Untuk database baru yang kosong, terapkan
migrasi dengan `npx prisma migrate deploy`; jangan jalankan seed production
tanpa meninjau isi seed terlebih dahulu.

Cloudflare tetap mengelola DNS domain `sipantaukng.dpdns.org`. Worker aplikasi
lama digantikan oleh layanan Node.js. Konfigurasi ini tidak memakai Wrangler.

## Pengaturan layanan

Contoh layanan yang dapat menjalankan proses ini adalah Railway. Hubungkan
repository GitHub milik sendiri, `dika1005/kp`, dan branch `main`. Periksa
ketersediaan paket serta biaya layanan sebelum mengaktifkannya.

| Pengaturan | Nilai |
| --- | --- |
| Root directory | root repository |
| Node.js | 24.x, sesuai `package.json` dan `.node-version` |
| Install | `npm ci` (termasuk devDependencies saat build) |
| Build | `npm run build` |
| Start | `npm start` |
| Health check | `/api/ready` |
| Replicas | 1 |

`npm run build` sudah menjalankan `prisma generate`. `next start` membaca `PORT`
dari hosting; tidak perlu mematok port 3000 di dashboard. Gunakan layanan web
yang menjalankan proses terus-menerus, bukan function per permintaan.

Pembatasan login dan penyimpanan idempotensi saat ini berada di memori. Keduanya
tidak berbagi state antarreplika dan akan kosong setelah proses restart. Hindari
autoscaling dan beberapa worker proses sampai tersedia penyimpanan bersama.

## Environment variables

Masukkan nilai asli dari `.env` melalui pengaturan Variables/Secrets hosting.
`.env.example` hanya template; nilainya tidak otomatis menjadi secret hosting.
Jangan commit `.env` atau memasukkan kredensial ke file konfigurasi deployment.

| Variabel | Nilai yang diisi |
| --- | --- |
| `DATABASE_HOST` | Host TiDB yang saat ini berhasil dipakai |
| `DATABASE_PORT` | `4000` |
| `DATABASE_USER` | User TiDB |
| `DATABASE_PASSWORD` | Password TiDB |
| `DATABASE_NAME` | `kp_db` |
| `JWT_SECRET` | Secret produksi acak, minimal 32 karakter |
| `APP_ORIGIN` | Origin HTTPS yang dibuka di browser, tanpa trailing slash |
| `NEXT_PUBLIC_API_URL` | `/api` |
| `STORAGE_PROVIDER` | `r2` |
| `R2_ACCOUNT_ID` | Account ID Cloudflare |
| `R2_ACCESS_KEY_ID` | Access key R2 |
| `R2_SECRET_ACCESS_KEY` | Secret key R2 |
| `R2_BUCKET` | `disperkimtan-kuningan-file` |

TLS aktif otomatis untuk host berakhiran `.tidbcloud.com`. Host lain yang
membutuhkan TLS dapat memakai `DATABASE_SSL=true`. Runtime dan Prisma CLI
membaca variabel `DATABASE_*`, bukan `DATABASE_URL`.

`NODE_ENV` untuk proses produksi adalah `production`; jangan salin nilai lokal
`development`. `SEED_LOGIN_PASSWORD` hanya diperlukan saat menjalankan seed,
bukan untuk melayani permintaan aplikasi.

`R2_PUBLIC_URL` opsional dan hanya untuk objek publik. Jika digunakan, isikan
domain publik bucket atau URL `r2.dev`, bukan endpoint S3. `next.config.ts`
menurunkan nilai `NEXT_PUBLIC_R2_*` dari variabel R2 saat build. Perubahan
nilai publik tersebut memerlukan build ulang.

## Urutan aktivasi

1. Push perubahan repository, lalu hubungkan repository ke layanan Node.js.
2. Buat URL sementara dari hosting. Isi `APP_ORIGIN` dengan origin URL tersebut
   saat menguji login menggunakan URL sementara.
3. Isi variabel di atas, jalankan deployment, dan periksa build serta log start.
4. Pastikan `/api/health` dan `/api/ready` memberi HTTP 200. Uji juga
   `/api/public/summary`, `/api/public/documentation`,
   `/api/public/programs?page=1&pageSize=6`, dan `/api/public/achievements`.
5. Uji login dan alur unggah serta unduh berkas. Jika browser mengunggah langsung
   ke R2, tambahkan origin URL sementara ke CORS bucket untuk pengujian.
6. Tambahkan `sipantaukng.dpdns.org` sebagai custom domain di hosting. Ikuti
   record DNS dan verifikasi yang ditampilkan hosting di dashboard Cloudflare.
   Lepaskan assignment custom domain/route Worker lama yang masih menangani
   hostname yang sama ketika domain siap dialihkan. Hindari record yang bentrok.
7. Ubah `APP_ORIGIN` menjadi `https://sipantaukng.dpdns.org`, redeploy/restart,
   lalu uji ulang login dan unggah melalui domain tersebut. CORS R2 harus
   mengizinkan origin ini.

Sepuluh migrasi sudah berhasil diterapkan ke TiDB pada setup sebelumnya.
Tidak perlu reset atau seed ulang untuk pindah hosting. Untuk perubahan schema
berikutnya, jalankan `npx prisma migrate deploy` secara terkontrol sebelum
versi aplikasi yang memerlukannya diaktifkan.

## Pemeriksaan lokal

```bash
npm ci
npm run build
npm start
```

Jika sandbox lokal menolak pembukaan port saat Turbopack memproses CSS, build
alternatif yang tersedia adalah `npm run build -- --webpack`. Ini terpisah dari
error WebAssembly/TLS saat aplikasi dijalankan di Cloudflare Workers.

Isi `.env` lokal sebelum menjalankan aplikasi. Pengujian handler langsung di
Node.js membuktikan koneksi dan query, tetapi deployment baru tetap perlu
pengujian HTTP, login, serta R2 menggunakan environment hosting.

Referensi: [build dan start Railway](https://docs.railway.com/builds/build-and-start-commands),
[self-hosting Next.js](https://nextjs.org/docs/app/guides/self-hosting).
