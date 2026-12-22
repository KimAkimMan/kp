import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ConfirmationProvider } from "@/app/components/ui/ConfirmationProvider";
import { DashboardView } from "@/app/components/views/DashboardView";
import { ProfileView } from "@/app/components/views/ProfileView";
import type { AdviceRecord, Role } from "@/app/types";

const advice: AdviceRecord = {
  id: "msg", namaKegiatan: "Drainase", idKegiatan: 1, tanggal: "1 Desember 2026",
  identitasPimpinan: "Nama lama", pimpinanId: 7, operatorPenerima: "Operator", operatorId: 8,
  isi: "Periksa lokasi", status: "Belum ditindaklanjuti",
};

function renderViews(role: Role) {
  const currentUser = { id: role === "Pimpinan" ? 7 : 8, nama: "Nama baru", email: "test@example.test", role };
  const adviceRecords = [advice, {
    ...advice, id: "other", namaKegiatan: "Jalan", identitasPimpinan: currentUser.nama,
    pimpinanId: 9, status: "Sudah ditindaklanjuti",
  }];
  const shared = { currentUser, adviceRecords, onDeleteAdvice: vi.fn() };
  const dashboard = createElement(DashboardView, {
    ...shared, programs: [], onNavigate: vi.fn(), onSelectProgram: vi.fn(), onAdviceCreated: vi.fn(),
    onRefresh: vi.fn(), isRefreshing: false, onDeleteProgram: vi.fn(), onDeleteSurvey: vi.fn(),
  });
  const profile = createElement(ProfileView, {
    ...shared, onProfileSaved: vi.fn(), onNotify: vi.fn(), onUpdateAdviceStatus: vi.fn(), onNavigateToProgram: vi.fn(),
  });
  return [dashboard, profile].map(view => renderToStaticMarkup(createElement(ConfirmationProvider, null, view)));
}

describe("advice actions in the dashboard and profile", () => {
  it.each(["Admin", "Operator"] as const)("keeps deletion hidden from %s", role => {
    const [dashboard, profile] = renderViews(role);
    expect(dashboard).not.toContain("Hapus arahan");
    expect(profile).toContain("Periksa lokasi");
    expect(profile).not.toContain("Hapus arahan");
    if (role === "Operator") expect(profile).toContain("Tandai Sudah Ditindaklanjuti");
  });

  it("shows all records for Pimpinan on the dashboard and uses the sender ID on the profile", () => {
    const [dashboard, profile] = renderViews("Pimpinan");
    expect(dashboard).toContain("Hapus arahan untuk Drainase");
    expect(dashboard).toContain("Hapus arahan untuk Jalan");
    expect(profile).toContain("Hapus arahan untuk Drainase");
    expect(profile).not.toContain("Hapus arahan untuk Jalan");
  });
});
