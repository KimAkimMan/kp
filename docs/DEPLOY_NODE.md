# Deployment Node.js ke VPS

Aplikasi memakai Prisma 7 untuk database MySQL-compatible. Panduan VPS ini
menggunakan MySQL lokal dan satu proses Node.js 24 (`next start`); berkas tetap
di Cloudflare R2. Data TiDB Cloud yang sudah ada tidak otomatis dipindahkan ke
MySQL VPS, jadi migrasikan data terlebih dahulu jika ingin mempertahankannya.

## CI/CD GitHub Actions ke VPS

Workflow `.github/workflows/deploy-vps.yml` berjalan pada pull request ke
`main` untuk lint, test, dan build. Setelah push ke `main` atau menjalankan
workflow secara manual, GitHub Actions SSH ke VPS dan menjalankan
`scripts/deploy-vps.sh`. Script di VPS melakukan fast-forward `git pull`,
`npm ci`, build, migrasi Prisma, restart PM2, dan pemeriksaan `/api/ready`.
Workflow tidak menggunakan Docker.

Build di GitHub memakai nilai dummy untuk pemeriksaan compile. Build release
tetap dilakukan di VPS dengan `.env` production, sehingga konfigurasi publik
R2 yang dimasukkan oleh `next.config.ts` ikut dibaca saat build. Simpan `.env`
di direktori aplikasi pada VPS, jangan di GitHub.

Siapkan dua SSH key yang berbeda:

1. **VPS menarik repository:** sebagai user aplikasi di VPS, buat key khusus:

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/kp_github_deploy -N ""
   cat ~/.ssh/kp_github_deploy.pub
   ```

   Tambahkan public key yang ditampilkan sebagai read-only deploy key pada
   repository GitHub. Tambahkan alias ini ke `~/.ssh/config`:

   ```sshconfig
   Host github-kp
     HostName github.com
     User git
     IdentityFile ~/.ssh/kp_github_deploy
     IdentitiesOnly yes
   ```

   Lalu clone ke path aplikasi, misalnya
   `git clone git@github-kp:dika1005/kp.git /home/dinas/kp`, dan pastikan
   checkout berada di branch `main`. Private key ini hanya tinggal di VPS dan
   tidak masuk GitHub Actions.
2. **GitHub Actions masuk ke VPS:** buat key pair deployment di mesin admin:

   ```bash
   ssh-keygen -t ed25519 -f kp-vps-actions -N ""
   ```

   Tambahkan isi `kp-vps-actions.pub` ke `~/.ssh/authorized_keys` milik user
   aplikasi di VPS. Simpan isi `kp-vps-actions` sebagai repository secret
   `VPS_SSH_PRIVATE_KEY`. Jangan unggah private key ini ke repository.

Atur repository **Settings → Secrets and variables → Actions**:

| Jenis | Nama | Nilai |
| --- | --- | --- |
| Variable | `VPS_HOST` | IP atau hostname VPS |
| Variable | `VPS_PORT` | Port SSH, biasanya `22` |
| Variable | `VPS_USER` | User Linux non-root untuk aplikasi, misalnya `dinas` |
| Variable | `VPS_APP_DIR` | Path absolut checkout, misalnya `/home/dinas/kp` |
| Secret | `VPS_SSH_PRIVATE_KEY` | Private key khusus GitHub Actions → VPS |
| Secret | `VPS_KNOWN_HOSTS` | Baris host key VPS yang sudah diverifikasi |

Jangan menaruh password database, `JWT_SECRET`, atau kredensial R2 di GitHub
Actions untuk workflow ini. Aplikasi membaca nilai tersebut langsung dari
`.env` di VPS. Pastikan `DATABASE_*`, `JWT_SECRET`, `APP_ORIGIN`,
`STORAGE_PROVIDER=r2`, kredensial `R2_*`, serta `NEXT_PUBLIC_API_URL=/api`
terisi di file itu. Karena `next.config.ts` membaca nilai publik R2 saat
build, perubahan R2 memerlukan deployment baru.

Jalankan workflow pertama kali setelah direktori VPS berisi clone branch
`main`, `.env` valid, domain/Caddy sudah disiapkan, dan proses dapat terhubung
ke database. User deployment harus memiliki Git, Node.js 24, npm, PM2, dan
akses tulis ke checkout serta `~/.pm2`. Setelah aplikasi berjalan pertama kali,
konfigurasi PM2 startup sebagai user yang sama supaya proses pulih saat VPS
reboot. Jalankan `pm2 startup systemd` sebagai user aplikasi, lalu ikuti
perintah `sudo` yang dicetak PM2. Deployment memperbarui database melalui
migrasi, jadi backup database sebelum rilis yang mengubah schema.

### Domain dan Caddy (sekali saja)

Setelah repository di-clone ke VPS, arahkan DNS record untuk
`sipantaukng.dpdns.org` ke IP publik VPS (`163.52.135.175`) dan pastikan port
80 serta 443 terbuka pada firewall VPS/provider. Untuk penerbitan sertifikat
awal, gunakan DNS-only di Cloudflare sampai HTTPS Caddy berhasil. Setelah itu,
Cloudflare proxy bisa diaktifkan dengan mode SSL/TLS **Full (strict)**.

Jalankan konfigurasi Caddy satu kali dari folder repository di VPS:

```bash
cd /home/dinas/kp
sudo install -o root -g root -m 0755 scripts/configure-vps-domain.sh /usr/local/sbin/kp-configure-vps-domain
sudo /usr/local/sbin/kp-configure-vps-domain
```

Script root-owned itu menambahkan site Caddy untuk domain tersebut,
memvalidasi konfigurasi, lalu me-reload layanan Caddy tanpa reboot VPS.
Workflow deploy tidak memerlukan root/sudo. Pastikan
`APP_ORIGIN=https://sipantaukng.dpdns.org` di `.env`.

