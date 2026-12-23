export const openapiDocument = {
  openapi: "3.1.0",
  info: {
    title: "SIMP-Kuningan API",
    version: "1.0.0",
    description: "Backend API untuk monitoring program permukiman Kabupaten Kuningan.",
  },
  servers: [{ url: "/api", description: "Current application", variables: {} }],
  tags: [
      { name: "Auth", description: "Autentikasi dan session" },
      { name: "Users", description: "Manajemen pengguna" },
      { name: "Programs", description: "Program dan progres kegiatan" },
      { name: "Surveys", description: "Survey lapangan" },
      { name: "Advice", description: "Saran dan arahan pimpinan" },
      { name: "Reports", description: "Ringkasan laporan" },
      { name: "Storage", description: "File upload dan storage" },
      { name: "Reference Data", description: "Master data untuk form" },
    ],
  components: {
    parameters: {
      OperationKey: {
        name: "Idempotency-Key", in: "header", required: false,
        description: "Pakai ID yang sama hanya saat mengirim ulang operasi yang sama.",
        schema: { type: "string", pattern: "^[!-~]{1,128}$" },
      },
      Id: { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } },
      StringId: { name: "id", in: "path", required: true, schema: { type: "string", minLength: 1 } },
      Search: { name: "search", in: "query", required: false, schema: { type: "string" } },
      Status: { name: "status", in: "query", required: false, schema: { type: "string" } },
      Page: { name: "page", in: "query", required: false, schema: { type: "integer", minimum: 1, default: 1 } },
      PageSize: { name: "pageSize", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
    },
    securitySchemes: {
      sessionCookie: { type: "apiKey", in: "cookie", name: "kp_session" },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              details: {},
            },
          },
        },
      },
      PaginationMeta: {
        type: "object",
        required: ["page", "pageSize", "skip", "total", "totalPages"],
        properties: {
          page: { type: "integer", minimum: 1 },
          pageSize: { type: "integer", minimum: 1, maximum: 100 },
          skip: { type: "integer", minimum: 0 },
          total: { type: "integer", minimum: 0 },
          totalPages: { type: "integer", minimum: 0 },
        },
      },
      User: {
        type: "object",
        properties: {
          id: { type: "integer", example: 1 },
          nama: { type: "string" },
          email: { type: "string", format: "email" },
          role: { type: "string", enum: ["ADMIN", "OPERATOR", "PIMPINAN"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      ScheduleDate: {
        oneOf: [{ type: "string", format: "date" }, { type: "string", format: "date-time" }, { type: "null" }],
      },
      SurveyVersion: { type: "string", format: "date-time", description: "Salin updatedAt persis dari versi survei yang ditinjau." },
      Program: {
        type: "object",
        properties: {
          id: { type: "integer" },
          kode: { type: "string" },
          nama: { type: "string" },
          kategori: { type: "string" },
          lokasi: { type: "string" },
          kecamatan: { type: "string", nullable: true },
          desaKelurahan: { type: "string", nullable: true },
          periode: { type: "string" },
          satuan: { type: "string" },
          target: { type: "number" },
          realisasi: { type: "number" },
          status: { type: "string", enum: ["BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN", "SELESAI_DIKERJAKAN"] },
          pagu: { type: "number" },
          penggunaan: { type: "number" },
          operatorPengelolaId: { type: ["integer", "null"] },
          tanggalMulai: { type: ["string", "null"], format: "date-time" },
          tanggalSelesai: { type: ["string", "null"], format: "date-time", description: "Jadwal selesai. Waktu penyelesaian aktual ada pada riwayat." },
        },
      },
      Survey: {
        type: "object",
        required: ["updatedAt"],
        properties: {
          updatedAt: { type: "string", format: "date-time" },
          id: { type: "string" },
          kodeSurvey: { type: "string" },
          tanggal: { type: "string", format: "date-time" },
          submittedAt: { type: ["string", "null"], format: "date-time", description: "Waktu pengajuan terakhir untuk verifikasi admin, jika tercatat." },
          surveyor: { type: "string" },
          namaKegiatan: { type: "string" },
          kategori: { type: "string" },
          kondisi: { type: "string", enum: ["BAIK", "RUSAK_RINGAN", "RUSAK_SEDANG", "RUSAK_BERAT"] },
          tingkatUrgensi: { type: "string", enum: ["RENDAH", "SEDANG", "TINGGI_MENDESAK"] },
          status: {
            type: "string",
            enum: [
              "DRAFT",
              "SELESAI_SURVEY",
              "MENUNGGU_VERIFIKASI",
              "PERLU_REVISI",
              "DIVERIFIKASI",
              "DIKONVERSI",
            ],
          },
        },
      },
      Advice: {
        type: "object",
        properties: {
          id: { type: "string" },
          idKegiatan: { type: "integer" },
          namaKegiatan: { type: "string" },
          identitasPimpinan: { type: "string" },
          pimpinanId: { type: ["integer", "null"] },
          operatorPenerima: { type: "string" },
          isi: { type: "string" },
          status: { type: "string" },
          tanggal: { type: "string", format: "date-time" },
        },
      },
      LoginInput: {
        type: "object",
        required: ["email", "password"],
        properties: { email: { type: "string", format: "email" }, password: { type: "string", minLength: 1 } },
      },
      AuthResponse: {
        type: "object",
        required: ["accessToken", "user", "expiresAt"],
        properties: {
          accessToken: { type: "string", description: "JWT access token; juga dikirim sebagai cookie kp_session." },
          user: { $ref: "#/components/schemas/User" },
          expiresAt: { type: "string", format: "date-time" },
        },
      },
      UserInput: {
        type: "object",
        required: ["nama", "email", "role", "password"],
        properties: {
          nama: { type: "string", minLength: 1 },
          email: { type: "string", format: "email" },
          role: { type: "string", enum: ["Admin", "Operator", "Pimpinan"] },
          password: { type: "string", minLength: 1 },
        },
      },
      UserUpdateInput: {
        type: "object",
        properties: {
          nama: { type: "string", minLength: 1 },
          email: { type: "string", format: "email" },
          role: { type: "string", enum: ["Admin", "Operator", "Pimpinan"] },
          password: { type: "string", minLength: 8, maxLength: 255 },
        },
        minProperties: 1,
      },
      ProgramInput: {
        type: "object",
        required: ["kode", "nama", "kategori", "lokasi", "periode", "satuan", "target"],
        properties: {
          kode: { type: "string" },
          nama: { type: "string" },
          kategori: { type: "string" },
          lokasi: { type: "string" },
          periode: { type: "string" },
          satuan: { type: "string" },
          target: { type: "number", minimum: 0 },
          pagu: { type: "number", minimum: 0 },
          targetAwal: { type: "number", minimum: 0, description: "Baseline historis; immutable setelah positif." },
          targetVolume: { type: "number", minimum: 0, description: "Alias target kanonis; nilainya harus sama bila keduanya dikirim." },
          operatorPengelolaId: { type: ["integer", "null"], minimum: 1 },
          panjang: { type: ["number", "null"], minimum: 0 },
          lebarJalan: { type: ["number", "null"], minimum: 0 },
          tinggi: { type: ["number", "null"], minimum: 0 },
          tanggalMulai: { $ref: "#/components/schemas/ScheduleDate" },
          tanggalSelesai: { $ref: "#/components/schemas/ScheduleDate" },
        },
      },
      ProgramUpdateInput: {
        type: "object",
        minProperties: 1,
        properties: {
          nama: { type: "string" },
          kategori: { type: "string" },
          lokasi: { type: "string" },
          periode: { type: "string" },
          satuan: { type: "string" },
          target: { type: "number", minimum: 0 },
          pagu: { type: "number", minimum: 0 },
          targetVolume: { type: "number", minimum: 0, description: "Alias target kanonis." },
          targetAwal: { type: "number", minimum: 0, description: "Hanya penetapan awal; baseline positif tidak dapat diubah." },
          targetChangeReason: { type: "string", minLength: 1, description: "Wajib untuk perubahan target positif yang telah ditetapkan; dicatat di riwayat." },
          operatorPengelolaId: { type: "integer", minimum: 1, nullable: true, description: "Hanya Admin; perubahan owner eksplisit." },
          assignmentNotes: { type: "string", minLength: 1, description: "Alasan alih penugasan; wajib saat mengganti/melepas owner yang ada." },
          nilaiKontrak: { type: "number", minimum: 0, nullable: true },
          penyedia: { type: "string", nullable: true },
          direktur: { type: "string", nullable: true },
          noKontrak: { type: "string", nullable: true },
          tanggalMulai: { $ref: "#/components/schemas/ScheduleDate" },
          tanggalSelesai: { $ref: "#/components/schemas/ScheduleDate" },
          panjang: { type: "number", minimum: 0, nullable: true },
          lebarJalan: { type: "number", minimum: 0, nullable: true },
          tinggi: { type: "number", minimum: 0, nullable: true },
        },
      },
      SurveyInput: {
        type: "object",
        description: "Pengajuan memerlukan satuan dan dimensi atau jumlah positif. Kirim null untuk menghapus nilai opsional. Status foto mengikuti bukti yang tersimpan.",
        required: ["tanggal", "surveyor", "namaKegiatan", "kategori", "kecamatan", "desaKelurahan", "detailLokasi", "uraianTemuan"],
        properties: {
          kodeSurvey: { type: "string" },
          tanggal: { type: "string", format: "date" },
          surveyor: { type: "string" },
          namaKegiatan: { type: "string" },
          kategori: { type: "string" },
          kecamatan: { type: "string" },
          desaKelurahan: { type: "string" },
          detailLokasi: { type: "string" },
          kondisi: { type: "string", enum: ["BAIK", "RUSAK_RINGAN", "RUSAK_SEDANG", "RUSAK_BERAT"] },
          tingkatUrgensi: { type: "string", enum: ["RENDAH", "SEDANG", "TINGGI_MENDESAK"] },
          uraianTemuan: { type: "string" },
          rekomendasi: { type: ["string", "null"] },
          panjang: { type: ["number", "null"], minimum: 0 },
          lebar: { type: ["number", "null"], minimum: 0 },
          tinggi: { type: ["number", "null"], minimum: 0 },
          luasVolume: { type: ["number", "null"], minimum: 0 },
          satuan: { type: ["string", "null"] },
          koordinat: { type: ["string", "null"] },
          tipeKonstruksi: { type: ["string", "null"] },
          kontakPendamping: { type: ["string", "null"] },
          fotoUrl: { type: ["string", "null"] },
          estimasiBiaya: { type: ["number", "null"], minimum: 0 },
          status: { type: "string", enum: ["DRAFT", "SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"] },
        },
      },
      SurveyUpdateInput: {
        type: "object",
        description: "Pengajuan memerlukan satuan dan dimensi atau jumlah positif. Kirim null untuk menghapus nilai opsional. Status foto mengikuti bukti yang tersimpan.",
        minProperties: 1,
        properties: {
          kodeSurvey: { type: "string" },
          tanggal: { type: "string", format: "date" },
          surveyor: { type: "string" },
          namaKegiatan: { type: "string" },
          kategori: { type: "string" },
          kecamatan: { type: "string" },
          desaKelurahan: { type: "string" },
          detailLokasi: { type: "string" },
          kondisi: { type: "string", enum: ["BAIK", "RUSAK_RINGAN", "RUSAK_SEDANG", "RUSAK_BERAT"] },
          tingkatUrgensi: { type: "string", enum: ["RENDAH", "SEDANG", "TINGGI_MENDESAK"] },
          uraianTemuan: { type: "string" },
          rekomendasi: { type: ["string", "null"], description: "Kirim teks kosong atau null untuk menghapus rekomendasi. Abaikan jika tidak berubah." },
          panjang: { type: ["number", "null"], minimum: 0 },
          lebar: { type: ["number", "null"], minimum: 0 },
          tinggi: { type: ["number", "null"], minimum: 0 },
          luasVolume: { type: ["number", "null"], minimum: 0 },
          satuan: { type: ["string", "null"] },
          koordinat: { type: ["string", "null"] },
          tipeKonstruksi: { type: ["string", "null"] },
          kontakPendamping: { type: ["string", "null"] },
          fotoUrl: { type: ["string", "null"] },
          estimasiBiaya: { type: ["number", "null"], minimum: 0 },
          status: { type: "string", enum: ["DRAFT", "SELESAI_SURVEY", "MENUNGGU_VERIFIKASI"] },
        },
      },
      AdviceInput: {
        type: "object",
        required: ["idKegiatan", "namaKegiatan", "operatorPenerima", "isi"],
        properties: {
          idKegiatan: { type: "integer", minimum: 1 },
          namaKegiatan: { type: "string" },
          operatorPenerima: { type: "string" },
          operatorId: { type: "integer", minimum: 1, nullable: true },
          isi: { type: "string" },
        },
      },
      AdviceStatusInput: {
        type: "object",
        required: ["status"],
        properties: {
          status: {
            type: "string",
            enum: ["BELUM_DITINDAKLANJUTI", "SUDAH_DITINDAKLANJUTI"],
          },
        },
      },
      ProgressInput: {
        type: "object",
        required: ["tanggal", "tahap", "nilai", "satuan", "keterangan", "status"],
        properties: {
          tanggal: { type: "string", format: "date" },
          tahap: { type: "string" },
          nilai: { type: "number", minimum: 0 },
          satuan: { type: "string" },
          keterangan: { type: "string" },
          foto: { type: "boolean", description: "Jika true, storageKey wajib disertakan." },
          storageKey: { $ref: "#/components/schemas/PhotoKeys" },
          status: { type: "string", enum: ["BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN"] },
        },
      },
      PhotoKeys: { type: "string", description: "Satu sampai tiga kunci foto progres yang sudah diunggah dan dikonfirmasi, dipisahkan dengan koma." },
      CompleteInput: {
        type: "object",
        properties: {
          foto: { type: "boolean", description: "Jika true, storageKey wajib disertakan." },
          storageKey: { $ref: "#/components/schemas/PhotoKeys" },
        },
      },
      UploadMetadata: {
        type: "object", required: ["originalName", "mimeType", "fileSize"],
        properties: {
          originalName: { type: "string", maxLength: 255 }, mimeType: { type: "string" },
          fileSize: { type: "integer", minimum: 1, maximum: 10485760 },
        },
      },
      PresignUpload: {
        allOf: [
          { $ref: "#/components/schemas/UploadMetadata" },
          { type: "object", required: ["action"], properties: { action: { type: "string", const: "presign" } } },
        ],
      },
      CompletedUpload: {
        allOf: [
          { $ref: "#/components/schemas/UploadMetadata" },
          { type: "object", required: ["storageKey"], properties: { storageKey: { type: "string" } } },
        ],
      },
      CostInput: {
        type: "object",
        required: ["tanggal", "uraian", "nominal"],
        properties: {
          tanggal: { type: "string", format: "date" },
          uraian: { type: "string" },
          nominal: { type: "number", minimum: 0 },
          bukti: { type: "boolean" },
          document: { $ref: "#/components/schemas/CompletedUpload" },
        },
      },
      ReportSummary: {
        type: "object", required: ["filters", "count", "byStatus", "totals", "byUnit"],
        properties: {
          filters: { type: "object", additionalProperties: { type: "string" } },
          count: { type: "integer" },
          byStatus: { type: "array", items: {
            type: "object", required: ["status", "_count"], properties: {
              status: { type: "string" },
              _count: { type: "object", required: ["_all"], properties: { _all: { type: "integer" } } },
            },
          } },
          totals: { type: "object", required: ["_sum"], properties: {
            _sum: { type: "object", required: ["pagu", "penggunaan"], properties: {
              pagu: { type: ["number", "null"] }, penggunaan: { type: ["number", "null"] },
            } },
          } },
          byUnit: { type: "array", description: "Volume per satuan. Kilometer dikonversi ke meter.", items: {
            type: "object", required: ["satuan", "target", "realisasi"], properties: {
              satuan: { type: "string" }, target: { type: "number" }, realisasi: { type: "number" },
            },
          } },
        },
      },
      ProgramAssignment: {
        type: "object",
        properties: {
          id: { type: "integer" },
          programId: { type: "integer" },
          operatorId: { type: "integer" },
          assignedById: { type: "integer", nullable: true },
          status: { type: "string", enum: ["DITUGASKAN", "DITERIMA", "DITOLAK", "DILEPAS"] },
          notes: { type: "string", nullable: true },
          assignedAt: { type: "string", format: "date-time" },
          acceptedAt: { type: "string", format: "date-time", nullable: true },
          releasedAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      ProgramHistory: {
        type: "object",
        properties: {
          id: { type: "integer" },
          programId: { type: "integer" },
          tanggal: { type: "string", format: "date-time" },
          tahap: { type: "string" },
          nilai: { type: "number" },
          satuan: { type: "string" },
          keterangan: { type: "string" },
          foto: { type: "boolean" },
          penginput: { type: "string" },
          status: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      ProgramProgress: {
        type: "object",
        properties: {
          id: { type: "integer" },
          programId: { type: "integer" },
          tanggal: { type: "string", format: "date-time" },
          tahap: { type: "string" },
          volume: { type: "number" },
          satuan: { type: "string" },
          persentase: { type: "number", nullable: true },
          keterangan: { type: "string" },
          status: { type: "string", enum: ["DRAFT", "DIAJUKAN", "DIVERIFIKASI", "DITOLAK"] },
          verifiedAt: { type: "string", format: "date-time", nullable: true },
          rejectionReason: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      ProgramCost: {
        type: "object",
        properties: {
          id: { type: "integer" },
          programId: { type: "integer" },
          tanggal: { type: "string", format: "date-time" },
          uraian: { type: "string" },
          nominal: { type: "number" },
          input: { type: "string" },
          bukti: { type: "boolean" },
          kategori: { type: "string", nullable: true },
          status: { type: "string", enum: ["DRAFT", "DIAJUKAN", "DIVERIFIKASI", "DITOLAK"] },
          verifiedAt: { type: "string", format: "date-time", nullable: true },
          rejectionReason: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      ProgramCostDocument: {
        type: "object",
        properties: {
          id: { type: "string" },
          costId: { type: "integer" },
          storageKey: { type: "string" },
          originalName: { type: "string" },
          mimeType: { type: "string" },
          fileSize: { type: "integer" },
          url: { type: "string", format: "uri" },
          uploadedById: { type: "integer", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      SurveyPhoto: {
        type: "object",
        properties: {
          id: { type: "string" },
          surveyId: { type: "string" },
          storageKey: { type: "string" },
          originalName: { type: "string" },
          mimeType: { type: "string" },
          fileSize: { type: "integer" },
          url: { type: "string", format: "uri" },
          caption: { type: "string", nullable: true },
          latitude: { type: "number", nullable: true },
          longitude: { type: "number", nullable: true },
          uploadedById: { type: "integer", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      SurveyReview: {
        type: "object",
        properties: {
          id: { type: "string" },
          surveyId: { type: "string" },
          reviewerId: { type: "integer" },
          decision: { type: "string", enum: ["DISETUJUI", "DITOLAK", "PERLU_REVISI"] },
          notes: { type: "string", nullable: true },
          reviewedAt: { type: "string", format: "date-time" },
        },
      },
      SurveyStatusHistory: {
        type: "object",
        properties: {
          id: { type: "integer" },
          surveyId: { type: "string" },
          fromStatus: { type: "string", nullable: true },
          toStatus: { type: "string" },
          changedById: { type: "integer", nullable: true },
          reason: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      SurveyProgramLink: {
        type: "object",
        properties: {
          id: { type: "string" },
          surveyId: { type: "string" },
          programId: { type: "integer" },
          linkedById: { type: "integer", nullable: true },
          relationType: { type: "string" },
          linkedAt: { type: "string", format: "date-time" },
        },
      },
      AdviceReply: {
        type: "object",
        properties: {
          id: { type: "string" },
          adviceId: { type: "string" },
          authorId: { type: "integer" },
          isi: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
    },
  },
  paths: {
    "/public/programs": {
      get: {
        tags: ["Programs"],
        summary: "Daftar program berjalan/selesai dengan dokumentasi, terbaru lebih dahulu",
        parameters: [
          { $ref: "#/components/parameters/Page" },
          { $ref: "#/components/parameters/PageSize" },
          { name: "status", in: "query", required: false, schema: { type: "string", enum: ["BELUM_DIKERJAKAN", "SEDANG_DIKERJAKAN", "SELESAI_DIKERJAKAN"] } },
          { name: "kecamatan", in: "query", required: false, schema: { type: "string" } },
          { name: "search", in: "query", required: false, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Daftar program publik" } },
      },
    },
    "/public/documentation": {
      get: {
        tags: ["Programs"],
        summary: "Dokumentasi foto kegiatan untuk halaman publik",
        security: [{ sessionCookie: [] }],
        responses: { "200": { description: "Daftar dokumentasi foto kegiatan" } },
      },
    },
    "/surveys/{id}/photos/presign": {
      post: { tags: ["Surveys"], summary: "Buat URL upload foto langsung ke object storage", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/StringId" }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["originalName", "mimeType", "fileSize"], properties: { originalName: { type: "string" }, mimeType: { type: "string" }, fileSize: { type: "integer", minimum: 1 } } } } } }, responses: { "200": { description: "Presigned upload URL" } } },
    },
    "/surveys/{id}/photos/complete": {
      post: { tags: ["Surveys"], summary: "Simpan metadata foto setelah direct upload selesai", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/StringId" }], responses: { "201": { description: "Foto terdaftar" } } },
    },
    "/surveys/photos/{photoId}/download": {
      get: { tags: ["Surveys"], summary: "Buat URL preview/download foto private", security: [{ sessionCookie: [] }], parameters: [{ name: "photoId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Presigned download URL" } } },
    },
    "/costs/{costId}/documents/presign": {
      post: { tags: ["Programs"], summary: "Buat URL upload dokumen biaya langsung ke object storage", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/Id" }], responses: { "200": { description: "Presigned upload URL" } } },
    },
    "/costs/{costId}/documents/complete": {
      post: { tags: ["Programs"], summary: "Simpan metadata dokumen biaya setelah direct upload selesai", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/Id" }], responses: { "201": { description: "Dokumen terdaftar" } } },
    },
    "/costs/{costId}/documents/{documentId}/download": {
      get: { tags: ["Programs"], summary: "Buat URL preview/download dokumen private", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/Id" }, { name: "documentId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Presigned download URL" } } },
    },
    "/auth/profile": {
      patch: { tags: ["Auth"], summary: "Ubah profil sendiri", security: [{ sessionCookie: [] }], responses: { "200": { description: "Profil diperbarui" } } },
    },
    "/auth/change-password": {
      post: { tags: ["Auth"], summary: "Ubah password sendiri", security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["currentPassword", "newPassword"], properties: { currentPassword: { type: "string", minLength: 8 }, newPassword: { type: "string", minLength: 8 } } } } } }, responses: { "200": { description: "Password diubah" } } },
    },
    "/users/{id}/reset-password": {
      post: { tags: ["Users"], summary: "Admin reset password pengguna", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/Id" }], responses: { "200": { description: "Password direset" } } },
    },
    "/reference-data/categories": { get: { tags: ["Reference Data"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Kategori program" } } } },
    "/reference-data/units": { get: { tags: ["Reference Data"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Satuan" } } } },
    "/reference-data/periods": { get: { tags: ["Reference Data"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Periode aktif" } } } },
    "/reference-data/districts": { get: { tags: ["Reference Data"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Kecamatan" } } } },
    "/reference-data/villages": { get: { tags: ["Reference Data"], security: [{ sessionCookie: [] }], parameters: [{ name: "kecamatanId", in: "query", required: true, schema: { type: "integer", minimum: 1 } }], responses: { "200": { description: "Desa/kelurahan" } } } },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login",
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/LoginInput" } } } },
        responses: {
          "200": {
            description: "Login berhasil",
            content: { "application/json": { schema: { type: "object", properties: { data: { $ref: "#/components/schemas/AuthResponse" } } } } },
          },
          "400": { description: "Payload tidak valid", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "401": { description: "Credential salah", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "429": { description: "Terlalu banyak percobaan", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        },
      },
    },
    "/auth/logout": { post: { tags: ["Auth"], summary: "Logout", security: [{ sessionCookie: [] }], responses: { "200": { description: "Logout berhasil" } } } },
    "/auth/me": { get: { tags: ["Auth"], summary: "User aktif", security: [{ sessionCookie: [] }], responses: { "200": { description: "User aktif" } } } },
    "/health": { get: { tags: ["Auth"], summary: "Application health", responses: { "200": { description: "Application is running" } } } },
    "/ready": { get: { tags: ["Auth"], summary: "Application readiness", responses: { "200": { description: "Configuration and database are ready" }, "503": { description: "Application is not ready" } } } },
    "/users": {
      get: { tags: ["Users"], summary: "Daftar user", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/Page" }, { $ref: "#/components/parameters/PageSize" }], responses: { "200": { description: "Daftar user" } } },
      post: { tags: ["Users"], summary: "Tambah user", security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/UserInput" } } } }, responses: { "201": { description: "User dibuat" } } },
    },
    "/users/{id}": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      get: { tags: ["Users"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Detail user" } } },
      patch: { tags: ["Users"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/UserUpdateInput" } } } }, responses: { "200": { description: "User diubah" } } },
      delete: { tags: ["Users"], security: [{ sessionCookie: [] }], responses: { "200": { description: "User dihapus" } } },
    },
    "/programs": {
      get: { tags: ["Programs"], summary: "Daftar program", security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/Search" }, { $ref: "#/components/parameters/Status" }, { $ref: "#/components/parameters/Page" }, { $ref: "#/components/parameters/PageSize" }], responses: { "200": { description: "Daftar program" } } },
      post: {
        tags: ["Programs"], summary: "Tambah program", security: [{ sessionCookie: [] }],
        parameters: [{ $ref: "#/components/parameters/OperationKey" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ProgramInput" } } } },
        responses: {
          "201": { description: "Program dibuat", content: { "application/json": { schema: {
            type: "object", required: ["data"], properties: { data: {
              type: "object", required: ["program", "created"], properties: {
                program: { $ref: "#/components/schemas/Program" }, created: { type: "boolean", const: true },
              },
            } },
          } } } },
          "400": { description: "Data kegiatan tidak valid" }, "409": { description: "Kode sudah digunakan atau permintaan masih diproses" },
        },
      },
      put: { tags: ["Programs"], summary: "Buat atau perbarui program berdasarkan kode", security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ProgramInput" } } } }, responses: { "200": { description: "Program diperbarui" }, "201": { description: "Program dibuat" } } },
    },
    "/programs/{id}": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      get: { tags: ["Programs"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Detail program" } } },
      patch: { tags: ["Programs"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ProgramUpdateInput" } } } }, responses: { "200": { description: "Program diubah" } } },
      delete: { tags: ["Programs"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Program dihapus" } } },
    },
    "/programs/{id}/claim": { post: { tags: ["Programs"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Program diambil operator" } } } },
    "/programs/{id}/progress": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      get: { tags: ["Programs"], summary: "Daftar progres", security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar progres program" } } },
      post: {
        tags: ["Programs"], security: [{ sessionCookie: [] }],
        parameters: [{ $ref: "#/components/parameters/OperationKey" }],
        description: "Kunci pengiriman laporan berlaku per kegiatan dan pelapor. Gunakan aksi unggah terpisah untuk menyiapkan foto.",
        requestBody: { required: true, content: { "application/json": { schema: { oneOf: [
          { $ref: "#/components/schemas/ProgressInput" }, { $ref: "#/components/schemas/PresignUpload" },
          { allOf: [{ $ref: "#/components/schemas/CompletedUpload" }, { type: "object", required: ["action"], properties: { action: { type: "string", const: "complete" } } }] },
          { type: "object", required: ["action", "storageKeys"], properties: { action: { type: "string", const: "discard" }, storageKeys: { type: "array", items: { type: "string" } } } },
        ] } } } },
        responses: {
          "200": { description: "URL unggahan dibuat atau draf dibuang" }, "201": { description: "Progres atau metadata foto dicatat" },
          "400": { description: "Data progres tidak valid" }, "409": { description: "Konflik kondisi kegiatan, foto atau kunci pengiriman" },
        },
      },
    },
    "/programs/{id}/costs": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      get: { tags: ["Programs"], summary: "Daftar biaya", security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar biaya program" } } },
      post: {
        tags: ["Programs"], security: [{ sessionCookie: [] }],
        parameters: [{ $ref: "#/components/parameters/OperationKey" }],
        description: "Untuk bukti opsional, minta URL dengan action presign, unggah berkas dengan PUT lalu sertakan document saat mengajukan biaya. Gunakan kunci pengiriman hanya untuk pengajuan akhir.",
        requestBody: { required: true, content: { "application/json": { schema: { oneOf: [
          { $ref: "#/components/schemas/CostInput" }, { $ref: "#/components/schemas/PresignUpload" },
        ] } } } },
        responses: {
          "200": { description: "URL unggahan dibuat" }, "201": { description: "Biaya diajukan" },
          "400": { description: "Data biaya tidak valid" }, "409": { description: "Kondisi kegiatan atau bukti biaya tidak sesuai" },
        },
      },
    },
    "/programs/{id}/complete": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      post: {
        tags: ["Programs"], security: [{ sessionCookie: [] }],
        parameters: [{ $ref: "#/components/parameters/OperationKey" }],
        description: "Untuk penyelesaian dengan foto, kirim kembali storageKey yang sama saat mencoba ulang. Kunci header dipakai untuk permintaan tanpa badan.",
        requestBody: { required: false, content: { "application/json": { schema: { $ref: "#/components/schemas/CompleteInput" } } } },
        responses: {
          "200": { description: "Program selesai" }, "400": { description: "Bukti tidak valid" },
          "409": { description: "Kegiatan terkunci, belum dimulai, belum siap atau biaya menunggu keputusan" },
        },
      },
    },
    "/surveys": {
      get: {
        tags: ["Surveys"],
        security: [{ sessionCookie: [] }],
        parameters: [
          { $ref: "#/components/parameters/Page" },
          { $ref: "#/components/parameters/PageSize" },
          { name: "search", in: "query", required: false, schema: { type: "string" } },
          { name: "status", in: "query", required: false, schema: { type: "string", enum: ["DRAFT", "SELESAI_SURVEY", "MENUNGGU_VERIFIKASI", "PERLU_REVISI", "DIVERIFIKASI", "DIKONVERSI"] } },
          { name: "kecamatan", in: "query", required: false, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Daftar survey" } },
      },
      post: { tags: ["Surveys"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/SurveyInput" } } } }, responses: { "201": { description: "Survey dibuat" } } },
    },
    "/surveys/{id}": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      get: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Detail survey" } } },
      patch: { tags: ["Surveys"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/SurveyUpdateInput" } } } }, responses: { "200": { description: "Survey diubah" } } },
      delete: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Survey dihapus" } } },
    },
    "/surveys/{id}/verify": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      post: {
        tags: ["Surveys"], security: [{ sessionCookie: [] }],
        requestBody: { required: true, content: { "application/json": { schema: {
          type: "object", required: ["expectedUpdatedAt"], properties: { expectedUpdatedAt: { $ref: "#/components/schemas/SurveyVersion" } },
        } } } },
        responses: {
          "200": { description: "Survei diverifikasi" }, "400": { description: "Versi atau ukuran tidak valid" },
          "409": { description: "Survei telah berubah. Baca ulang sebelum memutuskan." },
        },
      },
    },
    "/surveys/{id}/convert": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      post: {
        tags: ["Surveys"], security: [{ sessionCookie: [] }],
        requestBody: { required: true, content: { "application/json": { schema: {
          type: "object", required: ["kode", "satuan", "target"], properties: {
            kode: { type: "string", minLength: 1 }, nama: { type: "string", minLength: 1 },
            periode: { type: "string", description: "Boleh kosong/absen. Operator mengisi periode saat melengkapi kegiatan." },
            satuan: { type: "string", minLength: 1 }, target: { type: "number", minimum: 0, exclusiveMinimum: true },
            pagu: { type: "number", minimum: 0 },
            operatorPengelolaId: { type: "integer", minimum: 1, nullable: true, description: "ID operator aktif, atau null untuk sengaja belum ditugaskan. Absen mempertahankan fallback surveyor untuk klien lama." },
          },
        } } } },
        responses: { "201": { description: "Survey menjadi program" }, "409": { description: "Survey terkunci, belum diverifikasi, atau memiliki relasi konversi lama" } },
      },
    },
    "/advice": {
      get: { tags: ["Advice"], security: [{ sessionCookie: [] }], parameters: [{ $ref: "#/components/parameters/Page" }, { $ref: "#/components/parameters/PageSize" }, { name: "search", in: "query", required: false, schema: { type: "string" } }, { name: "status", in: "query", required: false, schema: { type: "string", enum: ["BELUM_DITINDAKLANJUTI", "SUDAH_DITINDAKLANJUTI"] } }, { name: "operatorId", in: "query", required: false, schema: { type: "integer", minimum: 1 } }], responses: { "200": { description: "Daftar arahan" } } },
      post: { tags: ["Advice"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/AdviceInput" } } } }, responses: { "201": { description: "Arahan dibuat" }, "409": { description: "Kegiatan belum ditugaskan atau pengelola berubah" } } },
    },
    "/advice/{id}": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      get: { tags: ["Advice"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Detail arahan" } } },
      patch: { tags: ["Advice"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/AdviceStatusInput" } } } }, responses: { "200": { description: "Status arahan diubah" } } },
      delete: {
        tags: ["Advice"], security: [{ sessionCookie: [] }],
        summary: "Hapus arahan dan semua balasannya secara permanen (khusus Pimpinan)",
        responses: {
          "200": {
            description: "Arahan dihapus",
            content: { "application/json": { schema: {
              type: "object", required: ["data"],
              properties: { data: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
            } } },
          },
          "401": { description: "Sesi tidak valid" },
          "403": { description: "Hanya Pimpinan yang dapat menghapus arahan" },
          "404": { description: "Arahan tidak ditemukan" },
          "429": { description: "Terlalu banyak permintaan" },
        },
      },
    },
    "/reports/summary": {
      get: {
        tags: ["Reports"], security: [{ sessionCookie: [] }],
        parameters: [
          { $ref: "#/components/parameters/Status" },
          { name: "periode", in: "query", schema: { type: "string" } },
          { name: "kecamatan", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Ringkasan laporan", content: { "application/json": { schema: {
          type: "object", required: ["data"], properties: { data: { $ref: "#/components/schemas/ReportSummary" } },
        } } } } },
      },
    },
    "/programs/{id}/assignments": {
      get: { tags: ["Programs"], summary: "Daftar assignment", security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar assignment program" } } },
      post: { tags: ["Programs"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["operatorId"], properties: { operatorId: { type: "integer" }, notes: { type: "string" } } } } } }, responses: { "201": { description: "Assignment dibuat" } } },
    },
    "/programs/{id}/assignments/{assignmentId}": {
      parameters: [{ $ref: "#/components/parameters/Id" }, { name: "assignmentId", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
      patch: { tags: ["Programs"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Assignment diubah" } } },
      delete: { tags: ["Programs"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Assignment dihapus" } } },
    },
    "/programs/{id}/history": {
      get: { tags: ["Programs"], summary: "Riwayat program", security: [{ sessionCookie: [] }], responses: { "200": { description: "Riwayat perubahan program" } } },
    },
    "/programs/history/photos/{historyId}/download": {
      parameters: [{ name: "historyId", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
      get: { tags: ["Programs"], summary: "Buat URL preview/download foto riwayat progres", security: [{ sessionCookie: [] }], responses: { "200": { description: "Presigned download URL foto riwayat progres" } } },
    },
    "/programs/progress/photos/{progressId}/download": {
      parameters: [{ name: "progressId", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
      get: { tags: ["Programs"], summary: "Buat URL unduhan foto progres", security: [{ sessionCookie: [] }], responses: { "200": { description: "Presigned download URL foto progres" } } },
    },
    "/costs/{costId}": {
      parameters: [{ name: "costId", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
      patch: { tags: ["Programs"], summary: "Verifikasi biaya (APPROVED/REJECTED)", security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["decision"], properties: { decision: { type: "string", enum: ["APPROVED", "REJECTED"] }, rejectionReason: { type: "string" } } } } } }, responses: { "200": { description: "Biaya diverifikasi/ditolak" } } },
      get: { tags: ["Programs"], summary: "Daftar dokumen biaya", security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar dokumen biaya" } } },
      post: { tags: ["Programs"], summary: "Upload dokumen biaya", security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } } } } } }, responses: { "201": { description: "Dokumen diupload" } } },
    },
    "/costs/{costId}/documents/{documentId}": {
      parameters: [{ name: "costId", in: "path", required: true, schema: { type: "integer", minimum: 1 } }, { name: "documentId", in: "path", required: true, schema: { type: "string", minLength: 1 } }],
      delete: { tags: ["Programs"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Dokumen dihapus" } } },
    },
    "/surveys/{id}/photos": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      get: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar foto survey" } } },
      post: { tags: ["Surveys"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" }, caption: { type: "string" }, latitude: { type: "number" }, longitude: { type: "number" } } } } } }, responses: { "201": { description: "Foto diupload" } } },
    },
    "/surveys/photos/{photoId}": {
      parameters: [{ name: "photoId", in: "path", required: true, schema: { type: "string", minLength: 1 } }],
      delete: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Foto dihapus" } } },
    },
    "/surveys/{id}/reviews": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      get: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar review survey" } } },
      post: {
        tags: ["Surveys"],
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["decision", "expectedUpdatedAt"],
                properties: {
                  expectedUpdatedAt: { $ref: "#/components/schemas/SurveyVersion" },
                  decision: { type: "string", enum: ["DISETUJUI", "DITOLAK", "PERLU_REVISI"] },
                  notes: { type: "string", description: "Alasan wajib dan tidak boleh kosong untuk DITOLAK atau PERLU_REVISI." },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Review survei dicatat" }, "400": { description: "Data keputusan tidak valid" },
          "409": { description: "Survei telah berubah. Baca ulang sebelum memutuskan." },
        },
      },
    },
    "/surveys/{id}/status-history": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      get: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Riwayat status survey" } } },
    },
    "/surveys/{id}/links": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      get: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar link survey-program" } } },
      post: { tags: ["Surveys"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["programId"], properties: { programId: { type: "integer" }, relationType: { type: "string" } } } } } }, responses: { "201": { description: "Link dibuat" } } },
    },
    "/surveys/links/{linkId}": {
      parameters: [{ name: "linkId", in: "path", required: true, schema: { type: "string", minLength: 1 } }],
      delete: { tags: ["Surveys"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Link dihapus" } } },
    },
    "/advice/{id}/replies": {
      parameters: [{ $ref: "#/components/parameters/StringId" }],
      get: { tags: ["Advice"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Daftar balasan arahan" } } },
      post: { tags: ["Advice"], security: [{ sessionCookie: [] }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["isi"], properties: { isi: { type: "string" } } } } } }, responses: { "201": { description: "Balasan dibuat" } } },
    },
    "/advice/replies/{replyId}": {
      parameters: [{ name: "replyId", in: "path", required: true, schema: { type: "string", minLength: 1 } }],
      delete: { tags: ["Advice"], security: [{ sessionCookie: [] }], responses: { "200": { description: "Balasan dihapus" } } },
    }
  }
}
