# Audit logika SIPANTAU WASKIM

**23 Desember 2026 · Commit `1fcdd24` · 23 temuan**

Laporan ini mencatat kondisi sebelum perbaikan. Baca [hasil perbaikan dan pengujian ulang](PERBAIKAN_LOGIKA_2026-12-23.md) untuk status terbaru setiap temuan.

Risiko terbesar ada pada pencatatan progres, bukti lapangan, persetujuan survei, dan angka yang dilaporkan kepada pimpinan. Sepuluh temuan berprioritas tinggi dapat mengubah data, menghilangkan bukti, mengunci pekerjaan, atau menghasilkan laporan keliru. Tiga belas temuan lain mencakup kesalahan API, alur yang terputus, dan ketidaksesuaian tampilan.

## Hasil pemeriksaan

| Pemeriksaan | Hasil |
| --- | --- |
| Node.js 24.24.0, dependensi lokal proyek | Mengikuti versi utama di `.node-version` dan CI. Host memakai Node 26. Dependensi disalin dari instalasi lokal, tanpa `npm ci` baru. |
| `npm run lint -- --max-warnings=0` dan `tsc --noEmit --incremental false` | Lulus tanpa peringatan lint atau galat tipe. |
| `npm test` | 586 tes lulus di 51 berkas. |
| Prisma 7.10.1 dan MariaDB 13.1.2 lokal | Validasi dan pembuatan klien lulus. Sepuluh migrasi berhasil pada basis data kosong. `migrate diff` tidak menemukan perbedaan terhadap skema. |
| `npm run build` dan `npm run openapi:generate` | Build produksi lulus, 27/27 halaman statis. Hasil pembuatan ulang tipe OpenAPI identik dengan berkas tersimpan. |
| Chromium dan API lokal | Alur Admin, Operator, Pimpinan, halaman publik dan unduhan Excel diperiksa dengan data buatan. |

Semua pengujian berjalan pada salinan sementara. Basis data proyek, VPS, dan R2 asli tidak dipakai. Untuk simulasi unggah progres, penyedia penyimpanan tiruan di salinan uji diberi dukungan URL unggah dan metadata berkas. Chromium menyimulasikan penerimaan berkas dan satu kegagalan GET. Penulisan progres dan riwayat memakai API aplikasi dan MariaDB. Hasil build dan tes di atas diambil sebelum penyesuaian penyedia tiruan. Audit ini mencakup fungsi dan logika data, tanpa pengukuran beban produksi.

## Prioritas tinggi

### 01 · Mengulangi penyimpanan dapat menggandakan progres

**Chromium dan MariaDB, dengan gangguan jaringan tersimulasi.** Pada target 100, simpan tambahan 20 dengan satu foto. POST mengembalikan 201. Buat satu GET daftar sesudahnya gagal dengan 503. Form melaporkan kegagalan dan mempertahankan isian. Saat disimpan lagi, realisasi menjadi **40** dan database memuat dua riwayat bernilai 20. Pembersihan draf setelah kegagalan pertama menghapus nol baris karena foto sudah masuk laporan.

**Perbaikan.** Pisahkan keberhasilan POST dari pemuatan ulang. Setelah POST berhasil, tampilkan hasil tersimpan dan tawarkan muat ulang daftar. Pertahankan satu ID operasi untuk percobaan ulang yang sama, termasuk jika respons POST hilang. Uji bahwa hanya satu riwayat tercatat dan kiriman baru yang disengaja tetap bisa masuk.

Sumber — `app/hooks/useAppState.ts:628–682`, `modules/programs/program.client.ts:143–148`, `modules/programs/program-progress.service.ts:42–52`.

### 02 · Foto baru saat penyelesaian kegiatan hilang

**Chromium dan MariaDB.** Buka ulang kegiatan yang sudah mencapai target, pilih satu foto baru dan klik **Tandai Selesai**. Satu-satunya POST mengirim `{"foto":true}`. Status terkunci sebagai selesai dan riwayat menyimpan `foto=true` dengan `storageKey=null`. Unduhan foto penyelesaian mendapat 404 `HISTORY_PHOTO_NOT_FOUND`. Foto progres lama tetap terpisah.

