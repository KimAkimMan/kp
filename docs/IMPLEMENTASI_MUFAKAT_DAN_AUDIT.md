# Implementasi mufakat dan audit alur

Dokumen ini merupakan catatan implementasi working tree berdasarkan permintaan pengguna untuk melanjutkan seluruh bahan mufakat dan audit. Ini bukan tanda tangan persetujuan formal, bukti deployment, atau bukti integrasi database/storage produksi. Temuan awal dalam `AUDIT_ALUR_DAN_TARGET.md` dan kondisi aktual lama dalam `MUFAKAT_ALUR_DAN_LOGIC.md` tetap dipertahankan sebagai riwayat.

> Pembaruan 1 Desember 2026: lihat bagian **Tindak lanjut audit 1 Desember 2026** untuk hasil pemeriksaan terbaru. Periode (K02, A21, dan unsur periode/default tahun pada A31) berada di luar cakupan pembaruan karena ditangani terpisah. Catatan periode dari checkpoint lama di bawah tidak ditegaskan ulang sebagai kontrak terkini; kode dan tes periode tidak diubah pada tindak lanjut ini.

## Kontrak implementasi

| Kode | Aturan yang diterapkan | Batas kompatibilitas |
| --- | --- | --- |
| K01 | Satu owner dan paling banyak satu assignment aktif. `DITUGASKAN` sudah memberi ownership; `DITERIMA` adalah penerimaan tugas. Admin mengalihkan penugasan secara eksplisit dengan alasan `assignmentNotes`; release/delete owner mengosongkan owner, bukan memilih pengganti diam-diam. | Konflik assignment lama ditolak untuk mutasi baru dan harus ditinjau Admin. Tidak ada penonaktifan/cleanup massal. |
| K02 | Operator menetapkan periode saat melengkapi kegiatan. Master/konversi boleh memiliki periode kosong sementara; PATCH periode harus nonkosong. Kode baru memakai UUID nonperiode agar tetap stabil saat periode dikoreksi. | Kode/periode lama tidak diubah. Tanggal awal form mengikuti tahun periode yang sudah ada; jika periode kosong tanggal harus dipilih, bukan diasumsikan tahun kalender. |
| K03 | Kategori dan lokasi hasil konversi mengikuti survei terverifikasi; UI menampilkan sumber baca-saja. | Tidak membuka perubahan survei terkunci melalui PATCH biasa. |
| K04 | UI konversi meminta pilihan operator atau `Belum ditugaskan` secara eksplisit. `null` berarti tidak ada assignment. | Klien lama yang tidak mengirim field tetap mendapat fallback surveyor; calon operator tetap harus aktif, OPERATOR, dan tidak terhapus. |
| K05 | `FieldSurvey.programId` dikhususkan untuk konversi formal. Asosiasi biasa memakai `SurveyProgramLink` dan tidak menaikkan status survei. Relasi `CONVERTED_TO_PROGRAM` tidak dapat dipalsukan/dihapus lewat CRUD link biasa. | Relasi `programId` lama yang belum berstatus DIKONVERSI tidak dibersihkan otomatis; konversi ditolak dengan pesan khusus agar sejarah tidak tertimpa. |
| K06 | Selesai survei/menunggu verifikasi dapat disetujui, diminta revisi, atau ditolak Admin. Revisi/penolakan wajib alasan; revisi harus diajukan ulang sebelum disetujui. Tolak kembali ke DRAFT dengan riwayat keputusan. | `SELESAI_SURVEY` tetap diterima sebagai pengajuan kompatibilitas. Label kelengkapan dipisahkan dari workflow internal. |
| K07 | Soft-delete kegiatan tidak menghapus fakta historis konversi atau membuka konversi ulang. | Tidak menambahkan aksi restore/penggantian karena bukan aksi yang sudah tersedia; bila diperlukan harus dirancang tersendiri dengan jejak lama/baru. |
| O01 | Default tidak mempercayai header IP klien. Limiter agregat IP, kegagalan akun lintas IP, dan operasi per-user memakai store terabstraksi. | Store bawaan tetap satu proses. Konfigurasi ingress, kapasitas kantor, dan backend bersama harus diverifikasi saat deployment. |

## Matriks aksi inti

