# Hasil perbaikan SIPANTAU WASKIM

**23 Desember 2026 · 23 temuan ditangani dan diuji lokal**

Nomor di bawah mengikuti [audit pada commit 1fcdd24](AUDIT_LOGIKA_2026-12-23.md). Perubahan meliputi aplikasi, API, satu migrasi Prisma, dokumentasi OpenAPI, dan tes regresi. Belum ada perubahan pada VPS atau data produksi.

## Hasil per alur

| Temuan | Perubahan | Hasil pemeriksaan |
| --- | --- | --- |
| 01 | Progres menyimpan ID operasi per kegiatan dan pelapor. Form mempertahankan identitas dan bukti saat respons hilang. Penyegaran daftar dipisahkan dari penyimpanan. | Dua POST serentak merujuk riwayat yang sama. Putus koneksi setelah POST lalu coba lagi hanya menambah 0,1 sekali. GET 503 setelah penyimpanan berikutnya tetap menampilkan total 0,3. |
| 02 | Penyelesaian memakai berkas unggahan terverifikasi. Riwayat menyimpan kunci dan nama setiap foto dalam transaksi yang sama. | Dua foto muncul setelah halaman dimuat ulang. Isi kedua unduhan sama persis dengan berkas asli. |
| 03, 20 | Form master memakai UUID ASCII dan memeriksa kode serta operator pada hasil pembuatan. Kemiripan nama atau lokasi tidak menggabungkan kegiatan. | Tiga POST dari Chromium, termasuk satu retry setelah respons terputus, menghasilkan dua kegiatan dengan dua penugasan berbeda. Nama bertanda pisah, tanda kutip tipografis dan aksara non-Latin tersimpan utuh. |
| 04 | Draf boleh belum lengkap. Saat diajukan, disetujui, dan dikonversi, ukuran atau jumlah harus positif sesuai satuan. | Survei kosong ditolak. Survei lama yang terlanjur disetujui tanpa ukuran berhasil dikembalikan untuk revisi, diperbaiki, dan disetujui ulang dengan hasil 40 m². Riwayat menyimpan alasan koreksi. |
| 05 | Keputusan Admin mencocokkan versi yang ditinjau dengan data terbaru setelah baris dikunci. Perubahan foto dan relasi juga memperbarui versi. | Saat Operator mengubah desa ketika dialog konfirmasi terbuka, server menolak keputusan dengan HTTP 409. Admin dapat meninjau data baru lalu mengonfirmasi ulang. |
| 06, 07 | Pengajuan menunggu relasi dan foto pilihan selesai. Daftar asosiasi Operator hanya memuat kegiatan yang dikelolanya. Berkas sementara dibersihkan saat pindah atau membuang isian. | Simulasi kegagalan asosiasi dan unggahan menyisakan draf. Percobaan ulang menghasilkan satu relasi, satu foto dan satu pengajuan. Foto yang dibuang tidak terbawa ke survei lain. |
| 08, 23 | Kegagalan GPS mempertahankan koordinat manual dan menampilkan alasan. Survei memakai daftar kecamatan yang sama dengan master. | Chromium menguji penolakan izin dan pilihan Karangkancana. Tes formulir mencakup perangkat tanpa geolokasi dan waktu tunggu habis. |
| 09, 21 | Grafik, tabel dan Excel pimpinan menyaring tahun sebelum agregasi. Daftar dan panel capaian publik memakai pilihan tahun yang sama. | Data uji tahun 2025 menghasilkan 100%, tahun 2026 menghasilkan 0%. Tahun lain yang tersedia dapat dipilih sebelum panel publik tampil. |
| 10, 22 | Volume dikelompokkan berdasarkan satuan. Kilometer dikonversi ke meter untuk agregasi panjang. | Data 2 km selesai dan 200 m belum dikerjakan menghasilkan 2.000 dari 2.200 m atau 90,9%. API memisahkan meter, m², Paket dan Unit. |
| 11 | Form mengirim nilai kosong secara eksplisit untuk menghapus data opsional. Dimensi yang tidak berlaku dibersihkan saat satuan berubah. | Pembacaan ulang mengonfirmasi penghapusan kolom opsional. Peralihan m³ ke m² tidak menyisakan tinggi lama. |
| 12 | Form, server dan tampilan mengikuti presisi tiga desimal pada volume. | Tambahan 0,1 dan 0,2 diterima untuk target 0,3 ha. Total 0,301 ditolak. |
| 13, 14 | Tanggal kalender diperiksa sebelum ditulis. Pembuatan, pembaruan, dan upsert kegiatan memakai konversi tanggal yang sama. | Tanggal 31 Februari dan rentang terbalik ditolak. Tanggal kabisat yang sah diterima. POST survei tanpa tanggal menghasilkan 400. |
| 15, 16 | Server memeriksa tanggal mulai dalam zona waktu Jakarta dan mempertahankan tanggal target selesai. Waktu aktual masuk riwayat. | Progres bertanggal sebelum mulai dan penyelesaian sebelum mulai ditolak. Laporan persiapan bernilai nol dengan pilihan Belum Dikerjakan mempertahankan status program dan riwayat. |
| 17, 18 | Operator dapat mengajukan biaya dengan bukti opsional. Admin membuka antrean melalui Data Kegiatan → Verifikasi Biaya. PDF hanya merinci biaya terverifikasi. | Pengajuan Rp10.000 menghasilkan satu transaksi. Admin membuka nota sebelum dan sesudah persetujuan. Antrean kosong setelah keputusan. Pengujian PDF mengecualikan biaya ditolak dan tertunda. |
| 19 | Pengiriman arahan memeriksa pengelola aktif saat transaksi. Server mengambil nama penerima dari data penugasan. | Sebelum klaim, pengiriman ditolak. Setelah klaim, ID penerima lama ditolak dan pesan untuk pengelola saat ini masuk dalam daftar Operator. |