**Perbaikan.** Unggah berkas dan simpan referensi yang sudah diverifikasi bersama transaksi penyelesaian. Jika kebijakannya memakai foto progres terakhir, tampilkan bukti tersebut dan tautkan secara eksplisit. Uji unduhan setelah membuka ulang kegiatan dan pastikan kegagalan unggah tidak mengunci kegiatan.

Sumber — `app/components/views/ScheduleView.tsx:241–254`, `app/hooks/useAppState.ts:686–689`, `modules/programs/program.actions.ts:267–279`, `modules/programs/program-history.service.ts:43–50`.

### 03 · Master dan penugasan kedua dapat hilang meski muncul pesan sukses

**API dan MariaDB, dilanjutkan pemeriksaan UI.** Admin membuat dua kegiatan dalam lima menit dengan nama, kategori, lokasi, periode, satuan, target, dan pagu sama. Kode serta operator berbeda. Kedua respons HTTP 201. Respons kedua berisi `created=false`, kode pertama dan operator pertama. UI mengabaikan hasil itu lalu memberi pesan penugasan berhasil. Tipe respons klien juga mengharapkan program langsung, sementara server mengembalikan `{program, created}`.

**Perbaikan.** Gunakan identitas operasi untuk membedakan retry dari kegiatan baru. Jika aturan produk melarang kegiatan serupa, kembalikan konflik yang jelas dan tunjukkan kegiatan lama. Uji dua kode berbeda, dua operator berbeda, serta pengulangan operasi yang sama.

Sumber — `modules/programs/program.repository.ts:108–114`, `modules/programs/program.service.ts:89–102`, `app/api/programs/route.ts:41`, `modules/programs/program.client.ts:31–34`, `app/hooks/useAppState.ts:409–430`.

### 04 · Survei tanpa ukuran bisa disetujui lalu terkunci sebelum konversi

**Chromium, API dan MariaDB.** Isi identitas, desa dan temuan. Biarkan satuan bawaan m², panjang dan lebar kosong, lalu pilih **Simpan dan Ajukan**. Server menyimpan `SELESAI_SURVEY` dengan dua dimensi kosong. Verifikasi berhasil. Konversi dengan target bawaan 1 ditolak 400 karena dimensi wajib. Koreksi sesudah persetujuan ditolak 409 `SURVEY_LOCKED`. Kontrol 20 × 2 berhasil dikonversi dengan target 40 m².

**Perbaikan.** Biarkan draf menyimpan data parsial. Terapkan aturan satuan dan dimensi yang sama sebelum menyetujui survei untuk konversi. Hindari mengasumsikan jumlah 1. Untuk survei yang terlanjur terkunci, sediakan koreksi yang menyimpan riwayat keputusan. Jika survei tanpa ukuran memang boleh disetujui, bedakan kelayakan persetujuan dari kelayakan konversi.

Sumber — `app/components/views/survey/useSurveyForm.ts:38–46` dan `:184–198`, `app/components/views/admin-survey/useAdminSurveyForm.ts:146`, `modules/surveys/survey-review.repository.ts:25–40`, `modules/surveys/survey.service.ts:74–76` dan `:159–176`, `modules/programs/program-mutation.guard.ts:104–115`.

### 05 · Admin dapat menyetujui versi yang belum dibaca

**Dua pengguna lewat API dan MariaDB.** Admin membaca survei Desa A. Operator mengubahnya menjadi Desa B saat masih menunggu verifikasi. Admin mengirim keputusan dari tampilan lama. Hasilnya Desa B berstatus `DIVERIFIKASI`. Nilai `updatedAt` berubah, sedangkan `submittedAt` tetap. Kunci transaksi mencegah dua keputusan bersamaan, tetapi tidak mendeteksi perubahan sejak layar dibuka.

