"use client";

import { useCallback, useRef, useState } from "react";
import { FieldSurvey, Program, User } from "../../../types";
import { defaultKecamatanList } from "../../../data/initialData";
import { emptyVolumeState, resolveVolumeState, volumeStateToDimensions, type VolumeFormState } from "../../../utils/volume";
import { parseRupiah } from "../../../utils/money";
import { missingMeasurements, surveyMeasurements } from "@/modules/surveys/survey-volume";
import { canonicalUnit } from "@/modules/programs/program-volume";
import { createOperationId } from "@/lib/api/operation-id";

export function useSurveyForm({
  currentUser,
  programs,
  surveys,
}: {
  currentUser: User;
  programs: Program[];
  surveys: FieldSurvey[];
}) {
  const [activeTab, setActiveTab] = useState<"form" | "list">("form");

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedProgramId, setSelectedProgramId] = useState<number | "">("");
  const [namaKegiatan, setNamaKegiatan] = useState("");
  const [kategori, setKategori] = useState("Jalan Lingkungan");
  const [tanggal, setTanggal] = useState(() => {
    const today = new Date();
    return today.toISOString().split("T")[0];
  });
  const [surveyor, setSurveyor] = useState(currentUser.nama || "Rina Wulandari");
  const [kontakPendamping, setKontakPendamping] = useState("");
  const [kecamatan, setKecamatan] = useState(defaultKecamatanList[0] || "Ciawigebang");
  const [desaKelurahan, setDesaKelurahan] = useState("");
  const [detailLokasi, setDetailLokasi] = useState("");
  const [koordinat, setKoordinat] = useState("");
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [locationError, setLocationError] = useState("");
  const locationRequest = useRef(0);
  const [kondisi, setKondisi] = useState<"Baik" | "Rusak Ringan" | "Rusak Sedang" | "Rusak Berat">("Rusak Sedang");
  const [tipeKonstruksi, setTipeKonstruksi] = useState("Rabat Beton K-250");
  const [volume, setVolume] = useState<VolumeFormState>({ ...emptyVolumeState, satuan: "m2" });
  const luasVolume = resolveVolumeState(volume);
  const [estimasiBiaya, setEstimasiBiaya] = useState("");
  const [tingkatUrgensi, setTingkatUrgensi] = useState<"Rendah" | "Sedang" | "Tinggi / Mendesak">("Tinggi / Mendesak");
  const [uraianTemuan, setUraianTemuan] = useState("");
  const [rekomendasi, setRekomendasi] = useState("");
  const [status, setStatus] = useState<"Data Lengkap" | "Data Belum Lengkap">(
    "Data Lengkap"
  );
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const draftId = useRef<string | null>(null);
  const draftKodeSurvey = useRef<string | null>(null);

  // Program selection change
  const handleProgramSelect = useCallback((progId: number | "") => {
    setSelectedProgramId(progId);
    if (progId !== "") {
      const prog = programs.find((p) => p.id === progId);
      if (prog) {
        setNamaKegiatan(prog.nama);
        setKategori(prog.kategori || "Jalan Lingkungan");
        if (prog.kecamatan) setKecamatan(prog.kecamatan);
        if (prog.desaKelurahan) setDesaKelurahan(prog.desaKelurahan);
        if (prog.detailLokasi) setDetailLokasi(prog.detailLokasi);
        if (prog.satuan) {
          setVolume({
            satuan: prog.satuan,
            panjang: prog.panjang != null ? String(prog.panjang) : "",
            lebar: prog.lebarJalan != null ? String(prog.lebarJalan) : "",
            tinggi: prog.tinggi != null ? String(prog.tinggi) : "",
            manual: prog.target != null ? String(prog.target) : "",
          });
        }
        if (prog.kondisiJalan) {
          const k = prog.kondisiJalan;
          if (k === "Baik" || k === "Rusak Ringan" || k === "Rusak Sedang" || k === "Rusak Berat") {
            setKondisi(k);
          }
        }
      }
    }
  }, [programs]);

  // Get GPS Location
  const handleGetLocation = useCallback(() => {
    const request = ++locationRequest.current;
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("Perangkat atau peramban tidak mendukung GPS. Isi koordinat secara manual.");
      return;
    }
    setIsGettingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (request !== locationRequest.current) return;
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        setKoordinat(`${lat}, ${lng}`);
        setIsGettingLocation(false);
      },
      (error) => {
        if (request !== locationRequest.current) return;
        setLocationError(error.code === 1 ? "Izin lokasi ditolak. Izinkan akses lokasi atau isi koordinat secara manual."
          : error.code === 3 ? "Waktu pencarian lokasi habis. Coba lagi atau isi koordinat secara manual."
          : "Lokasi tidak tersedia. Coba lagi atau isi koordinat secara manual.");
        setIsGettingLocation(false);
      },
      { timeout: 7000 }
    );
  }, []);

  // Photo upload handler
  const handlePhotoUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const maxSize = 2 * 1024 * 1024;
      if (file.size > maxSize) {
        setErrorMessage("Foto terlalu besar (maksimal 2MB). Pilih foto dengan resolusi lebih kecil.");
        return;
      }
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!allowedTypes.includes(file.type)) {
        setErrorMessage("Tipe file foto tidak didukung. Gunakan JPG, PNG, WEBP, atau GIF.");
        return;
      }
      setPhotoFile(file);
      setErrorMessage("");
    }
  }, []);

  // Reset form
  const resetForm = useCallback(() => {
    locationRequest.current++;
    setIsGettingLocation(false);
    setLocationError("");
    draftId.current = null;
    draftKodeSurvey.current = null;
    setEditingId(null);
    setSelectedProgramId("");
    setNamaKegiatan("");
    setKategori("Jalan Lingkungan");
    setTanggal(new Date().toISOString().split("T")[0]);
    setSurveyor(currentUser.nama || "Rina Wulandari");
    setKontakPendamping("");
    setKecamatan(defaultKecamatanList[0] || "Ciawigebang");
    setDesaKelurahan("");
    setDetailLokasi("");
    setKoordinat("");
    setKondisi("Rusak Sedang");
    setTipeKonstruksi("Rabat Beton K-250");
    setVolume({ ...emptyVolumeState, satuan: "m2" });
    setEstimasiBiaya("");
    setTingkatUrgensi("Tinggi / Mendesak");
    setUraianTemuan("");
    setRekomendasi("");
    setStatus("Data Lengkap");
    setPhotoFile(null);
    setUploadingPhoto(false);
    setErrorMessage("");
  }, [currentUser]);

  // Load survey into form for editing
  const handleEditSurvey = useCallback((srv: FieldSurvey) => {
    locationRequest.current++;
    setIsGettingLocation(false);
    setLocationError("");
    draftId.current = null;
    draftKodeSurvey.current = null;
    setPhotoFile(null);
    setEditingId(srv.id);
    setSelectedProgramId(srv.associatedProgramId ?? "");
    setNamaKegiatan(srv.namaKegiatan);
    setKategori(srv.kategori);
    setTanggal(srv.tanggal);
    setSurveyor(srv.surveyor);
    setKontakPendamping(srv.kontakPendamping || "");
    setKecamatan(srv.kecamatan);
    setDesaKelurahan(srv.desaKelurahan);
    setDetailLokasi(srv.detailLokasi);
    setKoordinat(srv.koordinat || "");
    setKondisi(srv.kondisi);
    setTipeKonstruksi(srv.tipeKonstruksi ?? "");
    setVolume({
      satuan: canonicalUnit(srv.satuan ?? ""),
      panjang: srv.panjang != null ? String(srv.panjang) : "",
      lebar: srv.lebar != null ? String(srv.lebar) : "",
      tinggi: srv.tinggi != null ? String(srv.tinggi) : "",
      manual: srv.luasVolume != null ? String(srv.luasVolume) : "",
    });
    setEstimasiBiaya(srv.estimasiBiaya != null ? String(Math.round(srv.estimasiBiaya)) : "");
    setTingkatUrgensi(srv.tingkatUrgensi);
    setUraianTemuan(srv.uraianTemuan);
    setRekomendasi(srv.rekomendasi);
    setStatus(srv.status === "Data Lengkap" ? "Data Lengkap" : "Data Belum Lengkap");
    setErrorMessage("");
    setActiveTab("form");
  }, [setActiveTab]);

  // Build survey object from form state (validation included)
  const buildSurvey = useCallback((): FieldSurvey | null => {
    if (!namaKegiatan.trim()) {
      setErrorMessage("Nama kegiatan / lokasi survey wajib diisi.");
      return null;
    }
    if (!desaKelurahan.trim()) {
      setErrorMessage("Nama Desa / Kelurahan wajib diisi.");
      return null;
    }
    if (!uraianTemuan.trim()) {
      setErrorMessage("Uraian temuan kondisi lapangan wajib diisi.");
      return null;
    }

    const measurements = surveyMeasurements({ ...volumeStateToDimensions(volume), satuan: volume.satuan, luasVolume });
    if (status === "Data Lengkap" && measurements.luasVolume == null) {
      setErrorMessage(missingMeasurements);
      return null;
    }
    if (!editingId && !draftId.current) {
      const uuid = createOperationId();
      draftId.current = `SRV-${uuid}`;
      const datePart = tanggal.replace(/-/g, "");
      const randomPart = uuid.replace(/-/g, "").slice(0, 8).toUpperCase();
      draftKodeSurvey.current = `SRV-${datePart}-${randomPart}`;
    }
    const surveyId = editingId || draftId.current!;
    const originalSurvey = editingId ? surveys.find((s) => s.id === editingId) : undefined;
    if (editingId && !originalSurvey) {
      setErrorMessage("Survey ini sudah tidak tersedia. Periksa kembali daftar survey.");
      return null;
    }

    const survey: FieldSurvey = {
      id: surveyId,
      kodeSurvey: originalSurvey?.kodeSurvey ?? draftKodeSurvey.current ?? surveyId,
      tanggal,
      surveyor: surveyor.trim() || currentUser.nama,
      surveyorId: editingId ? (originalSurvey?.surveyorId ?? currentUser.id) : currentUser.id,
      programId: originalSurvey?.programId ?? null,
      associatedProgramId: selectedProgramId !== "" ? Number(selectedProgramId) : null,
      namaKegiatan: namaKegiatan.trim(),
      kategori,
      kecamatan,
      desaKelurahan: desaKelurahan.trim(),
      detailLokasi: detailLokasi.trim() || `Desa ${desaKelurahan.trim()}, Kec. ${kecamatan}`,
      koordinat: koordinat.trim() || undefined,
      kondisi,
      panjang: measurements.panjang ?? undefined,
      lebar: measurements.lebar ?? undefined,
      tinggi: measurements.tinggi ?? undefined,
      luasVolume: measurements.luasVolume ?? undefined,
      satuan: measurements.satuan,
      tipeKonstruksi: tipeKonstruksi.trim() || undefined,
      estimasiBiaya: parseRupiah(estimasiBiaya) ?? undefined,
      tingkatUrgensi,
      uraianTemuan: uraianTemuan.trim(),
      rekomendasi: rekomendasi.trim(),
      kontakPendamping: kontakPendamping.trim() || undefined,
      foto: originalSurvey?.foto ?? false,
      status,
      createdAt: new Date().toISOString(),
    };
    setErrorMessage("");
    return survey;
  }, [
    editingId, surveys, currentUser, selectedProgramId, namaKegiatan, desaKelurahan, tanggal, surveyor,
    uraianTemuan, kategori, kecamatan, detailLokasi, koordinat, kondisi, volume,
    luasVolume, tipeKonstruksi, estimasiBiaya, tingkatUrgensi,
    rekomendasi, kontakPendamping, status,
  ]);

  return {
    // State
    activeTab,
    setActiveTab,
    editingId,
    setEditingId,
    selectedProgramId,
    setSelectedProgramId,
    namaKegiatan,
    setNamaKegiatan,
    kategori,
    setKategori,
    tanggal,
    setTanggal,
    surveyor,
    setSurveyor,
    kontakPendamping,
    setKontakPendamping,
    kecamatan,
    setKecamatan,
    desaKelurahan,
    setDesaKelurahan,
    detailLokasi,
    setDetailLokasi,
    koordinat,
    setKoordinat,
    isGettingLocation,
    locationError,
    setIsGettingLocation,
    kondisi,
    setKondisi,
    tipeKonstruksi,
    setTipeKonstruksi,
    volume,
    setVolume,
    luasVolume,
    estimasiBiaya,
    setEstimasiBiaya,
    tingkatUrgensi,
    setTingkatUrgensi,
    uraianTemuan,
    setUraianTemuan,
    rekomendasi,
    setRekomendasi,
    status,
    setStatus,
    photoFile,
    setPhotoFile,
    uploadingPhoto,
    setUploadingPhoto,
    errorMessage,
    setErrorMessage,
    // Handlers
    resetForm,
    handleEditSurvey,
    handleProgramSelect,
    handleGetLocation,
    handlePhotoUpload,
    buildSurvey,
  };
}
