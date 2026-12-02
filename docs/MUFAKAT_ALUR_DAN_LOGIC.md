# Bahan Mufakat Alur dan Logic Aplikasi

Status: rekomendasi telah dijadikan kontrak implementasi berdasarkan permintaan pengguna untuk melanjutkan seluruh mufakat/audit. Ini bukan lembar tanda tangan formal. Hasil kode, matriks aksi, tes, dan batas deployment terbaru ada di [IMPLEMENTASI_MUFAKAT_DAN_AUDIT.md](IMPLEMENTASI_MUFAKAT_DAN_AUDIT.md).

Bagian kondisi aktual/rekomendasi di bawah mencatat audit awal `c26b781`, bukan seluruh perilaku working tree terbaru. Pengecualian rekomendasi K02: **periode ditentukan operator saat melengkapi kegiatan**. K06: Admin dapat meminta revisi atau menolak hasil survei dengan alasan jelas. Angka verifikasi lama dipertahankan sebagai riwayat, bukan hasil akhir terbaru.

## 1. Tujuan dan batas pembahasan

Dokumen ini menjelaskan keputusan produk/operasional yang diperlukan setelah pemeriksaan ulang `docs/AUDIT_ALUR_DAN_TARGET.md` terhadap kode pada commit `c26b781`.

Fokus utama: A05, A07, A09, A10, A14, A18, A20, A21, A22, A25, A26, A27, A28, A29, A32. Dokumen ini tidak mengizinkan perubahan kode aplikasi, migrasi, atau perubahan data. Rekomendasi di bawah adalah usulan, bukan aturan yang sudah disepakati.

Istilah:
- **Kondisi aktual**: perilaku yang ditemukan pada kode, bukan bukti seluruh alur sudah diuji pada server/database nyata.
- **Perlu mufakat**: pilihan mengubah hak pengguna, sumber data resmi, atau urutan pekerjaan.
- **Perbaikan teknis**: menegakkan aturan yang sudah jelas tanpa memilih aturan bisnis baru.

### Klarifikasi hasil audit ulang

Tidak semua perilaku yang disebut dalam evaluasi sebelumnya merupakan perubahan bisnis baru:
- Fallback surveyor menjadi operator konversi sudah ada sebelum commit `c26b781`. Perubahan A26 menambahkan pemeriksaan role, status aktif, dan soft-delete; bukan memperkenalkan fallback tersebut.
- Pemindahan owner ke assignment aktif lain sudah ada pada jalur **release**. A14 menerapkan kebijakan serupa pada jalur **delete**, sekaligus memperbaiki transaksi dan actor audit. Yang perlu disepakati adalah model kepemilikan keseluruhan, bukan menganggap semua mekanisme pemindahan baru dibuat.
- A21 memiliki dua isu terpisah: hak edit periode adalah keputusan bisnis; periode/kode konversi hardcoded `2026` adalah utang teknis terkait A31. Isu hardcoded tidak otomatis berarti solusi read-only pada ScheduleModal gagal.
- A22 tentang hilangnya payload dimensi non-jalan berbeda dari A17 tentang invariant dimensi/satuan di server. Ketiadaan solusi A17 tidak berarti perbaikan payload A22 belum diterapkan.
- A09 memakai limiter **IP + email**, ditambah limiter agregat IP; bukan limiter akun global yang bekerja lintas seluruh IP.

## 2. Ringkasan keputusan yang perlu disepakati

| Kode keputusan | Topik | Pertanyaan utama | Rekomendasi |
| --- | --- | --- | --- |
| K01 | Kepemilikan kegiatan | Satu kegiatan dikelola satu operator atau beberapa operator aktif? | Satu owner aktif; alih tugas eksplisit oleh Admin. |
| K02 | Periode kegiatan | Siapa menetapkan dan mengubah periode? Dari mana periode konversi berasal? | Admin memilih periode master; operator hanya membaca. --> periode di tentukan oleh operator saat melengkapi data kegiatan |
| K03 | Kategori/lokasi konversi | Harus mengikuti survei terverifikasi atau boleh dioverride? | Ikuti survei; koreksi sumber melalui alur tercatat. |
| K04 | Operator hasil konversi | Wajib dipilih, otomatis surveyor, atau boleh belum ditugaskan? | Admin mengonfirmasi operator aktif atau memilih belum ditugaskan secara eksplisit. |
| K05 | Survei terkait kegiatan | Asosiasi kegiatan sama dengan hasil konversi atau berbeda? | Pisahkan maknanya; jangan gunakan satu field untuk dua arti. |
| K06 | Review/verifikasi survei | Apakah Admin dapat menyetujui, menolak, dan meminta revisi? | Satu alur keputusan dengan guard UI/API yang sama. --> admin bisa merevisi bahkan menolak hasil survey dengan alasan yang jelas |
| K07 | Penghapusan kegiatan hasil konversi | Apakah survei boleh dikonversi kembali? | Riwayat konversi tetap; pemulihan/penggantian merupakan aksi terpisah. |
| O01 | Login dan deployment | Bagaimana membatasi serangan tanpa mengganggu pengguna satu kantor? | Limiter agregat IP dengan ambang operasional terukur dan proxy tepercaya. |