**Perbaikan.** Kirim versi yang dilihat Admin, cocokkan setelah mengunci baris, dan minta peninjauan ulang bila berbeda. Alternatif kebijakan adalah mengunci edit sejak pengajuan hingga keputusan. Uji perubahan isi dengan status yang sama, termasuk saat dialog konfirmasi sudah terbuka.

Sumber — `app/components/views/survey/SurveyListSection.tsx:194–196`, `modules/surveys/survey.service.ts:89–101`, `modules/surveys/survey.client.ts:73–77`, `modules/surveys/survey-review.repository.ts:19–40`.

### 06 · Survei masuk antrean meski asosiasi gagal dan bukti belum diunggah

**Chromium dan API.** Pilihan asosiasi memuat kegiatan yang belum ditugaskan. Saat operator memilihnya dan menyertakan foto, penyimpanan survei dilakukan lebih dulu. Penambahan relasi ditolak 403 karena operator belum menjadi pengelola. Langkah unggah tidak tercapai. Admin sudah bisa membaca `SELESAI_SURVEY` dengan `foto=true`, URL kosong dan nol relasi. Gangguan unggah juga dapat meninggalkan pengajuan parsial.

**Perbaikan.** Batasi pilihan ke kegiatan yang dapat dikaitkan. Simpan sebagai draf hingga relasi dan lampiran pilihan berhasil disimpan. Turunkan indikator foto dari bukti yang ada. Uji kegagalan di setiap tahap dan pastikan retry memakai survei yang sama.

Sumber — `modules/programs/program.repository.ts:17–24`, `app/components/views/survey/sections/SurveyFormSection1.tsx:59–71`, `app/hooks/useAppState.ts:179–224`, `modules/surveys/survey-program-link.service.ts:38–45`.

### 07 · Foto yang dibuang terbawa ke survei lain

**Chromium.** Pilih `bukti-A.png` pada formulir baru. Buka daftar, konfirmasi **Buang Perubahan**, lalu edit survei B yang belum memiliki foto. Pratinjau A tetap muncul. Menyimpan B mengirim `foto=true` dan permintaan URL unggah untuk `bukti-A.png` dengan ID B. Uji berhenti pada permintaan unggah ke penyimpanan tiruan.

**Perbaikan.** Bersihkan berkas, identitas draf dan pratinjau saat membuang perubahan atau berpindah survei. Uji bahwa B tidak mengirim permintaan unggah sampai pengguna memilih foto untuk B.

Sumber — `app/components/views/SurveyView.tsx:101` dan `:183`, `app/components/views/survey/useSurveyForm.ts:153–181`, `app/hooks/useAppState.ts:212`.

### 08 · Saat GPS gagal, formulir mengganti lokasi dengan koordinat tetap

**Chromium dengan izin lokasi ditolak.** Tombol lokasi mengganti koordinat manual menjadi `-6.9745, 108.4912` tanpa peringatan. Ketika perangkat tidak mendukung geolokasi, kode memakai titik tetap lain. Nilai tersebut ikut masuk ke data survei.

**Perbaikan.** Pertahankan nilai lama atau biarkan kosong. Beri pesan yang membedakan izin ditolak, waktu habis, dan dukungan perangkat. Uji ketiganya dengan serta tanpa koordinat manual.

Sumber — `app/components/views/survey/useSurveyForm.ts:83–101` dan `:226`.

### 09 · Pilihan tahun mengubah judul laporan pimpinan tanpa menyaring data

**Chromium dan pembacaan ulang Excel.** Untuk satu kategori dan satuan yang sama, masukkan kegiatan 2025 sebesar 100/100 dan 2026 sebesar 0/100. Panel menampilkan **100/200 atau 50%** untuk kedua tahun. Lembar Excel berjudul Tahun 2025 juga memuat target 200 dan realisasi 100. Hasil yang sesuai adalah 100% pada 2025 dan 0% pada 2026.

