# Audit alur aplikasi dan penyederhanaan target operator

> Laporan temuan awal di bawah dipertahankan sebagai riwayat, bukan status bug terbaru. Implementasi lanjutan A01–A32, kontrak K01–K07/O01, hasil tes/build dan batas integrasi/deployment dicatat di [IMPLEMENTASI_MUFAKAT_DAN_AUDIT.md](IMPLEMENTASI_MUFAKAT_DAN_AUDIT.md). Keberhasilan tes mock tidak dianggap sebagai bukti concurrency database atau seluruh alur browser terautentikasi.

> Tindak lanjut 1 Desember 2026 memperketat penugasan kegiatan selesai, kesesuaian target pertama dengan dimensi, larangan mengembalikan target positif ke nol, dan penguncian review survei. Rincian serta bukti verifikasi terbaru ada pada bagian **Tindak lanjut audit 1 Desember 2026** di dokumen implementasi. Bagian periode dikecualikan dari tindak lanjut ini karena ditangani terpisah; uraian periode dalam laporan awal tetap merupakan riwayat.

## Ruang lingkup dan batas bukti

Audit kode saat ini: autentikasi/sesi, users, hak akses, survei/review/konversi, kegiatan/assignment, target/dimensi, progres/foto, biaya, publikasi dokumentasi, dan laporan. Audit ini tidak menjamin seluruh bug sudah ditemukan.

Tidak ada kode aplikasi atau data database yang diubah. Tidak membaca kredensial aplikasi, mengirim mutasi ke DB/storage, atau menguji eksploitasi pada server nyata. File ini adalah laporan, bukan implementasi perbaikan.

Tingkat bukti:
- **Eksekusi lokal:** fungsi asli dijalankan dengan input fixture atau transport yang diganti stub; bukan data/foto/kredensial asli.
- **Penelusuran kode:** jalur route → service → repository atau form → hook → client ditelusuri. Temuan concurrency belum diuji terhadap database dengan request bersamaan.
- **Perlu keputusan bisnis:** inkonsistensi implementasi dapat dibuktikan, tetapi perilaku final harus mengikuti kebijakan produk.

Verifikasi baseline:
- `npm run test`: 15 berkas tes lulus, 61 tes lulus.
- `npm run lint`: 0 error, 146 warning.
- `npm run build`: exit 0; kompilasi dan TypeScript berhasil. Ada log `HANGING_PROMISE_REJECTION` dan `NEXT_PRERENDER_INTERRUPTED` selama prerender; bukan bukti runtime endpoint gagal.
- Probe parser menerima target nol, target/targetVolume berbeda, tanggal terbalik, dan nilaiKontrak lebih besar dari pagu. Parser menolak noKontrak null dan penyedia kosong.
- Probe client progres membuktikan storageKey/originalName input ditimpa null ketika helper tidak menerima file baru.
- Probe serializer fixture membuktikan passwordHash nested tidak disaring.
- Lampiran gambar gagal dibaca karena layanan vision provider menolak request. Analisis form didasarkan pada kode aktual.

## Rekomendasi desain target

Bisa disederhanakan menjadi satu kelompok **Target Pekerjaan**, bukan dua isian wajib yang tampak serupa:

1. Satuan.
2. Dimensi yang relevan: panjang, lebar, tinggi/kedalaman. Untuk Unit/Titik/Paket/satuan bebas, cukup jumlah.
3. Satu hasil **Target Volume**, dihitung otomatis untuk satuan berdimensi.
4. Data berasal dari survei: tampilkan ringkasan sumber baca-saja; jangan minta operator mengetik ulang.
5. Jika kebutuhan revisi target memang ada, sediakan aksi terpisah **Sesuaikan Target**, alasan perubahan, nilai lama/baru dan riwayat. Jangan tampilkan target revisi sebagai isian wajib sejak awal.
6. `target` menjadi nilai kanonis target operasional. `targetVolume` hanya alias kompatibilitas/DTO, bukan angka editable independen.
7. `targetAwal` boleh dipertahankan sebagai baseline historis, tidak ditimpa setiap Simpan Pengaturan. Jangan langsung menghapus kolom sebelum menilai data yang target awal dan target berjalannya sudah berbeda.
8. Setelah ada progres, satuan tidak boleh berubah tanpa mekanisme konversi yang eksplisit. Target valid harus positif dan tidak kurang dari realisasi.