## Penerapan dan kompatibilitas

- Terapkan [migrasi ProgramProgress](../prisma/migrations/20261223093000_progress_operation_id/migration.sql) melalui `npx prisma migrate deploy` sebelum menjalankan aplikasi versi baru. `npm run build` sudah menjalankan pembuatan klien Prisma. [Skrip deploy VPS](../scripts/deploy-vps.sh) sudah menjalankan build dan migrasi sebelum restart.
- Klien API verifikasi dan review survei harus mengirim `expectedUpdatedAt` persis seperti `updatedAt` yang dilihat peninjau. Jika menerima `SURVEY_CHANGED`, baca ulang dan tinjau data sebelum membuat keputusan baru.
- Klien laporan membaca `data.byUnit` untuk target dan realisasi. Hanya pagu dan penggunaan yang dijumlahkan di `data.totals._sum`. Capaian bulanan dan triwulanan tetap berupa estimasi proporsional dari angka tahunan.
- Kirim ulang progres dengan `Idempotency-Key` dan isi yang sama. Gunakan ID baru untuk laporan baru. Penyelesaian dengan foto dapat diulang memakai `storageKey` yang sama. Bukti unggahan memerlukan penyedia penyimpanan yang mendukung URL unggah, pemeriksaan metadata dan unduhan privat.
- Perlindungan pengulangan untuk biaya memakai penyimpanan kunci dalam memori proses. Setelah server dimulai ulang atau berganti proses, periksa daftar biaya sebelum mengirim kembali transaksi yang belum terkonfirmasi.
- Data historis tetap utuh. Foto yang tidak pernah terunggah, progres ganda lama, target tanggal yang sebelumnya tertimpa, dan arahan tanpa penerima perlu diperiksa menggunakan catatan sumber. Untuk survei lama yang disetujui tanpa ukuran dan belum terkait konversi, Admin dapat memilih **Minta Perbaikan Ukuran** dan mengisi alasan.
- Aturan yang sudah berlaku tetap dipertahankan. Progres menambah realisasi saat dilaporkan, dan penyelesaian menetapkan penggunaan sebesar pagu. Rincian biaya terverifikasi dapat berbeda dari angka tersebut setelah penyelesaian.

## Bukti verifikasi

Pengujian menggunakan Node.js 24, MariaDB lokal terisolasi, data buatan, Chromium, dan emulator penyimpanan objek. Integrasi unggah mengarahkan endpoint penyimpanan pada salinan uji ke emulator lokal. Koneksi ke R2 produksi dan pengujian beban di VPS tidak dilakukan.

| Pemeriksaan | Hasil |
| --- | --- |
| `npm test` | 685 tes lulus dalam 57 berkas, bertambah 99 tes dari hasil audit. |
| `npm run lint -- --max-warnings=0` dan `tsc --noEmit --incremental false` | Lulus. |
| `npm run build` | Lulus, 27 dari 27 halaman statis dibuat. |
| `prisma validate`, `migrate deploy`, `migrate status` dan `migrate diff` | Sebelas migrasi berhasil pada basis data kosong. Penerapan migrasi ke-11 pada skema lama mempertahankan tiga baris progres dengan total 0,300 dan empat riwayat. Kedua skema sesuai. |
| `npm run openapi:generate` dan `git diff --check` | Pembuatan ulang tipe identik dan pemeriksaan diff lulus. |

Tes otomatis tersimpan di [tests](../tests). Pemeriksaan integrasi browser dan MariaDB dijalankan terpisah dari 685 tes tersebut.