**Perbaikan.** Saring menurut tahun sebelum pengelompokan. Pakai kumpulan data yang sama untuk grafik, tabel, dan Excel. Uji pergantian tahun dan tahun tanpa data. Mode bulanan dan triwulan saat ini membagi nilai secara proporsional, sehingga perlu tetap dilabeli sebagai estimasi bila kebijakan tersebut dipertahankan.

Sumber — `app/components/views/DashboardView.tsx:222–223`, `app/components/PimpinanAchievementSection.tsx:85–110`, `:180–188` dan `:209–240`.

### 10 · Kilometer dihitung sebagai meter tanpa konversi nilai

**Chromium dan Excel.** Uji dua kegiatan dalam kategori sama. Kegiatan 2 km selesai, sedangkan 200 m belum dikerjakan. Tabel dan Excel menampilkan 2/202 m atau **1,0%**. Jika memakai meter, angka yang tepat **2.000/2.200 m atau 90,9%**. Formatter juga menampilkan `quantity(2, "km")` sebagai `2 m'`. Jalur satuan bebas mengizinkan nilai km.

**Perbaikan.** Pertahankan km dan m sebagai kelompok terpisah, atau konversi target, realisasi, dan sisa ke satuan yang sama sebelum agregasi. Uji tabel, grafik dan ekspor dengan kedua satuan.

Sumber — `app/components/ui/VolumeFields.tsx:90–109`, `app/utils/helpers.ts:33–47` dan `:69–77`, `app/components/PimpinanAchievementSection.tsx:99–109`.

## Prioritas menengah

### 11 · Kolom yang dikosongkan tetap berisi data lama

**Chromium dan MariaDB.** Edit draf yang memiliki koordinat dan estimasi Rp15.000.000. Kosongkan keduanya dan simpan. PATCH menghilangkan dua properti itu saat mengubah `undefined` menjadi JSON. Pembacaan ulang masih mengembalikan koordinat lama dan Rp15.000.000. Pola yang sama berlaku pada dimensi dan beberapa kolom teks opsional.

**Perbaikan.** Bedakan kolom yang tidak diubah dari kolom yang sengaja dihapus. Kirim `null` untuk penghapusan dan izinkan nilai tersebut pada kolom opsional yang sesuai. Uji edit, simpan dan buka ulang, termasuk setelah beralih dari m³ ke m².

Sumber — `app/components/views/survey/useSurveyForm.ts:226–238`, `lib/api/client.ts:161`, `modules/surveys/survey.schema.ts:43–53`.

### 12 · Form menolak penjumlahan desimal yang valid

**Chromium dan API.** Pada target 0,3 ha dengan realisasi 0,1 ha, form menolak tambahan 0,2 ha sebagai melebihi target. Perbandingan langsung memakai hasil `0.30000000000000004`. API menerima tambahan yang sama dengan HTTP 201 dan menyimpan 0,3. Masalah tampilan terkait juga muncul saat `quantity(0.001, "ha")` menampilkan `0 ha`.

**Perbaikan.** Gunakan aturan pembulatan tiga desimal yang sama untuk input, penjumlahan, perbandingan dan tampilan. Uji batas tepat 0,3 serta nilai berlebih 0,301.

Sumber — `app/components/views/ScheduleView.tsx:214`, `modules/programs/program.actions.ts:61–67`, `app/utils/helpers.ts:13–22`, `prisma/schema.prisma:209–213`.

### 13 · Tanggal survei hilang menghasilkan 500 dan tanggal mustahil bergeser

**API dan MariaDB.** POST survei dengan isian lain valid tetapi tanpa `tanggal` menghasilkan HTTP 500. Parser mengizinkan nilai absen dan meneruskannya ke `new Date(undefined)`. Dalam percobaan lain, `2026-02-31` diterima dengan HTTP 201 dan tersimpan sebagai **3 Maret 2026**. Form normal biasanya mengisi tanggal sehingga dampak utama ada pada konsumen API.

**Perbaikan.** Wajibkan tanggal saat membuat survei, periksa validitas hari kalender secara ketat dan kembalikan 400 untuk input keliru. PATCH yang tidak menyentuh tanggal harus tetap berhasil.

