"use client";

import { useDraft, useConfirmation } from "@/app/components/ui/ConfirmationProvider";

import React, { useState } from "react";
import { ClipboardCheck, AlertTriangle } from "lucide-react";
import { FieldSurvey, Program } from "../../../types";

import { ConfirmDialog } from "@/app/components/ui/ConfirmDialog";
import { useSurveyForm } from "./useSurveyForm";
import { SurveyFormSection1 } from "./sections/SurveyFormSection1";
import { SurveyFormSection2 } from "./sections/SurveyFormSection2";
import { SurveyFormSection3 } from "./sections/SurveyFormSection3";
import { SurveyFormSection4 } from "./sections/SurveyFormSection4";
import { SurveyFormSection5 } from "./sections/SurveyFormSection5";
import { SurveyReviewNotes } from "./SurveyReviewNotes";

interface SurveyFormSectionProps {
  form: ReturnType<typeof useSurveyForm>;
  activeTab: "form" | "list";
  programs: Program[];
  surveys: FieldSurvey[];
  onSaveSurvey: (survey: FieldSurvey, photoFile?: File) => Promise<void>;
  onCancelEdit?: () => void;
}

export function SurveyFormSection({
  form,
  activeTab,
  programs,
  surveys,
  onSaveSurvey,
  onCancelEdit,
}: SurveyFormSectionProps) {
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
    confirmLabel: string;
  } | null>(null);

  const {
    editingId,

    selectedProgramId,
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
    kondisi,
    setKondisi,
    tipeKonstruksi,
    setTipeKonstruksi,
    volume,
    setVolume,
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
    errorMessage,
    setErrorMessage,
    resetForm,

    handleProgramSelect,
    handleGetLocation,

    buildSurvey,
  } = form;

  const reset = useDraft([selectedProgramId, namaKegiatan, kategori, tanggal, surveyor,
    kontakPendamping, kecamatan, desaKelurahan, detailLokasi, koordinat, kondisi, tipeKonstruksi,
    volume, estimasiBiaya, tingkatUrgensi, uraianTemuan, rekomendasi, status, Boolean(photoFile)], resetForm);
  const { discard } = useConfirmation();

  if (activeTab !== "form") return null;

  const original = surveys.find((s) => s.id === editingId);
  const submitting = status === "Data Lengkap";
  const revising = original?.workflowStatus === "PERLU_REVISI";
  const saveLabel = submitting ? "Simpan dan Ajukan" : revising ? "Simpan Perubahan" : "Simpan Draf";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const survey = buildSurvey();
    if (!survey) return;

    setConfirmDialog({
      open: true,
      title: submitting ? "Ajukan survey untuk verifikasi?" : revising ? "Simpan perubahan revisi?" : "Simpan draf survey?",
      message: submitting
        ? "Setelah disimpan, survey akan masuk ke daftar Menunggu Verifikasi admin."
        : revising
        ? "Status tetap Perlu Revisi. Pilih Data Lengkap saat siap mengajukan ulang."
        : "Admin belum dapat memverifikasi draf. Pilih Data Lengkap saat siap mengajukan survey.",
      onConfirm: async () => {
        try {
          await onSaveSurvey(survey, photoFile ?? undefined);
          resetForm();
          form.setActiveTab("list");
        } catch (error) {
          setConfirmDialog(null);
          setErrorMessage(error instanceof Error ? error.message : "Survey gagal disimpan.");
        }
      },
      onCancel: () => setConfirmDialog(null),
      confirmLabel: submitting ? "Ya, Ajukan" : "Ya, Simpan",
    });
  };

  return (
    <section className="bg-white rounded-2xl border border-[#E1E9F0] shadow-xs overflow-hidden">
      <div className="p-5 sm:p-6 bg-gradient-to-r from-[#F8FAFC] to-[#EFF5FA] border-b border-[#E1E9F0] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E4E8C] uppercase tracking-wider">
            <ClipboardCheck className="w-4 h-4" />
            {editingId ? "Mode Edit Data Survey" : "Formulir Survey Lapangan Resmi"}
          </span>
          <h3 className="text-lg font-bold text-[#143965] mt-1">
            {editingId ? `Perbarui Survey ${original?.kodeSurvey ?? editingId}` : "Input Data Hasil Survey Lapangan"}
          </h3>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={() => discard(() => {
              resetForm();
              onCancelEdit?.();
            })}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#E8F2F8] text-[#1E4E8C] hover:bg-[#D5E6F3] transition"
          >
            Batal Edit & Buat Baru
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-7">
        {editingId && <SurveyReviewNotes key={editingId + ":" + original?.workflowStatus} surveyId={editingId} />}
        {errorMessage && (
          <div className="p-3.5 bg-[#FDEEED] text-[#BD493B] border border-[#F8C8C4] rounded-xl text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <SurveyFormSection1
          programs={programs}
          selectedProgramId={selectedProgramId}
          namaKegiatan={namaKegiatan}
          setNamaKegiatan={setNamaKegiatan}
          kategori={kategori}
          setKategori={setKategori}
          tanggal={tanggal}
          setTanggal={setTanggal}
          surveyor={surveyor}
          setSurveyor={setSurveyor}
          kontakPendamping={kontakPendamping}
          setKontakPendamping={setKontakPendamping}
          handleProgramSelect={handleProgramSelect}
        />

        <SurveyFormSection2
          kecamatan={kecamatan}
          setKecamatan={setKecamatan}
          desaKelurahan={desaKelurahan}
          setDesaKelurahan={setDesaKelurahan}
          detailLokasi={detailLokasi}
          setDetailLokasi={setDetailLokasi}
          koordinat={koordinat}
          setKoordinat={setKoordinat}
          isGettingLocation={isGettingLocation}
          locationError={form.locationError}
          handleGetLocation={handleGetLocation}
        />

        <SurveyFormSection3
          kondisi={kondisi}
          setKondisi={setKondisi}
          tipeKonstruksi={tipeKonstruksi}
          setTipeKonstruksi={setTipeKonstruksi}
          volume={volume}
          setVolume={setVolume}
          tingkatUrgensi={tingkatUrgensi}
          setTingkatUrgensi={setTingkatUrgensi}
        />

        <SurveyFormSection4
          uraianTemuan={uraianTemuan}
          setUraianTemuan={setUraianTemuan}
          rekomendasi={rekomendasi}
          setRekomendasi={setRekomendasi}
          estimasiBiaya={estimasiBiaya}
          setEstimasiBiaya={setEstimasiBiaya}
          status={status}
          setStatus={setStatus}
        />

        <SurveyFormSection5
          photoFile={photoFile}
          setPhotoFile={setPhotoFile}
        />

        {/* BUTTON SUBMIT & CANCEL */}
        <div className="pt-5 border-t border-[#EAF0F4] flex flex-col sm:flex-row justify-end items-center gap-3">
          {!submitting && (
            <p className="sm:mr-auto text-xs text-[#7A4B1A]">
              Survey belum diajukan. Jika sudah siap, pilih <strong>Data Lengkap</strong> di bagian 4 lalu klik <strong>Simpan dan Ajukan</strong>.
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            className="w-full sm:w-auto shrink-0 px-5 py-2.5 rounded-xl text-xs font-bold text-[#65778B] hover:text-[#143965] hover:bg-[#F4F7FA] border border-[#CCD9E4] transition text-center"
          >
            Reset Formulir
          </button>
          <button
            type="submit"
            className="w-full sm:w-auto shrink-0 px-6 py-2.5 rounded-xl text-xs font-bold bg-[#1E4E8C] text-white hover:bg-[#143965] shadow-xs flex items-center justify-center gap-2 transition"
          >
            <ClipboardCheck className="w-4 h-4" />
            {saveLabel}
          </button>
        </div>
      </form>

      {/* Confirm Dialog */}
      {confirmDialog && (
        <ConfirmDialog
          open={confirmDialog.open}
          title={confirmDialog.title}
          message={confirmDialog.message}
          onConfirm={confirmDialog.onConfirm}
          onCancel={confirmDialog.onCancel}
          confirmLabel={confirmDialog.confirmLabel}
        />
      )}
    </section>
  );
}