Saat ini `ScheduleModal.tsx:52–63` membuat state baseline dan target berjalan terpisah. `:187–208` mengirim keduanya, sedangkan batas progres dan penyelesaian menggunakan `target`. Jadi sekadar mengganti label/menghapus input belum memperbaiki model data.

## Temuan keamanan dan akses

### A01 — Tinggi: respons login bertoken masuk cache anonim bersama
Lokasi: `app/api/auth/login/route.ts:46–53`; `lib/http/route-handler.ts:27–35,76–101,178–181`.
Bukti: penelusuran kode. Respons login sukses berisi accessToken; namespace idempotensi tanpa sesi adalah anon. Replay cache terjadi sebelum handler login dan limiter dijalankan.
Skenario: login korban menggunakan Idempotency-Key; klien anonim lain dengan key sama pada instance/store yang sama menerima respons cache korban. Memerlukan pengetahuan/tebakan key, bukan takeover tanpa prasyarat.
Dampak: token sesi orang lain dapat terungkap.
Perbaikan: keluarkan login dari response-cache idempotensi; jangan cache token pada namespace anonim bersama.

### A02 — Tinggi: respons progres/selesai dapat memuat hash password operator
Lokasi: `modules/programs/program.actions.ts:220–222,323–325`; `lib/serializers.ts:20–24`.
Bukti: penelusuran include operator penuh dan respons action mentah; probe serializer fixture tetap menghasilkan passwordHash.
Dampak: hash password, bukan password plaintext, dapat terkirim ke browser/API consumer ketika kolom terisi.
Perbaikan: publicUserSelect pada semua query dan DTO allowlist pada respons. Jangan mengandalkan serializer Decimal sebagai penyaring rahasia.

### A03 — Tinggi: storageKey progres arbitrer dapat menunjuk objek privat lain
Lokasi: `modules/programs/program.actions.ts:75–85,95–179`; `modules/programs/program-history.service.ts:38–58`; `modules/programs/program-public.service.ts:218–224`.
Bukti: penelusuran kode. Tidak ada draft sah pun fallback tetap menyimpan storageKey input ke history/progress; download menandatangani key setelah memeriksa akses program, bukan asal objek.
Skenario: operator mengetahui key objek privat lain lalu mereferensikannya dari progres program miliknya. Objek tersebut dapat memperoleh URL bertanda tangan, dan berpotensi masuk dokumentasi publik bila memenuhi seleksi publik.
Perbaikan: semua key harus cocok dengan upload terverifikasi untuk resource, uploader, MIME dan draft yang tepat. Tolak satu key pun yang tidak sah; jangan fallback menjadi progres valid.

### A04 — Tinggi: reset password oleh Admin tidak mencabut sesi lama
Lokasi: `modules/users/user.service.ts:40–53`; `modules/users/user.repository.ts:94–102`; `modules/auth/auth.service.ts:46–68`.
Bukti: penelusuran reset melalui update hash tanpa penghapusan sesi, sedangkan authenticate tidak membandingkan versi password.
Dampak: sesi penyerang tetap berlaku setelah Admin mereset password. Change-password mandiri sudah mencabut sesi lain; reset Admin tidak konsisten.
Perbaikan: update password dan revoke seluruh sesi target secara atomik. Berlakukan untuk semua jalur update password.

### A05 — Sedang: izin resource anak tidak mengikuti izin induknya
Lokasi: `modules/advice/advice-reply.service.ts:8–12`; `app/api/surveys/[id]/reviews/route.ts:12–18`; `app/api/surveys/[id]/status-history/route.ts:9–14`.
Bukti: route/list hanya memeriksa login atau role umum, tanpa pemilik/penerima objek induk.
Dampak: operator yang mengetahui ID dapat membaca balasan arahan atau riwayat review/status survei operator lain meskipun detail induknya dibatasi.
Perbaikan: periksa akses advice/survey sebelum query anak, menggunakan policy yang sama dengan endpoint detail.