Sumber — `modules/surveys/survey.schema.ts:33–36` dan `:75–79`, `modules/surveys/survey.repository.ts:68`, `lib/openapi.ts:205–210`.

### 14 · POST dan PUT program gagal menerima tanggal yang diterima PATCH

**API dan MariaDB.** Kirim `tanggalMulai=2027-01-01` dan `tanggalSelesai=2027-12-31` dalam JSON program. POST dan PUT untuk kode baru lolos validasi awal lalu menghasilkan HTTP 500. Prisma menerima string tanggal tanpa jam untuk kolom DateTime. Pembuatan tanpa tanggal diikuti PATCH berisi tanggal yang sama menghasilkan HTTP 200. Form jadwal menggunakan PATCH.

**Perbaikan.** Satukan pengubahan tanggal menjadi objek Date dan aturan validasi untuk create, upsert dan update. Bila suatu operasi tidak menerima tanggal, tolak dengan pesan 400 yang jelas. Uji nilai kosong, tanggal sah dan urutan terbalik.

Sumber — `modules/programs/program.schema.ts:12–23`, `modules/programs/program.repository.ts:104–116`, `:146–158` dan `:222–223`.

### 15 · Kegiatan dapat selesai sebelum tanggal mulai

**API dan MariaDB.** Tetapkan jadwal 1 Januari sampai 31 Desember 2027 lewat PATCH. Catat progres penuh lalu selesaikan pada 23 Desember 2026. Server menerima keduanya dan mengganti tanggal selesai dengan 23 Desember 2026. Tanggal mulai tetap 1 Januari 2027 dan program sudah terkunci.

**Perbaikan.** Pertahankan tanggal target selesai secara terpisah dari waktu penyelesaian aktual. Periksa urutan waktu setelah mengunci program. Jika pekerjaan dipercepat, sediakan koreksi jadwal yang tercatat sebelum penyelesaian.

Sumber — `modules/programs/program-mutation.guard.ts:86–89`, `modules/programs/program.actions.ts:244–289`, `app/components/modals/ScheduleModal.tsx:327–334`.

### 16 · Laporan nol mengubah status menjadi sedang dikerjakan

**API dan MariaDB.** Pada kegiatan baru dengan operator dan target positif, kirim nilai 0 berstatus `BELUM_DIKERJAKAN`. Riwayat mempertahankan status tersebut, sementara program berubah menjadi `SEDANG_DIKERJAKAN`. Jumlah aktif di `/api/public/summary` naik dari 6 ke 7 dalam data uji. Daftar proyek publik memiliki syarat dokumentasi tersendiri.

**Perbaikan.** Tentukan satu aturan transisi untuk histori dan program. Bila laporan persiapan bernilai nol sah, pertahankan status pilihan yang konsisten. Jika laporan harus menunjukkan pekerjaan dimulai, batasi kombinasi di form dan API.

Sumber — `app/components/views/ScheduleView.tsx:158–166`, `modules/programs/program.actions.ts:101` dan `:168–172`, `modules/programs/program.repository.ts:62–68`.

### 17 · Biaya menunggu verifikasi dapat menghalangi penyelesaian dari UI

**API dan penelusuran navigasi.** Pada target tercapai, buat biaya lewat API. Penyelesaian ditolak 409 `PENDING_COSTS`. Setelah Admin menyetujui biaya lewat API, penyelesaian berhasil. Panel verifikasi mensyaratkan Admin tetapi jalur ke halaman tersebut di Data Kegiatan dan Profil hanya tersedia untuk Operator. Prop pembuka modal biaya juga tidak dipanggil di halaman jadwal.

**Perbaikan.** Jika biaya tetap dikelola dari aplikasi, beri Admin jalur untuk menyelesaikan antrean. Jika biaya dikelola di luar UI, tampilkan prosedur penyelesaian dan penanggung jawabnya saat ada transaksi tertunda. Pertahankan pemeriksaan biaya tertunda di server.