## 3. K01 — Satu atau beberapa pengelola kegiatan

Terkait: A14 dan temuan berdekatan A13.

### Kondisi aktual

Program memiliki satu `operatorPengelolaId`, tetapi dapat mempunyai beberapa assignment aktif. Ketika assignment pemilik dihapus atau dilepas, sistem mencari assignment aktif lain lalu memindahkan owner; jika tidak ada, owner dikosongkan.

Referensi:
- `modules/programs/program-assignment.repository.ts:140–180`: delete, rekalkulasi owner, audit actor asli dalam transaksi.
- `modules/programs/program-assignment.repository.ts:262–290`: perpindahan owner pada release.

### Yang perlu dimufakati

1. Apakah satu kegiatan hanya boleh memiliki satu operator yang berhak mengubah data?
2. Apakah status `DITUGASKAN` sudah memberi hak kelola, atau hak baru berlaku setelah `DITERIMA`?
3. Jika owner dilepas/dihapus, apakah kegiatan otomatis pindah atau menunggu Admin menetapkan pengganti?
4. Jika data lama memiliki beberapa assignment aktif, siapa yang menjadi owner sah?

### Rekomendasi

Pilih satu owner aktif agar pengguna tidak bingung. Admin melakukan aksi **Alihkan Penugasan** secara eksplisit. Pelepasan tanpa pengganti menjadikan kegiatan belum ditugaskan; jangan memilih pengganti secara kebetulan dari urutan database.

Jika beberapa operator memang harus mengerjakan kegiatan bersama, tentukan peran anggota dan owner terlebih dahulu. Itu perubahan model akses, bukan sekadar bugfix A14.

Contoh: A dan B sama-sama tercatat aktif. Menghapus A tidak seharusnya diam-diam menjadikan B penanggung jawab apabila B belum menerima tugas.

### Kriteria penerimaan setelah disepakati

- Owner dan assignment aktif tidak bertentangan.
- Create, claim, accept, release, delete, dan alih tugas menggunakan kebijakan yang sama.
- Dua request bersamaan tidak menghasilkan dua owner efektif.
- Audit mencatat pelaku, owner lama/baru, dan alasan alih tugas.
- Data lama yang konflik ditinjau sebelum penertiban; jangan menonaktifkan assignment massal tanpa persetujuan.

## 4. K02 — Sumber periode dan hak mengubahnya

Terkait: A21; hardcoded tahun terkait A31.

### Kondisi aktual

- ScheduleModal menampilkan periode baca-saja; operator tidak diberi izin mengubah periode melalui allowlist PATCH.
- Konversi survei masih mengirim `Januari–Desember 2026` dan kode berawalan `PKP-2026-`.

Referensi:
- `app/components/modals/ScheduleModal.tsx:345–350`.
- `modules/programs/program.service.ts:203–211`.
- `app/hooks/useAppState.ts:537–552`.

### Yang perlu dimufakati

1. Apakah periode berarti tahun anggaran, rentang pelaksanaan, atau label pelaporan?
2. Apakah periode ditetapkan Admin dan hanya dibaca operator?
3. Saat konversi survei, apakah Admin memilih periode tujuan atau mengikuti periode tertentu?
4. Apakah periode boleh dikoreksi setelah ada progres/biaya? Siapa yang menyetujui?

### Rekomendasi

Admin memilih periode master ketika membuat/mengonversi kegiatan. Operator membaca periode itu dan hanya mengisi jadwal pelaksanaan. Periode bukan otomatis sama dengan tahun tanggal survei atau tahun kalender saat tombol ditekan.

Hilangkan konstanta tahun setelah sumber periode diputuskan. Jangan menggantinya dengan tahun saat ini secara buta: kegiatan lintas tahun atau tahun anggaran berikutnya tetap harus valid.