### A06 — Tinggi: Pimpinan mendapat bypass Admin saat melepas penugasan
Lokasi: `app/api/programs/[id]/assignments/[assignmentId]/route.ts:37,46–69`.
Bukti: requireUser, lalu semua non-OPERATOR masuk cabang release dengan isAdmin=true.
Dampak: akun PIMPINAN dapat melepas assignment di luar hak yang disebut dalam route.
Perbaikan: requireRole ADMIN/OPERATOR dan bypass hanya bila role persis ADMIN.

### A07 — Sedang: upload multipart foto melewati validasi direct-upload
Lokasi: `modules/surveys/survey-photo.service.ts:25–34`; `modules/surveys/survey-photo.repository.ts:58–79`; `app/api/surveys/[id]/photos/route.ts:29–43`.
Bukti: jalur multipart meneruskan file dan membacanya penuh ke memori tanpa allowlist gambar/batas aplikasi yang setara direct-upload.
Dampak: file non-gambar atau oversized dapat diterima sepanjang infrastruktur mengizinkan; konsumsi memori/storage tidak terkendali oleh batas foto aplikasi.
Perbaikan: satu validator untuk semua jalur, validasi File/ukuran/MIME/signature, dan pembatasan body sebelum buffering. Lebih sederhana: hentikan jalur multipart legacy bila tidak dipakai.

### A08 — Tinggi: foto survei draft/terhapus dapat tetap terpublikasi lewat link
Lokasi: `modules/programs/program.repository.ts:515–548`; `modules/surveys/survey-program-link.service.ts:33–46`.
Bukti: jalur programId langsung memfilter status/deletedAt, tetapi surveyProgramLink tidak; seluruh surveyId digabung lalu fotonya diambil tanpa filter survei.
Dampak: soft-delete/status belum layak tidak mencabut publikasi foto yang terhubung lewat link. Link creation juga tidak memeriksa hak terhadap kegiatan tujuan.
Perbaikan: satu predicate kelayakan publik pada seluruh jalur dan pemeriksaan akses tujuan saat membuat link.

### A09 — Sedang: kapasitas limiter login dapat dipenuhi satu sumber
Lokasi: `modules/auth/rate-limit.ts:25–27,35–45,54–66`.
Bukti: key IP+email tanpa batas agregat IP; kapasitas 10.000 key menyebabkan key baru ditolak global pada instance.
Dampak: banyak email berbeda dari satu sumber bisa memblokir login pengguna baru lain. Ini tidak memerlukan pemalsuan header IP.
Perbaikan: limiter per-IP dan per-akun, store bersama jika multi-instance, serta strategi kapasitas yang tidak menutup semua key baru.

### A10 — Sedang: perlindungan Admin terakhir tidak berlaku untuk perubahan role
Lokasi: `modules/users/user.service.ts:40–53,62–67`.
Bukti: guard Admin terakhir ada pada remove, tidak pada update role.
Dampak: Admin terakhir dapat mengubah dirinya menjadi non-Admin dan menghilangkan seluruh akses administrasi.
Perbaikan: lindungi demotion/deactivation/deletion Admin terakhir di transaksi yang sama.

## Temuan integritas kegiatan, assignment, dan progres

### A11 — Tinggi: row lock belum melindungi validasi dan izin yang diperiksa sebelumnya
Lokasi: `modules/programs/program.service.ts:158–162,219–251`; `modules/programs/program.repository.ts:367–409`; `app/api/programs/[id]/route.ts:30–35`; `modules/programs/program.actions.ts:49–58,280–296`.
Bukti: penelusuran kode; skenario concurrency belum diuji ke DB.
Skenario: setelah validasi PATCH, biaya/progres baru disetujui sebelum PATCH memperoleh lock; atau owner berubah setelah assertCanEdit sebelum mutasi.
Dampak: pagu bisa lebih kecil dari penggunaan, target di bawah realisasi, atau mantan owner tetap menyimpan mutasi. PATCH bisa menulis setelah kegiatan baru selesai.
Perbaikan: actor, owner, status, target/realisasi dan pagu/penggunaan harus divalidasi ulang sesudah lock di transaksi mutasi. Keberadaan lock saja tidak cukup.

