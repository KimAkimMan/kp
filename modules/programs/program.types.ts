export type CreateProgramInput = {
  kode: string;
  nama: string;
  kategori: string;
  lokasi: string;
  periode: string;
  satuan: string;
  target: number;
  targetChangeReason?: string;
  panjang?: number | null;
  lebarJalan?: number | null;
  tinggi?: number | null;
  tanggalMulai?: string | null;
  tanggalSelesai?: string | null;
  // Pagu dan nilaiKontrak ditentukan oleh operator bersama CV,
  // bukan oleh admin saat inisiasi. Default 0 / null.
  pagu?: number;
  nilaiKontrak?: number | null;
  createdById?: number;
  // Field tambahan yang sebelumnya di-update secara terpisah setelah create,
  // sekarang dapat disertakan langsung untuk transaksi atomik.
  namaKegiatan?: string | null;
  kecamatan?: string | null;
  desaKelurahan?: string | null;
  detailLokasi?: string | null;
  operatorPengelola?: string | null;
  operatorPengelolaId?: number | null;
  targetAwal?: number;
  targetVolume?: number | null;
  realisasi?: number;
  realisasiVolume?: number | null;
  status?: "BELUM_DIKERJAKAN" | "SEDANG_DIKERJAKAN" | "SELESAI_DIKERJAKAN";
  update?: string;
  sumber?: string;
  catatan?: string;
  penggunaan?: number;
  penggunaanBiaya?: number | null;
};

export type UpdateProgramInput = Partial<CreateProgramInput> & {
  targetChangeReason?: string;
  assignmentNotes?: string;
  namaKegiatan?: string | null;
  kecamatan?: string | null;
  desaKelurahan?: string | null;
  detailLokasi?: string | null;
  operatorPengelolaId?: number | null;
  operatorPengelola?: string | null;
  penanggungJawabDinas?: string | null;
  jadwal?: string | null;
  targetAwal?: number;
  targetVolume?: number | null;
  realisasi?: number;
  realisasiVolume?: number | null;
  status?: "BELUM_DIKERJAKAN" | "SEDANG_DIKERJAKAN" | "SELESAI_DIKERJAKAN";
  update?: string;
  sumber?: string;
  catatan?: string;
  penggunaan?: number;
  penggunaanBiaya?: number | null;
  penyedia?: string | null;
  direktur?: string | null;
  nilaiKontrak?: number | null;
  noKontrak?: string | null;
  lebarJalan?: number | null;
  panjang?: number | null;
  tinggi?: number | null;
  kondisiJalan?: string | null;
  tanggalMulai?: string | null;
  tanggalSelesai?: string | null;
};

export type ProgramListFilters = {
  operatorId?: number;
  status?: "BELUM_DIKERJAKAN" | "SEDANG_DIKERJAKAN" | "SELESAI_DIKERJAKAN";
  kecamatan?: string;
  search?: string;
  pagination?: {
    skip: number;
    pageSize: number;
  };
};

export type ProgramActor = {
  id: number;
  nama: string;
  role: "ADMIN" | "OPERATOR" | "PIMPINAN";
};