Koreksi periode setelah transaksi harus berupa aksi Admin dengan alasan dan riwayat; tidak diam-diam mengubah laporan historis.

### Kriteria penerimaan

- Tidak ada field periode yang tampak editable tetapi diabaikan saat simpan.
- Konversi dapat membuat kegiatan pada periode selain 2026.
- Periode tampil sama setelah simpan, reload, filter, dan ekspor.
- Aturan pembentukan kode kegiatan mengikuti periode yang disepakati dan mencegah bentrok kode.

## 5. K03 — Kategori dan lokasi saat konversi

Terkait: A25.

### Kondisi aktual

Kategori, kecamatan, desa/kelurahan, dan detail lokasi di modal konversi sudah baca-saja. Service membuat kegiatan berdasarkan nilai survei sumber. Nama kegiatan masih dapat diisi terpisah.

Referensi:
- `app/components/views/admin-survey/AdminSurveyConversionModal.tsx:131–179`.
- `modules/surveys/survey.service.ts:200–230`.

### Yang perlu dimufakati

- Apakah hasil survei terverifikasi menjadi sumber resmi kategori/lokasi kegiatan?
- Jika terdapat salah ketik atau perubahan lingkup, apakah sumber survei direvisi atau Admin boleh menimpa data saat konversi?
- Jika kegiatan sudah mempunyai progres, apakah perubahan lokasi berarti koreksi administratif atau kegiatan berbeda?

### Rekomendasi

Pertahankan kategori/lokasi mengikuti survei terverifikasi. Jika salah, sediakan alur koreksi dengan alasan dan riwayat; jangan membuka kembali survei terkunci melalui PATCH biasa.

Jika bisnis membutuhkan override saat konversi, implementasikan secara eksplisit: UI dapat diedit, payload/schema/service menerima field tersebut, dan audit menyimpan nilai sumber serta hasil override. Jangan hanya membuka input frontend.

### Kriteria penerimaan

- Tidak ada perubahan sah pengguna yang hilang diam-diam.
- Sumber survei dan nilai kegiatan dapat ditelusuri.
- Data terverifikasi tidak diubah tanpa jejak dan otorisasi.

## 6. K04 — Siapa operator kegiatan hasil konversi

Terkait: A26.

### Kondisi aktual

Service memakai `input.operatorPengelolaId ?? survey.surveyorId`. Jika keduanya tidak ada, kegiatan dapat dibuat tanpa assignment. Jika ada ID, user harus OPERATOR, aktif, dan tidak terhapus.

Karena memakai `??`, input `null` belum berarti **sengaja tanpa operator** jika survei masih mempunyai surveyor: sistem tetap fallback ke surveyor.

Referensi: `modules/surveys/survey.service.ts:184–195,253–260`.

### Yang perlu dimufakati

1. Apakah surveyor otomatis menjadi pelaksana kegiatan?
2. Apakah Admin wajib mengonfirmasi operator sebelum konversi?
3. Apakah kegiatan boleh dibuat belum ditugaskan?
4. Jika surveyor nonaktif, apakah konversi ditolak sampai pengganti dipilih atau dibuat tanpa assignment?

### Rekomendasi

Bedakan pilihan **Pilih operator aktif** dan **Belum ditugaskan**. Surveyor boleh ditawarkan sebagai pilihan awal jika masih memenuhi syarat, tetapi jangan menjadi penugasan tersembunyi ketika Admin memilih tanpa operator.

Validasi role/aktif/soft-delete tetap wajib dan tidak perlu dilonggarkan untuk mengatasi masalah pilihan UI.

### Kriteria penerimaan

- Tidak memilih operator dan sengaja memilih belum ditugaskan memiliki arti yang jelas.
- Pilihan yang tampil sama dengan hasil program/assignment setelah reload.
- Operator invalid tidak menyebabkan sebagian program/assignment/link terlanjur tersimpan.

## 7. K05 — Asosiasi survei dengan kegiatan versus konversi formal

Terkait: A27.

### Kondisi aktual

Helper UI memakai status `DIKONVERSI` sebagai bukti konversi, bukan sekadar `programId`. Namun create survei masih dapat menerima `programId`, sedangkan konversi formal menolak survei yang sudah mempunyai `programId` sebagai sudah dikonversi.

Artinya survei yang hanya terkait kegiatan dapat terlihat belum dikonversi di UI tetapi ditolak endpoint konversi sebagai sudah menjadi program.