| Aksi | Pelaku | Status/kondisi awal | Hasil |
| --- | --- | --- | --- |
| Buat master | Admin | Data awal valid | Kegiatan belum dimulai; target nol/periode kosong boleh menunggu pelengkapan |
| Claim | Operator aktif | Kegiatan belum selesai dan belum memiliki owner | Owner + assignment DITERIMA atomik; retry owner sama tidak menduplikasi assignment |
| Tugaskan/alihkan | Admin aktif | Kegiatan belum selesai; assignment tidak konflik | Owner + assignment baru konsisten; assignment lama dilepas; alasan pengalihan tercatat |
| Terima | Operator yang ditugaskan | Assignment DITUGASKAN dan owner cocok | DITERIMA tanpa perubahan owner |
| Lepas/hapus penugasan | Operator pemilik/Admin sesuai aksi | Assignment dan kegiatan cocok | Assignment dilepas/dihapus; owner terkait menjadi kosong, tanpa fallback |
| Lengkapi jadwal | Operator pemilik/Admin | Kegiatan belum selesai | Periode, jadwal, kontrak, pagu dan dimensi lolos invariant setelah row lock |
| Sesuaikan target | Operator pemilik/Admin | Target positif sudah ada | Alasan wajib, target tidak di bawah realisasi, alias targetVolume sama; baseline positif tidak berubah |
| Ajukan survei | Operator pemilik | DRAFT/PERLU_REVISI atau survei belum terkunci | SELESAI_SURVEY/MENUNGGU_VERIFIKASI sebagai kandidat review |
| Setujui/verifikasi | Admin | SELESAI_SURVEY/MENUNGGU_VERIFIKASI | DIVERIFIKASI + reviewer/waktu + riwayat |
| Minta revisi | Admin | SELESAI_SURVEY/MENUNGGU_VERIFIKASI | PERLU_REVISI + alasan/reviewer/riwayat; tidak dapat langsung disetujui |
| Tolak | Admin | SELESAI_SURVEY/MENUNGGU_VERIFIKASI | DRAFT + alasan keputusan di review/history |
| Konversi | Admin | DIVERIFIKASI tanpa metadata konversi/relasi legacy yang ambigu | Kegiatan, assignment opsional, link formal dan riwayat dalam satu transaksi |
| Lapor progres | Operator pemilik/Admin | Target positif, satuan cocok, kegiatan belum selesai | Capaian dibatasi target; key foto harus bukti draft milik uploader/resource |
| Ajukan biaya | Operator pemilik/Admin | Pagu telah ditetapkan dan sisa mencukupi | Biaya diajukan tanpa menaikkan penggunaan sebelum approval |
| Selesaikan | Operator pemilik/Admin | Target positif tercapai dan prasyarat penyelesaian terpenuhi | Status selesai terkunci; kebijakan penggunaan=pagu dipertahankan |

## Pemetaan A01–A32 terhadap implementasi

Status `Kode + regresi lokal` tidak berarti uji transaksi database nyata atau browser login penuh sudah dilakukan.