### A12 — Tinggi: upsert/PUT existing melewati aturan PATCH
Lokasi: `modules/programs/program.repository.ts:240–279`; `modules/programs/program.schema.ts:66–67`.
Bukti: penelusuran cabang update existing.
Dampak: PUT dapat menurunkan target/pagu di bawah capaian/penggunaan, mengganti owner tanpa menyinkronkan assignment, dan menimpa targetAwal melalui fallback input.target.
Perbaikan: satukan domain mutation untuk PATCH/PUT, termasuk lock, invariant dan sinkronisasi assignment; preserve field baseline yang tidak eksplisit berubah.

### A13 — Tinggi: assignment aktif dan owner program dapat saling bertentangan
Lokasi: `modules/programs/program-assignment.repository.ts:65–104`; `prisma/schema.prisma:272–288`.
Bukti: duplicate check hanya untuk operator yang sama dan dilakukan sebelum transaksi; create operator B menimpa owner tanpa melepaskan A.
Dampak: A/B sama-sama tercatat aktif tetapi hanya owner terakhir memiliki akses. Concurrent create juga berpotensi menduplikasi assignment.
Perbaikan: pilih model single-owner yang konsisten; lock Program, cek/create dan release owner lama atomik, tambah constraint sesuai model.

### A14 — Sedang: hapus assignment tidak menyinkronkan owner
Lokasi: `modules/programs/program-assignment.repository.ts:140–154`.
Bukti: delete record assignment tidak mengubah operatorPengelolaId Program.
Dampak: bila penghapusan berhasil, owner tetap melekat dan operator lain tidak dapat claim. Tambahan: audit delete memakai userId=0 walaupun schema berelasi ke User; tanpa user ID tersebut dapat gagal FK sebelum delete. Kondisi data aktual tidak diuji.
Perbaikan: teruskan actor sesungguhnya dan gunakan satu transaksi delete/release + rekalkulasi owner + audit.

### A15 — Sedang: target dan targetVolume dua sumber kebenaran
Lokasi: `modules/programs/program.schema.ts:82–89`; `modules/programs/program.service.ts:219–238`; `modules/programs/program.actions.ts:57–58,295–296`.
Bukti: probe parser menerima target=10 dan targetVolume=20; repository menyimpan field secara independen.
Dampak: laporan/DTO dan batas progres bisa tidak sepakat. Target operasional yang dipakai action adalah target.
Perbaikan: target kanonis, targetVolume derived/alias kompatibilitas, targetAwal baseline baca-saja.

### A16 — Tinggi: target nol mematikan batas progres dan syarat capaian selesai
Lokasi: `modules/programs/program.service.ts:222,231`; `modules/programs/program.actions.ts:58,288–296`.
Bukti: parser lokal menerima nol; pemeriksaan batas memakai guard target>0.
Dampak: API dapat menetapkan target nol walau ada realisasi; progres tidak dibatasi target dan completion tidak mensyaratkan capaian jika pagu sudah positif.
Perbaikan: target belum ditetapkan harus state eksplisit; blok progres/selesai hingga target valid. Jangan menganggap target nol berarti tanpa batas.

### A17 — Sedang: dimensi dan satuan tidak dilindungi invariant server
Lokasi: `modules/programs/program.schema.ts:73–89`; `modules/programs/program.repository.ts:402–409`; `app/utils/volume.ts:45–64`.
Bukti: penelusuran kode; server menerima angka dimensi/target independen.
Dampak: hasil panjang×lebar×tinggi tidak wajib sama dengan baseline. Satuan program bisa berubah setelah progres, sementara progres lama tetap bersatuan lama.
Perbaikan: hitung/validasi baseline di server dan larang perubahan satuan setelah capaian tanpa konversi eksplisit. Target revisi perlu semantik berbeda dari baseline dimensi.

