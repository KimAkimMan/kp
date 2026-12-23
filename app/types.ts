export type Role = "Admin" | "Operator" | "Pimpinan";

export type PageType =
  | "dashboard"
  | "users"
  | "masteractivities"
  | "adminsurvey"
  | "programs"
  | "survey"
  | "schedule"
  | "history"
  | "reports"
  | "profile"
  | "detail"
  | "masteractivitydetail";

export interface User {
  id: number;
  nama: string;
  email: string;
  role: Role;
  isActive?: boolean;
  password?: string;
}

export interface HistoryItem {
  id?: number;
  tanggal: string;
  tahap: string;
  nilai: number;
  satuan: string;
  keterangan: string;
  foto: boolean;
  fotoUrls?: string[];
  fotoUrl?: string;
  storageKey?: string | null;
  originalName?: string | null;
  penginput: string;
  status?: string;
}

export interface CostItem {
  status: "DRAFT" | "DIAJUKAN" | "DIVERIFIKASI" | "DITOLAK";
  tanggal: string;
  uraian: string;
  nominal: number;
  input: string;
  bukti: boolean;
}

export interface ProgramAssignment {
  id: number;
  programId: number;
  operatorId: number;
  operator: { id: number; nama: string; email: string; role: string };
  assignedBy?: { id: number; nama: string; role: string } | null;
  assignedById?: number | null;
  status: "DITUGASKAN" | "DITERIMA" | "DILEPAS";
  notes?: string | null;
  assignedAt: string;
  acceptedAt: string | null;
  releasedAt: string | null;
}

export interface Program {
  id: number;
  kode: string;
  nama: string;
  namaKegiatan?: string;
  kategori: string;
  lokasi: string;
  kecamatan?: string;
  desaKelurahan?: string;
  detailLokasi?: string;
  operatorPengelola?: string | null;
  operatorPengelolaId?: string | number | null;
  penanggungJawabDinas?: string | null;
  periode: string;
  satuan: string;
  targetAwal: number;
  target: number;
  targetVolume?: number;
  /** Alasan revisi dari form; disimpan ke riwayat, bukan kolom Program. */
  targetChangeReason?: string;
  /** Alasan alih penugasan Admin dari form. */
  assignmentNotes?: string;
  realisasi: number;
  realisasiVolume?: number;
  status: "Belum Dikerjakan" | "Sedang Dikerjakan" | "Selesai Dikerjakan";
  update: string;
  sumber: string;
  catatan: string;
  pagu: number;
  penggunaan: number;
  penggunaanBiaya?: number;
  penyedia?: string;
  direktur?: string;
  nilaiKontrak?: number | null;
  noKontrak?: string | null;
  jadwal?: string;
  lebarJalan?: number;
  panjang?: number;
  tinggi?: number;
  kondisiJalan?: "Baik" | "Sedang" | "Rusak" | string;
  tanggalMulai?: string;
  tanggalSelesai?: string;
  histories: HistoryItem[];
  costs: CostItem[];
  assignments?: ProgramAssignment[];
}

export interface AdviceRecord {
  id: string;
  idKegiatan: number;
  namaKegiatan: string;
  identitasPimpinan: string;
  pimpinanId?: number | null;
  operatorPenerima: string;
  operatorId?: number | null;
  isi: string;
  tanggal: string;
  status: string;
}

export interface VolumeSummary {
  satuan: string;
  target: number;
  realisasi: number;
  sisa: number;
  persentase: number;
}

export interface ProgramSummary {
  volume: VolumeSummary[];
  pagu: number;
  penggunaan: number;
  sisaAnggaran: number;
  berpagu: number;
  tanpaPagu: number;
}

export interface FieldSurvey {
  id: string;
  kodeSurvey: string;
  tanggal: string;
  surveyor: string;
  surveyorId?: number | string;
  programId?: number | null;
  /** Pilihan asosiasi biasa dari form, bukan bukti konversi formal. */
  associatedProgramId?: number | null;
  namaKegiatan: string;
  kategori: string;
  kecamatan: string;
  desaKelurahan: string;
  detailLokasi: string;
  koordinat?: string;
  kondisi: "Baik" | "Rusak Ringan" | "Rusak Sedang" | "Rusak Berat";
  panjang?: number;
  lebar?: number;
  tinggi?: number;
  luasVolume?: number;
  satuan?: string;
  tipeKonstruksi?: string;
  estimasiBiaya?: number;
  tingkatUrgensi: "Rendah" | "Sedang" | "Tinggi / Mendesak";
  uraianTemuan: string;
  rekomendasi: string;
  kontakPendamping?: string;
  foto?: boolean;
  fotoUrl?: string;
  status: "Data Lengkap" | "Data Belum Lengkap";
  workflowStatus?: string;
  submittedAt?: string;
  updatedAt?: string;
  createdAt: string;
}