Sumber — `app/components/views/ProgramsView.tsx:272–277` dan `:337–357`, `app/components/views/ProfileView.tsx:293–298`, `app/components/views/ScheduleView.tsx:43–73` dan `:379–387`, `modules/programs/program.actions.ts:259–264`.

### 18 · PDF detail menyajikan biaya diajukan dan ditolak sebagai penggunaan

**Ekspor PDF dengan data buatan.** Biaya disetujui Rp10.000, ditolak Rp20.000 dan diajukan Rp30.000 tercetak di tabel yang sama tanpa status. Pembaca melihat rincian Rp60.000 di bagian Riwayat Penggunaan Biaya, sementara ringkasan menunjukkan Rp10.000.

**Perbaikan.** Batasi tabel penggunaan ke biaya terverifikasi atau tambahkan status dan pisahkan subtotal. Uji isi PDF, termasuk saat belum ada biaya yang disetujui.

Sumber — `modules/programs/program.repository.ts:44–49`, `app/utils/activity-export.ts:119–129`.

### 19 · Arahan untuk kegiatan tanpa pengelola tidak diterima setelah klaim

**API dan MariaDB.** Pimpinan mengirim arahan ke kegiatan belum ditugaskan. Respons 201 memuat `operatorId=null`. Setelah klaim sukses, kegiatan memiliki operator tetapi penerima arahan tetap kosong. Arahan tidak muncul pada daftar operator tersebut. Pesan sukses UI memberi kesan arahan sudah tersampaikan.

**Perbaikan.** Tunda pengiriman sampai ada penerima, atau tampilkan status menunggu penerima dan hubungkan saat penugasan pertama. Tetapkan kebijakan untuk alih tugas secara terpisah agar penerima historis tidak berubah tanpa jejak.

Sumber — `app/components/views/dashboard/useDashboard.ts:165–181`, `modules/advice/advice.service.ts:42–57`, `app/api/advice/route.ts:36`, `modules/advice/advice.repository.ts:23–27`.

### 20 · Tanda baca pada nama kegiatan dapat menggagalkan penyimpanan

**Chromium.** Admin memasukkan `Ruas A – B` dengan tanda pisah panjang. UI menampilkan kegagalan sebelum ada POST. Mengganti karakter tersebut dengan tanda hubung biasa pada `Ruas A - B` membuat POST terkirim dan berhasil. Nama bebas disisipkan ke header `Idempotency-Key` yang tidak menerima karakter itu.

**Perbaikan.** Gunakan UUID ASCII yang stabil selama satu operasi. Simpan nama lengkap dalam isi JSON. Uji tanda pisah, tanda kutip tipografis dan karakter non-Latin tanpa mengubah nama yang diketik.

Sumber — `app/hooks/useAppState.ts:409–411`, `lib/api/client.ts:265–269`.

### 21 · Filter tahun publik saling meniadakan

**Chromium.** Saat tahun peramban 2026, pilih 2025 di daftar proyek publik. Data 2025 tersedia tetapi panel capaian menampilkan pesan kosong. Halaman sudah menyaring 2025 lalu panel menyaring ulang dengan tahun internal 2026. Daftar tahun panel dibatasi pada 2025–2027.

**Perbaikan.** Gunakan satu pilihan tahun bersama, atau berikan data lengkap jika kedua filter memang independen. Bentuk opsi tahun dari periode yang tersedia. Uji pemilihan tahun lain sebelum panel pertama kali terlihat.

Sumber — `app/components/landing/usePublicLanding.ts:122–128`, `app/components/PublicLanding.tsx:175–177`, `app/components/PimpninAchievementSection.tsx:95–96` dan `:174–187`. Ejaan berkas publik berbeda dari panel pimpinan pada temuan 09.

### 22 · API laporan menjumlahkan target dengan satuan berbeda

**API dan MariaDB.** Pada 14 kegiatan uji periode 2026 dengan satuan ha, Unit, Paket, meter dan km, `/api/reports/summary` mengembalikan satu target 805,6 tanpa satuan. Angka tersebut tidak mempunyai arti fisik yang konsisten. Temuan ini khusus agregat API. Halaman Laporan menghitung dari daftar kegiatan sendiri.