Referensi:
- `app/utils/survey-workflow.ts:6–12`.
- `modules/surveys/survey.schema.ts:71–72`.
- `modules/surveys/survey.repository.ts:60–63`.
- `modules/surveys/survey.service.ts:178–182`.

### Yang perlu dimufakati

1. Apakah survei boleh dibuat untuk mendukung kegiatan yang sudah ada?
2. Apakah satu survei boleh terkait beberapa kegiatan?
3. Apakah satu survei boleh menghasilkan lebih dari satu kegiatan formal?
4. Apa yang harus dilakukan pada data lama dengan `programId` tetapi status bukan `DIKONVERSI`?

### Rekomendasi

Pisahkan makna **terkait kegiatan** dan **menghasilkan kegiatan melalui konversi**. Jika asosiasi biasa memang digunakan, gunakan mekanisme relasi yang maknanya terpisah dari bukti konversi. Telusuri dulu penggunaan `SurveyProgramLink`; jangan langsung mengganti arti relasi atau menambah tabel tanpa memeriksa pemakaian dan data lama.

Jika asosiasi biasa ternyata tidak dibutuhkan, batasi pengisian `programId` untuk transaksi konversi formal. Jangan menghapus relasi lama otomatis hanya karena status berbeda.

### Kriteria penerimaan

- UI, API, statistik, dan riwayat sepakat tentang arti sudah dikonversi.
- Hubungan biasa tidak dianggap sebagai persetujuan Admin.
- Konversi ganda dan perubahan relasi tanpa izin ditolak.
- Kebijakan penanganan data lama ditentukan sebelum migrasi/cleanup.

## 8. K06 — Satu alur review dan verifikasi survei

Terkait: A28; juga memengaruhi A27 dan A29.

### Kondisi aktual

- UI membolehkan verifikasi untuk `SELESAI_SURVEY` dan `MENUNGGU_VERIFIKASI`.
- Service verifikasi masih menerima `PERLU_REVISI`.
- Repository review membolehkan persetujuan pada `SELESAI_SURVEY`, tetapi tolak/revisi hanya untuk `MENUNGGU_VERIFIKASI`.
- Callback tolak/revisi ada, tetapi tombol terkait belum dirender di detail Admin.
- Label **Data Lengkap** adalah ringkasan kelengkapan, bukan bukti persetujuan Admin.

Referensi:
- `app/utils/survey-workflow.ts:3–12`.
- `modules/surveys/survey.service.ts:98–125`.
- `modules/surveys/survey-review.repository.ts:19–40`.
- `app/components/views/admin-survey/AdminSurveyDetailSection.tsx:138–166`.

### Yang perlu dimufakati

1. Apakah Admin memiliki tiga keputusan: setujui, minta revisi, tolak?
2. Apakah menyimpan **Data Lengkap** otomatis mengajukan survei, atau ada tombol **Ajukan** terpisah?
3. Apakah survei berstatus perlu revisi harus diperbaiki dan diajukan ulang sebelum disetujui?
4. Apa perbedaan ditolak dan perlu revisi: kembali menjadi draft atau ditutup permanen?
5. Apakah perlu satu tombol **Verifikasi**, atau keputusan **Setujui** sudah merupakan verifikasi?

### Rekomendasi alur sederhana

| Dari | Aksi | Pelaku | Ke |
| --- | --- | --- | --- |
| Draft/belum lengkap | Simpan | Operator pemilik | Draft |
| Draft atau perlu revisi | Ajukan setelah data lengkap | Operator pemilik | Menunggu review |
| Menunggu review | Setujui | Admin | Diverifikasi |
| Menunggu review | Minta revisi dengan catatan | Admin | Perlu revisi |
| Menunggu review | Tolak dengan alasan | Admin | Draft dengan riwayat keputusan ditolak |
| Diverifikasi | Konversi | Admin | Dikonversi |

Tabel ini usulan perilaku, bukan keputusan mapping enum baru. Tentukan kompatibilitas `SELESAI_SURVEY` dan data lama sebelum implementasi. Jangan membuat enum baru hanya untuk mengganti label.

Dengan usulan ini, perlu revisi tidak dapat langsung diverifikasi sebelum pengajuan ulang. Gunakan satu aturan keputusan bersama; endpoint verifikasi dan review tidak boleh mempunyai celah kelayakan berbeda. Tombol UI tidak menggantikan pemeriksaan server.

### Kriteria penerimaan