| ID | Status implementasi | Bukti utama |
| --- | --- | --- |
| A01 | Kode + regresi lokal | Login dikeluarkan dari cache idempotensi; `app/api/auth/login/route.ts`, `lib/http/route-handler.ts`, tes route-handler/security-mufakat-routes. |
| A02 | Kode + regresi lokal | `program-action.dto.ts` allowlist + public user select; tes program-actions-security memeriksa tidak ada passwordHash pada hasil action. |
| A03 | Kode + regresi lokal | `program.actions.ts` memvalidasi seluruh key, draft program/uploader/status dan HEAD MIME objek sebelum menulis; tes program-actions-security. |
| A04 | Kode + regresi lokal | Reset/update password dan pencabutan sesi target dilakukan atomik di `modules/users/user.repository.ts`; change-password diverifikasi ulang di transaksi auth; tes security-mufakat-auth/user-admin-followup. |
| A05 | Kode + regresi lokal | Akses induk advice/survey diperiksa sebelum child query; tes security-access-followup dan security-mufakat-access. |
| A06 | Kode + regresi lokal | Release assignment hanya ADMIN/OPERATOR, bypass hanya ADMIN; tes api-routes/security-access-followup. |
| A07 | Kode + regresi lokal | `lib/http/body-limit.ts` menghitung byte stream sebelum parser multipart; validasi ukuran/MIME/signature tetap ada, termasuk tanpa Content-Length; tes security-mufakat-http dan security-uploads-followup. |
| A08 | Kode + regresi lokal | Jalur dokumentasi link dan langsung memfilter status/deletedAt survei; link tujuan memeriksa akses kegiatan; program.repository dan survey-program-link service/repository. |
| A09 | Kode; deployment belum dibuktikan | `rate-limit.ts`, `rate-limit-store.ts`, `client-ip.ts`; tes spoofing, kapasitas, akun lintas IP, TTL dan pergantian store. Store bersama belum dipasang untuk deployment multi-instance. |
| A10 | Kode + regresi lokal | Lock seluruh Admin aktif dalam urutan stabil sebelum demotion/deactivation/delete; guard Admin terakhir di repository transaksi. Unit test bukan bukti concurrency MariaDB nyata. |
| A11 | Kode + regresi lokal | `program-mutation.guard.ts` + repository/actions memeriksa actor aktif, owner, status, target/realisasi dan pagu/penggunaan sesudah lock. |
| A12 | Kode + regresi lokal | PUT existing menggunakan normalizer invariant yang sama, menjaga field absen dan baseline, perubahan owner diarahkan ke PATCH tersinkron; tes program-upsert-security. |
| A13 | Kode + regresi lokal | Program row lock + single-owner policy; penugasan baru/pengalihan memeriksa status selesai sebelum mutasi assignment/owner; tes program-mufakat-transactions. Tidak ada constraint/migrasi massal yang mengubah data lama. |
| A14 | Kode + regresi lokal | Delete/release mencatat actor asli, memperbarui owner dalam transaksi, tanpa memilih assignment pengganti acak; tes security-access-followup/program-mufakat-transactions. |
| A15 | Kode + regresi lokal | `target` kanonis dan `targetVolume` alias; baseline positif immutable, alasan revisi dan history; normalizer server + ScheduleModal. |
| A16 | Kode + regresi lokal | Draft awal boleh nol; target yang sudah ditetapkan tidak dapat direvisi menjadi nol, termasuk melalui alias/pembulatan. Progres/completion tetap memerlukan target positif; tests program-mufakat-invariants/transactions. |
| A17 | Kode + regresi lokal | Target pertama wajib sama dengan hasil dimensi pada create maupun pelengkapan master melalui PATCH/PUT. Baseline historis dan revisi target beralasan dipertahankan; satuan/dimensi tidak boleh mengganti arti progres lama; tests program-mufakat-invariants/transactions. |
| A18 | Kode + regresi lokal | Client mempertahankan metadata yang sudah diupload; complete memakai namespace uploader, row lock dan pencarian key persis termasuk laporan CSV sesudah promosi sehingga retry tidak membuat draft baru. Discard hanya draft uploader. Tests progress-upload-mufakat/form-roundtrip-followup. |
| A19 | Kode + regresi lokal | Pagu nol/kurang menolak biaya sejak pengajuan; approval memeriksa ulang dalam transaksi; tests program-mufakat-transactions. |
| A20 | Kode + regresi lokal | Parser membedakan absen, string wajib dan nullable; form kosong dapat clear field kontrak opsional; tests form-roundtrip-followup/program-mufakat-invariants. |
| A21 | Kode + regresi lokal | Periode editable operator diteruskan kedua jalur simpan dan retry, masuk allowlist server; tests frontend-mufakat/program-security. |
| A22 | Kode + regresi lokal | Payload dimensi ditentukan satuan, tidak kategori; tests form-roundtrip-followup pada jalan/drainase/nonjalan. |
| A23 | Kode + regresi lokal | Hook meneruskan tinggi survei pada create/update; konversi menyimpan dimensi sumber; tests frontend-mufakat/survey-mufakat-service. |
| A24 | Kode + regresi lokal; concurrency DB belum diuji | Update memeriksa status/owner setelah FieldSurvey lock; review/verify mengunci sebelum pembacaan pertama dan mempertahankan transisi status bersyarat; convert membaca sumber setelah lock. Tests survey-mufakat-service memeriksa urutan lock, status berubah, penghapusan dan riwayat. |
| A25 | Kode + regresi lokal | Kategori/lokasi konversi baca-saja, dikirim sebagai sumber yang sama dan server mengambil survei terverifikasi; tests form-roundtrip-followup/survey-mufakat-ui. |
| A26 | Kode + regresi lokal | Operator aktif/role/soft-delete divalidasi; explicit null dipertahankan tanpa fallback tersembunyi; tests survey-mufakat-service/security-access-followup. |
| A27 | Kode + regresi lokal; data legacy ditahan | Status workflow bukan sekadar programId; programId dicadangkan untuk konversi, link formal dilindungi, legacy ambigu menghasilkan 409; tests survey-mufakat-links/service/UI. |
| A28 | Kode + regresi lokal | Shared policy untuk verify/review, alasan wajib dan tombol detail dirender; PERLU_REVISI harus diajukan ulang; tests survey-mufakat-service/UI. |
| A29 | Kode + regresi lokal | Status DIKONVERSI tetap indikator statistik/filter meski kegiatan terhapus; tidak membuka konversi ulang; tests survey-workflow-followup/survey-mufakat-ui. |
| A30 | Kode + regresi lokal | ReportsView menghitung kartu/tabel/ekspor dari array hasil filter yang sama. Operator hanya owner sendiri, tidak mencampur kegiatan belum ditugaskan; nilai nol tidak memakai fallback truthy. Tests frontend-mufakat/report-export. |
| A31 | Kode + regresi lokal | Validasi gabungan existing+PATCH untuk tanggal/kontrak/pagu; kode baru UUID, periode tidak hardcode, default tanggal berdasar periode; tests program-mufakat-invariants/frontend-mufakat. |
| A32 | Kode + regresi lokal + build | `unstable_rethrow` tetap mendahului pemetaan error aplikasi; tes next-controlflow-followup dan build lokal berhasil tanpa log kontrol prerender lama. |