### A18 — Tinggi: metadata foto progres ditimpa null oleh client helper
Lokasi: `app/hooks/useAppState.ts:709–725`; `modules/programs/program.client.ts:129–133`.
Bukti: eksekusi lokal dengan apiClient.post diganti stub. Input storageKey=fixture/photo.jpg dan originalName=photo.jpg menjadi null saat helper dipanggil tanpa photoFiles.
Dampak: foto sudah diunggah/complete tetapi laporan akhir kehilangan keterkaitan; draft dapat tertinggal.
Perbaikan: pilih satu pemilik upload flow. Jika helper tidak mengunggah file baru, pertahankan metadata input dan uji satu/banyak foto sampai reload history.

### A19 — Sedang: biaya dengan pagu nol lolos pengajuan tetapi gagal approval
Lokasi: `modules/programs/program.actions.ts:244–248`; `modules/programs/program-cost.repository.ts:125–133`.
Bukti: guard pengajuan pagu>0 berbeda dari approval.
Dampak: pengajuan yang tidak bisa disetujui terlanjur tersimpan; UI dan backend berbeda aturan.
Perbaikan: tolak sejak pengajuan dengan pesan pagu belum ditetapkan, konsisten dengan approval.

## Temuan round-trip form dan survei

### A20 — Sedang: field opsional kosong justru membuat Simpan gagal
Lokasi: `app/components/modals/ScheduleModal.tsx:192–196`; `modules/programs/program.schema.ts:73–80`; `lib/validation.ts:15–24`.
Bukti: probe parser menolak penyedia kosong dan noKontrak null; form tidak mewajibkan field tersebut dan tetap mengirim nilainya.
Dampak: operator mengisi seluruh field wajib tetapi tetap mendapat 400; nomor kontrak yang sudah ada tidak bisa dikosongkan.
Perbaikan: pisahkan schema required/optional/nullable; kosongkan nullable dengan null, bukan requiredString untuk semua string.

### A21 — Sedang: periode di form tidak pernah ikut disimpan
Lokasi: `app/components/modals/ScheduleModal.tsx:200,373–390`; `app/hooks/useAppState.ts:565–589,607–631`; `modules/programs/program.service.ts:204–211`.
Bukti: onSave membawa periode tetapi kedua payload update menghilangkannya. Allowlist operator juga belum memuat periode.
Dampak: mengganti tahun di form tampak berhasil tetapi periode tetap lama; filter/laporan tahun tidak sesuai niat operator.
Perbaikan: tentukan role yang boleh mengganti periode; bila diizinkan teruskan end-to-end, bila tidak jadikan baca-saja.

### A22 — Sedang: dimensi kegiatan non-jalan tidak ikut payload
Lokasi: `app/components/modals/ScheduleModal.tsx:186–208`.
Bukti: VolumeFields tersedia untuk semua kategori, tetapi panjang/lebarJalan/tinggi dimasukkan hanya dalam cabang isRoad.
Dampak: dimensi drainase/konstruksi lain terlihat bisa diedit dan target awal dihitung, tetapi ukuran tidak tersimpan; saat dibuka ulang bisa kosong/tidak lengkap.
Perbaikan: kirim dimensi berdasarkan satuan, bukan kategori; kondisi jalan tetap khusus jalan.

### A23 — Sedang: tinggi survei terbuang saat pengiriman API
Lokasi: `app/components/views/survey/useSurveyForm.ts:202–221`; `app/hooks/useAppState.ts:226–250`.
Bukti: builder form mempunyai tinggi tetapi payload hook tidak meneruskannya.
Dampak: volume kubik bisa tersimpan sebagai total tanpa tinggi sumber; setelah konversi/modal baca-saja, dimensi bisa tidak lengkap dan form tidak dapat dilengkapi.
Perbaikan: teruskan tinggi create/update dan uji round-trip seluruh satuan berdimensi, termasuk kegiatan hasil konversi.