**Perbaikan.** Kelompokkan target dan realisasi per satuan, lalu konversikan hanya satuan yang sejenis dengan faktor eksplisit. Pagu dan penggunaan tetap dapat dijumlahkan dalam rupiah. Uji campuran luas, panjang dan jumlah unit.

Sumber — `modules/reports/report.repository.ts:5–18`, `modules/reports/report.service.ts:11–22`, `app/api/reports/summary/route.ts:14–25`.

## Prioritas rendah

### 23 · Pilihan kecamatan survei tidak memuat Karangkancana

**Chromium dan perbandingan daftar.** Karangkancana ada pada daftar referensi yang dipakai master kegiatan. Form survei memakai daftar terpisah dan langsung melompat dari Kalimanggis ke Kramatmulya. Operator tidak bisa memilih Karangkancana secara manual.

**Perbaikan.** Gunakan sumber referensi yang sama untuk master dan survei. Uji kesamaan pilihan serta tampilan nilai lama ketika survei dibuka ulang.

Sumber — `app/data/initialData.ts:20–22`, `app/components/views/survey/sections/SurveyFormSection2.tsx:68–69`.

## Kontrol yang berhasil

| Skenario lokal | Hasil teramati |
| --- | --- |
| Draf lalu pengajuan | `submittedAt` awalnya kosong dan terisi ketika diajukan. |
| Dua verifikasi untuk survei yang sama secara bersamaan | Satu HTTP 200 dan satu 409. |
| Dua konversi bersamaan dengan kode berbeda untuk satu survei | Satu HTTP 201 dan satu 409. |
| Dua tambahan 60 bersamaan terhadap target 100 | Satu HTTP 201 dan satu 400. Realisasi akhir 60. |
| Dua persetujuan biaya Rp20.000 yang sama secara bersamaan | Satu HTTP 200 dan satu 409. Penggunaan bertambah Rp20.000 satu kali. |

Kontrol tersebut menguji konflik pada transaksi yang sama. Temuan 01 terjadi ketika dua kiriman berbeda sama-sama muat di bawah target. Temuan 05 terjadi di antara pembacaan Admin dan pengiriman keputusan. Keduanya membutuhkan pengujian lintas permintaan.

## Urutan tindakan yang disarankan

1. **Lindungi catatan lapangan.** Dahulukan 01, 02, 06, 07 dan 08. Uji kegagalan setelah penulisan, bukti setelah muat ulang, perpindahan draf dan GPS ditolak.
2. **Pastikan laporan dapat direkonsiliasi.** Tangani 09, 10, 12, 18, 21 dan 22. Gunakan data pembanding lintas tahun, satuan dan status biaya pada browser serta berkas unduhan.
3. **Cegah keputusan atau penugasan yang keliru.** Tangani 03, 04 dan 05. Uji dua pengguna dengan tampilan berbeda dan sertakan jalur koreksi untuk data lama.
4. **Tambah pengujian integrasi di CI.** Jalankan migrasi pada database uji kosong dan beberapa alur Chromium. Contoh tes yang sekarang mengganti React, API atau transaksi dengan tiruan ada di `tests/frontend-mufakat.test.ts` dan `tests/program-mufakat-transactions.test.ts`. Pertahankan tes unit tersebut dan tambahkan pemeriksaan hasil yang benar-benar tersimpan.

Penilaian prioritas di atas memperhitungkan dampak operasional dan kemudahan pemulihan. Frekuensi kejadian pada data produksi belum diketahui. Pencatatan realisasi saat pelaporan dan penyamaan penggunaan dengan pagu ketika selesai tercantum sebagai kebijakan di `docs/IMPLEMENTASI_MUFAKAT_DAN_AUDIT.md`. Keduanya perlu diselaraskan dengan uraian verifikasi dalam `docs/panduan-proyek.md` dan tidak dihitung sebagai galat tambahan.