## Audit lanjutan: tujuh temuan independen

Audit silang setelah checkpoint di atas menemukan tujuh regresi/integritas yang belum tertutup oleh checkpoint 423 tes. Seluruhnya sudah diperbaiki pada working tree ini dan memiliki regresi lokal:

| Temuan | Status setelah perbaikan | Bukti utama |
| --- | --- | --- |
| Operator tidak dapat membuka survei yang diminta revisi pada form yang sama | Selesai secara lokal | `SurveyView` memakai satu `useSurveyForm` dan satu state tab; `SurveyFormSection` menerima instance tersebut. Tes `operator-survey-ui` memeriksa ID, kode, dimensi, dan perpindahan tab. |
| Asosiasi kegiatan mengirim `programId` terlarang dan error simpan ditelan | Selesai secara lokal | Asosiasi biasa memakai `SurveyProgramLink` bertipe `RELATED`; kegagalan create/link/upload dilempar kembali tanpa reset state. `savedSurveyIds` membuat retry melanjutkan row yang sudah dibuat. Tes `frontend-mufakat` memeriksa payload dan retry. |
| Periode kosong kembali menjadi 2026 setelah reload | Selesai secara lokal | Mapper mengubah periode null/tidak dikirim menjadi string kosong, bukan fallback kalender. Tes `api-mappers` mencakup undefined, null, kosong, dan periode non-2026. |
| Konversi melewati invariant satuan/baseline/dimensi | Selesai secara lokal | Konversi memvalidasi satuan terhadap survey terkunci dan memakai `normalizeProgramMutation` sebelum create. Tes `survey-mufakat-service` dan `program-mufakat-invariants` mencakup mismatch serta dimensi tidak lengkap. |
| Baseline positif tanpa dimensi dapat ditanam lewat create | Selesai secara lokal | Normalizer meminta seluruh dimensi positif ketika `targetAwal` positif, termasuk saat target berjalan nol. Tes regresi create/upsert mencakup jalur bypass ini. |
| Otorisasi asosiasi rentan TOCTOU saat owner berubah | Selesai secara lokal | Create mengunci FieldSurvey lalu Program sebelum membaca ownership, lalu memeriksa owner setelah lock. Delete membaca ulang relasi setelah lock survey. Tes `survey-mufakat-links` mencakup owner lama, owner program, resource hilang, urutan lock, dan relasi konversi. |
| Alasan revisi/penolakan tidak sampai ke operator | Selesai secara lokal | Operator memuat review melalui endpoint parent-authorized dan menampilkan catatan pada detail serta form edit. Client membaca bentuk respons aktual `{ reviews, history }`; tes UI memakai bentuk HTTP tersebut. |