## Persiapan VPS Ubuntu 22.04 dengan MySQL lokal dan Caddy

Script `scripts/setup-vps-ubuntu.sh` memasang Node.js 24, npm, Git, PM2,
MySQL Server, dan Caddy. Jalankan dari root repository di VPS Ubuntu 22.04:

```bash
sudo bash scripts/setup-vps-ubuntu.sh
```

Script membuat database `kp_db` dan user `kp_app` yang hanya dapat terhubung
dari VPS. Password acak disimpan dengan permission `0600` di
`/root/kp-vps-credentials.env`; salin nilainya secara aman ke environment
aplikasi. Script setup ini tidak memindahkan data dari TiDB Cloud atau
Cloudflare R2, dan tidak mengatur DNS.

Setelah repository aplikasi tersedia di VPS, buat dan isi environment production:

```bash
cd /home/dinas/kp
cp .env.example .env
nano .env
chmod 600 .env
```

Isi `DATABASE_HOST=127.0.0.1`, port/user/password/database MySQL lokal,
`JWT_SECRET` baru yang acak (minimal 32 karakter), `APP_ORIGIN`,
`STORAGE_PROVIDER=r2`, dan kredensial R2. Jangan simpan `.env` di GitHub.
Deploy pertama dijalankan oleh workflow setelah clone dan `.env` siap.
Konfigurasikan domain dengan langkah sekali jalan di atas. Izinkan port 80 dan
443 pada firewall VPS/provider, dan jangan membuka port MySQL 3306 ke internet.

Database lokal yang dibuat script masih kosong. Jika ingin mempertahankan data
production dari TiDB Cloud, ekspor dan impor data secara terpisah sebelum
mengarahkan aplikasi ke MySQL lokal. Untuk database baru yang kosong, terapkan
migrasi dengan `npx prisma migrate deploy`; jangan jalankan seed production
tanpa meninjau isi seed terlebih dahulu.

Setelah migrasi dan dependency terpasang, buat akun admin awal secara
interaktif dari root repository:

```bash
bash scripts/create-admin.sh
```

Masukkan nama, email, dan password saat diminta. Password tidak ditampilkan,
di-hash dengan mekanisme autentikasi aplikasi sebelum disimpan, dan tidak
dicetak ke log. Script hanya membuat akun baru, menolak email yang sudah
terdaftar, dan tidak memakai akun demo dari seed.

### Reset program dan isi data uji laporan

Script ini menghapus **semua program** beserta progres, biaya, riwayat,
penugasan, saran, tautan survey, dan audit log program, lalu membuat 20 program
uji berdasarkan 20 kecamatan dan desa yang sudah tersimpan di tabel referensi
VPS. Statusnya 7 belum dikerjakan, 7 sedang dikerjakan, dan 6 selesai.
Penghapusan program akan melepas hubungan `programId` pada survey, tetapi tidak
menghapus survey, akun, atau master wilayah. Ini bukan reset seluruh database.

Data yang dibuat tetap merupakan data uji, bukan catatan kegiatan resmi. Nama
program memuat `UJI LAPORAN` agar tidak dikira data riil. Pastikan database
sudah di-backup, `.env` menunjuk ke target yang benar, serta ada akun ADMIN,
OPERATOR, dan minimal 20 kecamatan yang masing-masing memiliki desa.
Pertama jalankan dry-run untuk melihat nama lokasi dan database target:

```bash
cd /home/dinas/kp
npx tsx scripts/reset-and-seed-report-data.ts --dry-run
```

Jika tujuan Anda hanya mengosongkan data program tanpa membuat data uji, gunakan
mode reset-only. Mode ini tidak membutuhkan master wilayah:

```bash
npx tsx scripts/reset-and-seed-report-data.ts --reset-only --dry-run
RESET_PROGRAM_DATA=true npx tsx scripts/reset-and-seed-report-data.ts --reset-only --confirm-reset-programs
```

Jika daftar lokasi dan database sudah benar, jalankan perintah reset berikut.
Ini tidak bisa dibatalkan setelah selesai. Jika pengisian gagal setelah reset,
program lama sudah terhapus dan sebagian data uji mungkin sudah dibuat; pulihkan
dari backup atau jalankan ulang setelah penyebab kegagalan diperbaiki:

```bash
RESET_PROGRAM_DATA=true npx tsx scripts/reset-and-seed-report-data.ts --confirm-reset-programs
```

Jalankan setelah perubahan script sudah ter-deploy ke VPS. Perintah memakai
`DATABASE_*` dari `.env` VPS. Jangan gunakan `scripts/cleanup-db.ts` untuk
reset ini karena script tersebut menghapus akun dan tabel referensi juga.
Seed utama `npm run db:seed` berbeda dan hanya untuk akun development.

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