### A24 — Tinggi: update survei dapat menimpa hasil verifikasi/konversi bersamaan
Lokasi: `modules/surveys/survey.service.ts:51–89`.
Bukti: status terkunci diperiksa sebelum transaksi; sesudah FOR UPDATE hanya keberadaan/deletedAt diperiksa. Belum diuji concurrency DB.
Dampak: PATCH yang menunggu dapat mengubah isi/status survei yang baru diverifikasi/dikonversi, menyisakan metadata/link/kegiatan tidak selaras.
Perbaikan: periksa status serta kepemilikan terkini setelah lock; history memakai status terkunci, bukan snapshot lama.

### A25 — Sedang: kategori dan lokasi yang diedit saat konversi diabaikan
Lokasi: `app/components/views/admin-survey/AdminSurveyConversionModal.tsx:88–109`; `app/hooks/useAppState.ts:545–553`; `modules/surveys/survey.service.ts:199–203`.
Bukti: modal mengirim field edit, hook tidak meneruskannya, service selalu memakai survei sumber.
Dampak: perubahan sah secara UI hilang setelah simpan.
Perbaikan: pilih sumber data tunggal: tampilkan baca-saja jika harus mengikuti survei; jika boleh override, dukung schema/service secara eksplisit.

### A26 — Sedang: konversi tidak memvalidasi operator aktif
Lokasi: `modules/surveys/survey.service.ts:184–189,247–255`.
Bukti: target user hanya dicari namanya, tanpa role/isActive/deletedAt.
Dampak: request API dapat menugaskan kegiatan hasil konversi kepada Admin/Pimpinan/user nonaktif, berbeda dengan create program biasa.
Perbaikan: satu validator operator aktif di semua jalur create/convert/reassign.

### A27 — Sedang: asosiasi programId disamakan dengan konversi formal
Lokasi: `modules/surveys/survey.schema.ts:71–72`; `app/utils/survey-workflow.ts:7–9`; `modules/surveys/survey.service.ts:178–182`.
Bukti: create survei menerima programId, helper menganggap programId berarti isConverted sekaligus isVerified.
Dampak: draft terkait kegiatan dapat tampak sudah diverifikasi/dikonversi padahal tidak melalui workflow; konversi formal berikutnya ditolak.
Perbaikan: pisahkan relasi survei untuk kegiatan dari hasil konversi, atau batasi programId pada transaksi konversi formal.

### A28 — Sedang: review, label status dan kelayakan verifikasi tidak sepakat
Lokasi: `modules/surveys/survey-review.repository.ts:19–26`; `app/hooks/useAppState.ts:217–219`; `app/components/views/admin-survey/AdminSurveyDetailSection.tsx:134–160`; `app/utils/api-mappers.ts:138–147`; `app/utils/survey-workflow.ts:9`; `modules/surveys/survey.service.ts:103–114`.
Bukti: form lengkap mengirim SELESAI_SURVEY, review hanya menerima MENUNGGU_VERIFIKASI; callback tolak/revisi tidak digunakan tombol. MENUNGGU_VERIFIKASI berlabel Data Belum Lengkap tetapi helper mengizinkan verify; backend juga menerima PERLU_REVISI yang UI tidak izinkan.
Dampak: revisi/penolakan terputus dan admin menerima instruksi/status yang saling bertentangan.
Perbaikan: satu state machine, guard dan mapping bersama. Kesederhanaan dua label tampilan tidak boleh menghapus semantik workflow internal.

### A29 — Sedang: statistik konversi berubah makna saat kegiatan dihapus
Lokasi: `app/components/views/admin-survey/useAdminSurveyForm.ts:104–114,135–144`; `app/utils/survey-workflow.ts:7–8`.
Bukti: kartu hitung bergantung kegiatan ditemukan pada daftar aktif, sedangkan filter memakai metadata konversi/programId.
Dampak: survei dengan kegiatan soft-deleted dapat dihitung belum dikonversi walau filter/endpoint tetap menganggap dikonversi.
Perbaikan: satu indikator konversi dan kebijakan jelas untuk penghapusan kegiatan hasil konversi.

## Laporan dan kualitas baseline