- Tombol sesuai role dan status, serta memiliki endpoint yang benar-benar mendukung aksi itu.
- Request langsung ke API tunduk pada aturan yang sama dengan UI.
- Keputusan mengisi reviewer, waktu, alasan, dan history yang sesuai.
- Dua Admin memproses survei yang sama tidak menghasilkan keputusan bertentangan.
- Label kelengkapan tidak menyamarkan status revisi, review, atau verifikasi.

## 9. K07 — Kegiatan hasil konversi dihapus

Terkait: A29.

### Kondisi aktual

Statistik/filter menggunakan status workflow `DIKONVERSI`, tidak lagi mengubah arti ketika program tidak ada pada daftar kegiatan aktif. Perbaikan hitungan tidak otomatis menetapkan kebijakan konversi ulang atau pemulihan.

Referensi: `app/components/views/admin-survey/useAdminSurveyForm.ts:102–109,127–136`.

### Yang perlu dimufakati

- Setelah kegiatan dihapus, apakah survei tetap dianggap pernah dikonversi?
- Apakah Admin boleh mengonversi ulang, atau harus memulihkan kegiatan yang sama?
- Jika penggantian kegiatan diperlukan, bagaimana relasi dan riwayat lama tetap terbaca?

### Rekomendasi

Tetap catat survei pernah dikonversi. Soft-delete bukan pembatalan fakta historis. Utamakan pemulihan kegiatan; jika perlu penggantian, buat aksi Admin terpisah dengan alasan dan hubungan lama/baru, bukan reset status otomatis.

### Kriteria penerimaan

Statistik, detail, filter, dan respons API sepakat; penghapusan tidak diam-diam membuka konversi ganda atau menghilangkan jejak kegiatan terdahulu.

## 10. O01 — Kebijakan login dan prasyarat deployment

Terkait: A09. Ini keputusan operasional keamanan, bukan alur pekerjaan survei.

### Kondisi aktual

Limiter agregat membatasi 60 percobaan per IP per menit, menghitung semua percobaan. Ada batas kegagalan per kombinasi IP + email. Store masih in-memory per proses dan sumber IP memakai `x-forwarded-for`.

Referensi: `modules/auth/rate-limit.ts:3–11,25–81`.

### Yang perlu dimufakati atau dipastikan

- Berapa pengguna yang login dari satu IP kantor/NAT pada waktu bersamaan?
- Apakah deployment satu proses atau beberapa instance?
- Apakah reverse proxy benar-benar menimpa/membersihkan header IP dan mencegah akses langsung ke aplikasi?
- Berapa ambang dan waktu tunggu yang dapat diterima pengguna?

### Rekomendasi

Pertahankan proteksi agregat dan pesan tunggu yang jelas. Ambang ditentukan berdasarkan kebutuhan kantor, bukan dihapus supaya login selalu lolos. Untuk beberapa instance, gunakan store limiter bersama. Jangan percaya header IP klien tanpa batas kepercayaan proxy yang terverifikasi.

Proteksi terhadap spoofing/header dan kapasitas store adalah pekerjaan teknis; jumlah percobaan dan dampak terhadap login massal adalah kebijakan operasional.

## 11. Pekerjaan teknis yang tidak perlu menunggu pilihan bisnis baru

Dengan tetap mengikuti aturan dan format yang sudah berlaku:

| Temuan | Pekerjaan | Batas scope |
| --- | --- | --- |
| A05 | Pertahankan pemeriksaan izin parent sebelum membaca child. | Jangan memperluas hak role baru. |
| A07 | Terapkan batas body yang benar-benar bekerja sebelum multipart dibaca/buffer; pertahankan validasi ukuran/MIME/signature. | Pemeriksaan Content-Length saja tidak cukup untuk request tanpa header/streaming. Jika hendak menutup endpoint legacy, cek pemakaian klien terlebih dahulu. |
| A09 | Verifikasi trusted proxy dan strategi limiter untuk deployment aktual. | Jangan menganggap komentar kode sebagai bukti konfigurasi aman. |
| A10 | Pertahankan guard Admin terakhir di transaksi; uji concurrency. | Bukan alasan membuka demotion Admin terakhir. |
| A14 | Pertahankan transaksi, actor audit asli, dan sinkronisasi owner. | Model alih owner mengikuti K01. |
| A18 | Jadikan complete upload idempotent untuk upload yang sama. | Retry tidak boleh membuat draft duplikat; jangan menerima key asing agar retry lolos. |
| A20 | Pertahankan pembedaan field wajib, nullable, dan tidak dikirim. | Uji bahwa null benar-benar tersimpan dan tampil saat reload. |
| A22 | Pertahankan payload dimensi berdasarkan satuan, bukan kategori. | Kebijakan revisi satuan/target adalah bahasan terpisah A15–A17. |
| A26 | Pertahankan validasi operator aktif, role, dan soft-delete. | Pilihan default/no assignment mengikuti K04. |
| A29 | Gunakan indikator konversi yang sama untuk statistik dan filter. | Konversi ulang/pemulihan mengikuti K07. |
| A32 | Pertahankan propagation kontrol Next sebelum memetakan error aplikasi. | Jangan mengubah redirect/prerender menjadi respons error biasa. |