Asosiasi biasa juga dikembalikan pada DTO survey melalui `programLinks` agar pilihan tetap terlihat ketika survei dibuka kembali setelah reload. Relasi `CONVERTED_TO_PROGRAM` tidak diperlakukan sebagai asosiasi biasa.

## Tindak lanjut audit 1 Desember 2026

Analisis ulang menemukan tiga celah validasi yang dapat direproduksi dengan fixture lokal dan satu ketidaksesuaian mekanisme review terhadap uraian sebelumnya. Perbaikan dibatasi pada kode domain, tes regresi terkait, dan dokumentasi; tidak mengubah implementasi periode, schema/migrasi, atau data nyata.

| Temuan | Penyelesaian | Tingkat bukti |
| --- | --- | --- |
| Endpoint assignment langsung dapat mengalihkan owner kegiatan selesai | `assignProgramOwner` memeriksa status Program yang telah dikunci, sebelum membaca/melepas assignment lama, membuat assignment baru, atau memperbarui owner. Pelanggaran ditolak 409 `PROGRAM_COMPLETED`. | Kode + regresi lokal: penugasan pertama dan pengalihan sama-sama ditolak ketika status menjadi selesai saat menunggu lock; tidak ada penulisan owner/assignment/audit. |
| Pelengkapan master awal menerima target 100 untuk dimensi bervolume 24 | `normalizeProgramMutation` mewajibkan target sama dengan hasil dimensi ketika baseline pertama ditetapkan, termasuk PATCH/PUT dan alias targetVolume. Alasan revisi tidak dapat melewati aturan penetapan pertama. | Kode + regresi lokal: mismatch ditolak sebelum persistensi; target 24 tetap menyimpan baseline/alias 24 beserta riwayatnya. Revisi target setelah baseline terbentuk tetap diperbolehkan dengan alasan. |
| Target positif dapat direset ke nol ketika realisasi nol | Revisi target nol ditolak jika target/baseline positif telah ada. Input target positif yang membulat ke nol pada presisi tiga desimal juga ditolak. | Kode + regresi lokal: PATCH/PUT, alias targetVolume, target sangat kecil, dan batas tersimpan 0,001. Draft awal nol dan simpan catatan legacy tanpa perubahan target tetap diperbolehkan; baseline historis tidak ditimpa. |
| Review/verify belum mengambil row lock sebelum pembacaan pertama | Review kini mengambil FieldSurvey `FOR UPDATE` sebelum `findFirst`, selaras dengan penulis edit/konversi. Transisi bersyarat berdasarkan status tetap dipakai. | Kode + regresi lokal: urutan lock/read/transition, perubahan status/penghapusan saat menunggu lock, dan status asal riwayat. Belum merupakan bukti concurrency database nyata atau proteksi versi konten yang ditinjau di browser. |

### Verifikasi pembaruan

- Ditambahkan 28 kasus regresi; tes penolakan celah dijalankan sebelum perbaikan kode.
- Regresi terkait: `npx vitest run tests/program-mufakat-invariants.test.ts tests/program-mufakat-transactions.test.ts tests/survey-mufakat-service.test.ts tests/survey-workflow-followup.test.ts`: **4 file, 166 tes lulus**.
- Suite lengkap `npm run test`: **37 file, 482 tes lulus, 2 tes gagal**. Dua kegagalan yang sama sudah ada sebelum perubahan ini dan khusus mengharapkan periode editable/operator-selected: `form-roundtrip-followup.test.ts` — `lets the operator submit the editable activity period`; `frontend-mufakat.test.ts` — `keeps the operator-selected period independent of execution date defaults`. Keduanya tidak dihapus, dilewati, atau diubah karena periode di luar scope. Status suite lengkap masih gagal sampai ekspektasi periode diselaraskan oleh penanggung jawabnya.
- `npx tsc --noEmit --incremental false -p .`: exit 0.
- `npm run lint`: exit 0; **0 error, 122 warning**.
- `npm run build`: **belum lulus pada lingkungan pemeriksaan ini**. Turbopack berhenti ketika worker pemroses CSS mencoba membuka port lokal (`Operation not permitted`). Pengulangan dengan izin eksekusi di luar sandbox menghasilkan kendala yang sama. Tidak mengubah konfigurasi build atau menganggap hasil build historis sebagai bukti build terbaru.
- `git diff --check`: exit 0.