### A30 — Sedang: kartu ringkasan laporan tidak mengikuti tabel/ekspor
Lokasi: `app/components/views/ReportsView.tsx:60–83,93–115,260–297`; `modules/reports/report.service.ts:11–18`.
Bukti: request summary hanya memakai periode; tabel dan export memakai pencarian/kategori juga. Kartu mengutamakan backendSummary.
Dampak: tabel satu kategori/satu kegiatan tetapi pagu/penggunaan/jumlah masih mencakup dataset lebih luas. Dataset operator untuk kegiatan belum ditugaskan juga belum seragam antarlapis.
Perbaikan: ringkasan, tabel dan export berasal dari dataset/filter identik; jangan mencampur fallback berdasarkan truthiness angka.

### A31 — Sedang: validasi silang dan default tahun belum konsisten
Lokasi: `app/components/modals/ScheduleModal.tsx:78–83,136–157`; `app/hooks/useAppState.ts:543–548`; `modules/programs/program.schema.ts:82–105`; `modules/programs/program.service.ts:219–251`.
Bukti: probe parser menerima tanggal mulai setelah selesai dan nilaiKontrak>pagu; service hanya membatasi target/realisasi serta pagu/penggunaan, tidak menambahkan dua aturan itu. Default tanggal dan periode konversi hardcoded 2026.
Dampak: API langsung bisa menyimpan kontrak/jadwal tidak valid walau UI memblokir; kegiatan tahun berikutnya dapat memperoleh tanggal/periode tahun lama tanpa disadari.
Perbaikan: validasi silang server berdasarkan gabungan existing+patch; default dari periode kegiatan/tahun pilihan, jangan konstanta tahun.

### A32 — Rendah: build berhasil tetapi exception kontrol prerender dicatat sebagai error aplikasi
Lokasi: `lib/http/route-handler.ts:49–60,156,190–197`; dokumentasi lokal `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/unstable_rethrow.md:46–65`.
Bukti: npm run build exit 0 dengan log internal cookies/searchParams. Next menggunakan exception untuk keluar prerender; catch generik menelan/melog exception tersebut.
Dampak yang terbukti: noise diagnostik dan batas error framework/aplikasi tidak tepat. Tidak menyimpulkan endpoint runtime gagal tanpa uji HTTP.
Perbaikan: biarkan exception framework lewat dengan mekanisme resmi sebelum pemetaan ApiError. Ini sesuai panduan yang sudah ada, bukan bukti cacat framework baru.

## Hal yang perlu keputusan bisnis, bukan langsung dianggap bug

- Progres saat ini langsung DIVERIFIKASI dan verifiedAt terisi, tanpa verifiedById Admin. Jika operator memang tidak perlu persetujuan Admin, label sebaiknya Dilaporkan/Tercatat, bukan mengklaim verifikasi pihak lain. Jika QA Admin masih diperlukan, alur DIAJUKAN → verifikasi/revisi harus benar-benar tersedia.
- Completion mengisi penggunaan dan penggunaanBiaya sama dengan seluruh pagu, bukan total bukti biaya terverifikasi. Jika itu aturan dinas, pertahankan tetapi beri label anggaran terserap/deklarasi selesai yang tidak disamakan dengan total transaksi biaya aktual.
- Pagu diisi Admin pada beberapa form dan operator pada Lengkapi Data. Tentukan sumber resmi, kapan nilai menjadi final, dan siapa boleh merevisi.
- Syarat minimal data sebelum mulai progres perlu eksplisit: target, satuan, pagu, jadwal dan data penyedia yang memang wajib.

## Prioritas perbaikan yang disarankan

1. Keamanan respons/autentikasi/storage: A01–A08, A10.
2. Integritas transaksi dan satu sumber kebenaran: A11–A17, A24.
3. Foto dan field hilang saat simpan: A18, A20–A23, A25–A27.
4. Penyederhanaan Target Pekerjaan dan aturan revisi target, tanpa menghapus baseline historis.
5. Status review, biaya, laporan, limiter dan diagnostik: A09, A19, A28–A32.

Setiap tahap harus menambah tes regresi sebelum perbaikan, lalu memverifikasi test/lint/build dan alur HTTP/UI yang relevan. Khusus concurrency/izin, tambahkan pengujian integrasi database dan request bersamaan; unit test mock saja tidak membuktikan atomisitas.