Tidak semua item di tabel masih rusak. Sebagian sudah diterapkan dan hanya memerlukan verifikasi integrasi tambahan.

## 12. Batas verifikasi saat ini

Pada audit ulang kode `c26b781`:
- `npm run test`: 24 file, 213 tes lulus.
- `npm run lint`: 0 error, 144 warning.
- `npx tsc --noEmit -p .`: lulus.

Tes ini belum membuktikan seluruh alur browser → API → database/storage → reload, trusted proxy, atau atomisitas pada database nyata. Build tidak dijalankan ulang pada audit tersebut. Angka baseline lama di dokumen audit tetap merupakan catatan pengujian awal, bukan hasil terbaru.

## 13. Urutan pengambilan keputusan dan implementasi

1. Sepakati K01: model owner dan penugasan.
2. Sepakati K05 dan K06: arti relasi/konversi serta state machine survei.
3. Sepakati K02, K03, K04: sumber periode, lokasi/kategori, dan operator hasil konversi.
4. Sepakati K07: penghapusan dan pemulihan hasil konversi.
5. Tetapkan O01 berdasarkan deployment dan pengguna kantor.
6. Tulis matriks aksi, role, status awal/akhir, dan sumber data sebagai kontrak implementasi.
7. Buat tes regresi, implementasikan bertahap, lalu uji HTTP/UI dan integrasi database/storage yang relevan dengan izin terpisah untuk mutasi data.
8. Perbarui dokumen audit menggunakan hasil nyata, bukan menandai selesai hanya karena unit test lulus.

### Lembar persetujuan

| Kode | Keputusan final | Disetujui oleh | Catatan/pengecualian |
| --- | --- | --- | --- |
| K01 | Satu owner; alih tugas Admin eksplisit dengan alasan; release/delete owner menjadi kosong | Default rekomendasi pada arahan implementasi pengguna | DITUGASKAN sudah memberi ownership; konflik data lama tidak dibersihkan massal. |
| K02 | Operator menentukan periode saat melengkapi kegiatan | Catatan pengguna pada mufakat | Master/konversi boleh kosong sementara; kode UUID tidak terikat tahun. |
| K03 | Kategori/lokasi mengikuti survei terverifikasi | Default rekomendasi pada arahan implementasi pengguna | Sumber terkunci tidak dapat dioverride diam-diam. |
| K04 | Pilih operator aktif atau belum ditugaskan secara eksplisit | Default rekomendasi pada arahan implementasi pengguna | null tidak fallback; field absen mempertahankan kompatibilitas klien lama. |
| K05 | Pisahkan link asosiasi dan konversi formal | Default rekomendasi pada arahan implementasi pengguna | programId hanya konversi; relasi legacy ambigu ditahan dengan pesan khusus. |
| K06 | Setujui/revisi/tolak; revisi/tolak wajib alasan; revisi diajukan ulang | Catatan pengguna dan default rekomendasi | SELESAI_SURVEY tetap kandidat review kompatibel. |
| K07 | Riwayat konversi tetap setelah soft-delete kegiatan; tidak membuka konversi ulang | Default rekomendasi pada arahan implementasi pengguna | Tidak menambahkan aksi restore/penggantian atau mengubah data lama otomatis. |
| O01 | Header IP tidak dipercaya secara default; store limiter terabstraksi | Default teknis defensif | Bukti ingress aktual, ambang kantor dan store multi-instance masih prasyarat deployment. |

## 14. Di luar scope persetujuan dokumen ini

Audit awal juga memuat kebijakan progres langsung terverifikasi, penggunaan anggaran saat selesai, kewenangan penetapan pagu, syarat minimal mulai progres, serta desain target/satuan/revisi. Hal-hal itu tetap perlu keputusan jika hendak diubah, tetapi tidak otomatis diizinkan oleh persetujuan K01–K07 atau O01. Jangan mengubahnya sebagai efek samping penutupan celah dalam daftar fokus.