### Batas hasil dan pekerjaan tersisa

- Tidak menjalankan concurrency pada database uji atau alur browser terautentikasi pada tindak lanjut ini. Pengujian review versus edit/konversi serta assignment versus penyelesaian masih perlu dijalankan pada database uji terisolasi.
- Penguncian review menjamin validasi transaksi membaca keadaan setelah lock; tidak membuktikan konten di layar reviewer belum berubah sejak halaman dibuka. Jika dibutuhkan jaminan itu, rancang pemeriksaan versi terpisah.
- Store limiter/idempotensi bersama untuk deployment beberapa worker/instance belum dipasang. Prasyarat deployment di bawah tetap berlaku.
- Tidak melakukan migrasi, seed, cleanup legacy, atau mutasi database/storage nyata.

## Bukti verifikasi lokal sebelumnya (riwayat)

Angka berikut berasal dari checkpoint sebelum pembaruan 1 Desember 2026, bukan hasil verifikasi terbaru:

- `npm run openapi:generate`: berhasil; schema dan generated client sinkron untuk metadata revisi/assignment, konversi dan status survei.
- `npx tsc --noEmit -p .`: exit 0.
- `npm run test`: 37 file, 454 tes lulus.
- `npm run lint`: exit 0; 0 error, 122 warning. Warning lama tidak dibersihkan sebagai refactor di luar scope.
- `npm run build`: exit 0; Next 16.4.6 berhasil compile, TypeScript, prerender 27/27, tanpa log `HANGING_PROMISE_REJECTION`/`NEXT_PRERENDER_INTERRUPTED` yang dilaporkan baseline lama.
- `git diff --check`: exit 0.
- Smoke HTTP terhadap server produksi lokal: `/` dan `/api/openapi` 200; history kegiatan, review survei dan status-history tanpa sesi semuanya 401, bukan kebocoran child data.
- Browser nyata: landing berhasil dirender; tombol Login membuka form identitas/password. Tidak login memakai akun nyata dan tidak mengirim mutasi database/storage.

## Prasyarat deployment dan uji integrasi yang belum dilakukan

1. Tetapkan `TRUSTED_CLIENT_IP_HEADER` hanya bila ingress benar-benar menimpa header menjadi satu IP tervalidasi dan akses langsung ke proses aplikasi diblokir. Tanpa konfigurasi ini request anonim memakai bucket konservatif `unknown`; aman dari spoofing tetapi dapat membatasi banyak pengguna sekaligus.
2. Batas bawaan `LOGIN_IP_MAX_ATTEMPTS=60` per menit perlu divalidasi terhadap kebutuhan kantor. Jangan menaikkan batas tanpa pengukuran.
3. Store memory limiter dan idempotensi tidak cukup untuk beberapa worker/instance. Adapter limiter bersama harus mengimplementasikan operasi atomik dan dipasang pada setiap worker melalui `setRateLimitStore`; belum ada bukti backend bersama terpasang pada deployment pengguna.
4. Jalankan concurrency terhadap database uji terisolasi: dua Admin terakhir, dua claim/assignment bersamaan, PATCH bersamaan dengan biaya/progres/selesai, review versus edit/konversi, serta retry complete foto bersamaan. Mock transaksi hanya membuktikan urutan pemanggilan dan penolakan fixture.
5. Jalankan alur browser terautentikasi di staging dengan data uji: simpan → reload periode/nullable/dimensi; revisi/tolak/ajukan ulang; konversi tanpa operator; laporan/filter/ekspor; upload satu/banyak foto → history → reload dan pengunduhan.
6. Tinjau assignment lama konflik, programId survei legacy ambigu, dan draft upload duplikat melalui proses Admin yang disetujui. Tidak ada cleanup otomatis, migrasi, seed, perubahan rahasia, atau mutasi data nyata pada pekerjaan ini.

Kebijakan realisasi saat pelaporan dan penggunaan=pagu saat selesai dipertahankan. Perubahan makna keuangan/QA progres tidak disisipkan sebagai efek samping audit.
