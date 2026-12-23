"use client";

import { useCallback, useEffect, useState } from "react";
import { ConfirmationProvider, useConfirmation } from "./components/ui/ConfirmationProvider";
import { SessionPending } from "./components/SessionPending";
import { authApi, ApiClientError } from "@/lib/api";
import { readSessionUser } from "./utils/session";
import { currency, operatorAssignment } from "./utils/helpers";
import type { PageType, Program, User } from "@/app/types";
import { PublicLanding } from "@/app/components/PublicLanding";
import { Sidebar } from "@/app/components/Sidebar";
import { Topbar } from "@/app/components/Topbar";
import { Toast } from "@/app/components/Toast";
import { useAppState } from "@/app/hooks/useAppState";

import dynamic from "next/dynamic";

const LoginScreen = dynamic(() => import("@/app/components/LoginScreen").then(m => m.LoginScreen));
const DashboardView = dynamic(() => import("@/app/components/views/DashboardView").then(m => m.DashboardView));
const UsersView = dynamic(() => import("@/app/components/views/UsersView").then(m => m.UsersView));
const MasterActivitiesView = dynamic(() => import("@/app/components/views/MasterActivitiesView").then(m => m.MasterActivitiesView));
const ProgramsView = dynamic(() => import("@/app/components/views/ProgramsView").then(m => m.ProgramsView));
const SurveyView = dynamic(() => import("@/app/components/views/SurveyView").then(m => m.SurveyView));
const AdminSurveyView = dynamic(() => import("@/app/components/views/AdminSurveyView").then(m => m.AdminSurveyView));
const ScheduleView = dynamic(() => import("@/app/components/views/ScheduleView").then(m => m.ScheduleView));
const HistoryView = dynamic(() => import("@/app/components/views/HistoryView").then(m => m.HistoryView));
const ReportsView = dynamic(() => import("@/app/components/views/ReportsView").then(m => m.ReportsView));
const DetailView = dynamic(() => import("@/app/components/views/DetailView").then(m => m.DetailView));
const MasterActivityDetailView = dynamic(() => import("@/app/components/views/MasterActivityDetailView").then(m => m.MasterActivityDetailView));
const ProfileView = dynamic(() => import("@/app/components/views/ProfileView").then(m => m.ProfileView));
const UserModal = dynamic(() => import("@/app/components/modals/UserModal").then(m => m.UserModal));
const ActivityModal = dynamic(() => import("@/app/components/modals/ActivityModal").then(m => m.ActivityModal));
const ScheduleModal = dynamic(() => import("@/app/components/modals/ScheduleModal").then(m => m.ScheduleModal));
const CostModal = dynamic(() => import("@/app/components/modals/CostModal").then(m => m.CostModal));

type Session =
  | { screen: "checking" | "unavailable" | "landing" | "login" }
  | { screen: "app"; user: User; selectedId?: number; welcome?: boolean };

export default function Application({ restoreSession }: { restoreSession: boolean }) {
  const [session, setSession] = useState<Session>({ screen: restoreSession ? "checking" : "landing" });
  const [loginProgramId, setLoginProgramId] = useState<number>();
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (session.screen !== "checking") return;
    let active = true;
    readSessionUser().then((user) => {
      if (active) setSession(user ? { screen: "app", user } : { screen: "landing" });
    }).catch(() => {
      if (active) setSession({ screen: "unavailable" });
    });
    return () => { active = false; };
  }, [session.screen]);

  const updateSession = useCallback((user: User | null) => {
    if (user) {
      setSession((current) => current.screen === "app" ? { screen: "app", user } : current);
    } else {
      setSession({ screen: "login" });
      setNotice("Sesi telah berakhir. Silakan masuk kembali.");
    }
  }, []);

  const logout = async () => {
    try {
      await authApi.logout();
    } catch (error) {
      if (!(error instanceof ApiClientError && error.status === 401)) {
        throw new Error("Belum berhasil keluar. Periksa koneksi Anda dan coba lagi.");
      }
    }
    setSession({ screen: "landing" });
    setNotice("Anda telah keluar dari aplikasi.");
  };

  if (session.screen === "checking") return <SessionPending />;
  if (session.screen === "unavailable") {
    return (
      <main className="min-h-screen grid place-items-center p-6 text-center">
        <div>
          <p role="alert" className="text-sm text-[#35536F]">Sesi belum bisa diperiksa. Periksa koneksi Anda.</p>
          <button onClick={() => setSession({ screen: "checking" })}
            className="mt-4 rounded-xl bg-[#1E4E8C] px-5 py-2 text-sm font-semibold text-white">Coba lagi</button>
          <button onClick={() => setSession({ screen: "landing" })}
            className="ml-3 text-sm font-semibold text-[#1E4E8C]">Buka halaman publik</button>
        </div>
      </main>
    );
  }
  if (session.screen === "app") {
    // A different account or role must never inherit the previous workspace's lists or dialogs.
    return (
      <ConfirmationProvider key={session.user.id + "-" + session.user.role}>
        <Workspace currentUser={session.user} onSessionChange={updateSession} onLogout={logout}
          initialProgramId={session.selectedId} welcome={session.welcome} />
      </ConfirmationProvider>
    );
  }

  const openLogin = (programId?: number) => {
    setLoginProgramId(programId);
    setNotice(null);
    setSession({ screen: "login" });
  };
  return (
    <>
      {session.screen === "landing" ? (
        <PublicLanding onOpenLogin={() => openLogin()} onSelectProgram={openLogin} />
      ) : (
        <LoginScreen onLoginSuccess={(user) => {
          setSession({ screen: "app", user, selectedId: loginProgramId, welcome: true });
          setLoginProgramId(undefined);
          setNotice(null);
        }} onBackToLanding={() => { setNotice(null); setSession({ screen: "landing" }); }} />
      )}
      <Toast message={notice} type={session.screen === "login" ? "error" : "success"} onClose={() => setNotice(null)} />
    </>
  );
}

function Workspace({ currentUser, onSessionChange, onLogout, initialProgramId, welcome }: {
  currentUser: User;
  onSessionChange: (user: User | null) => void;
  onLogout: () => Promise<void>;
  initialProgramId?: number;
  welcome?: boolean;
}) {
  const { ask, discard, hasDraft } = useConfirmation();
  const {
    currentPage, setCurrentPage,
    previousPage,
    sidebarOpen, setSidebarOpen,
    selectedProgramId, setSelectedProgramId,
    targetAdviceProgramId, setTargetAdviceProgramId,
    users,
    programs,
    adviceRecords,
    surveys,
    userModalOpen, setUserModalOpen,
    editingUser, setEditingUser,
    activityModalOpen, setActivityModalOpen,
    editingActivity, setEditingActivity,
    scheduleModalOpen, setScheduleModalOpen,
    targetProgramForSchedule, setTargetProgramForSchedule,
    costModalOpen, setCostModalOpen,
    targetProgramForCost, setTargetProgramForCost,
    showToast,
    handleViewProgram,
    handleViewMasterActivity,
    handleNavigateSchedulePage,
    handleClaimProgram,
    handleAcceptAssignment,
    handleReleaseAssignment,
    handleDeleteAssignment,
    handleSaveUser,
    handleDeleteUser,
    handleResetPassword,
    handleDeleteActivity,
    handleSaveActivity,
    handleSaveSurvey,
    handleDeleteSurvey,
    handleVerifySurvey,
    handleRejectSurvey,
    handleRequestRevision,
    handleCreateProgramFromSurvey,
    handleSaveSchedule,
    handleSaveProgress,
    handleMarkComplete,
    handleVerifyCost,
    handleSaveCost,
    handleUpdateAdviceStatus,
    handleDeleteAdvice,
    refreshAdvice, refreshAll, isRefreshing, refreshFailed,
    pendingNotificationCount,
    toast, setToast,
  } = useAppState({ currentUser, onSessionChange, hasDraft, initialProgramId, welcome });

  const navigate = (page: PageType) => {
    if (page !== currentPage) discard(() => {
      setCurrentPage(page);
      // Another account may have submitted or reviewed a survey since the last poll.
      if (page === "adminsurvey" || page === "survey") void refreshAll();
    });
  };
  const programName = (id: number) => programs.find(p => p.id === id)?.nama ?? "kegiatan ini";
  const saveActivity = (data: Partial<Program>) => {
    const owner = editingActivity && operatorAssignment(editingActivity);
    const previous = owner?.name || users.find(u => String(u.id) === owner?.id)?.nama || "operator saat ini";
    const next = data.operatorPengelola;
    const changed = owner?.id && owner.id !== String(data.operatorPengelolaId);
    const assignment = changed
      ? next ? `Alihkan penugasan dari ${previous} kepada ${next}?` : `Lepas penugasan ${previous}?`
      : next ? `Operator yang ditugaskan adalah ${next}.` : "Kegiatan belum ditugaskan kepada operator.";
    ask({ title: editingActivity ? "Simpan perubahan kegiatan?" : "Simpan kegiatan baru?",
      message: `Simpan “${data.nama}”? ${assignment}`, danger: Boolean(changed && !next),
      confirmLabel: "Ya, Simpan", onConfirm: () => handleSaveActivity(data) });
  };

  // Active App Screen
  const selectedProgram = programs.find((p) => p.id === selectedProgramId);

  return (
    <div className="min-h-screen flex bg-[#F4F7FA]">
      <Sidebar
        currentUser={currentUser}
        currentPage={currentPage}
        isOpen={sidebarOpen}
        onNavigate={navigate}
        onLogout={() => ask({
          title: "Keluar dari aplikasi?",
          confirmLabel: "Ya, Keluar",
          message: hasDraft() ? "Perubahan yang belum disimpan akan hilang jika Anda keluar." : "Anda perlu masuk kembali untuk menggunakan aplikasi.",
          onConfirm: onLogout,
        })}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <Topbar
          currentUser={currentUser}
          currentPage={currentPage}
          pendingNotificationCount={pendingNotificationCount}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          onNavigate={navigate}
        />

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">
          {refreshFailed && (
            <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FAD8B8] bg-[#FFF7EE] px-4 py-3 text-sm text-[#85531B]">
              <span>Sebagian data belum berhasil diperbarui. Aplikasi akan mencoba lagi secara otomatis.</span>
              <button onClick={() => void refreshAll()} className="font-semibold underline">Coba lagi</button>
            </div>
          )}
          {(currentPage === "detail" || currentPage === "masteractivitydetail") && !selectedProgram && (
            <div role="status" className="rounded-2xl bg-white p-6 text-center text-[#35536F]">
              <p>Kegiatan ini sudah tidak tersedia.</p>
              <button className="mt-3 font-semibold text-[#1E4E8C]" onClick={() =>
                navigate(currentPage === "masteractivitydetail" ? "masteractivities" : previousPage)}>
                Kembali ke daftar
              </button>
            </div>
          )}
          {currentPage === "dashboard" && (
            <DashboardView
              currentUser={currentUser}
              programs={programs}
              adviceRecords={adviceRecords}
              surveys={surveys}
              onNavigate={navigate}
              onSelectProgram={id => discard(() => handleViewProgram(id))}
              onAdviceCreated={refreshAdvice}
              onDeleteAdvice={handleDeleteAdvice}
              onRefresh={refreshAll}
              isRefreshing={isRefreshing}
              onDeleteProgram={handleDeleteActivity}
              onDeleteSurvey={handleDeleteSurvey}
              initialAdviceProgramId={targetAdviceProgramId}
              onClearInitialAdviceProgramId={() => setTargetAdviceProgramId(null)}
            />
          )}

          {currentPage === "users" && currentUser.role === "Admin" && (
            <UsersView
              users={users}
              currentUser={currentUser}
              onOpenAddUser={() => { setEditingUser(null); setUserModalOpen(true); }}
              onOpenEditUser={(u: User) => { setEditingUser(u); setUserModalOpen(true); }}
              onDeleteUser={handleDeleteUser}
              onResetPassword={handleResetPassword}
            />
          )}

          {currentPage === "masteractivities" && currentUser.role === "Admin" && (
            <MasterActivitiesView
              programs={programs}
              onOpenAddActivity={() => { setEditingActivity(null); setActivityModalOpen(true); }}
              onOpenEditActivity={(p: Program) => { setEditingActivity(p); setActivityModalOpen(true); }}
              onViewProgram={handleViewMasterActivity}
              onDeleteActivity={handleDeleteActivity}
            />
          )}

          {currentPage === "programs" && (
            <ProgramsView
              currentUser={currentUser}
              programs={programs}
              onViewProgram={handleViewProgram}
              onOpenScheduleModal={(p: Program) => { setTargetProgramForSchedule(p); setScheduleModalOpen(true); }}
              onClaimProgram={(id) => ask({
                title: "Ambil kegiatan?", message: `Ambil tanggung jawab untuk “${programName(id)}”?`,
                confirmLabel: "Ya, Ambil", onConfirm: () => handleClaimProgram(id),
              })}
              onNavigateSchedulePage={handleNavigateSchedulePage}
              onAcceptAssignment={(id, assignment) => ask({
                title: "Terima penugasan?", message: `Terima penugasan untuk “${programName(id)}”?`,
                confirmLabel: "Ya, Terima", onConfirm: () => handleAcceptAssignment(id, assignment),
              })}
              onReleaseAssignment={(id, assignment) => ask({
                title: "Lepas penugasan?", message: `“${programName(id)}” akan tersedia untuk operator lain.`,
                confirmLabel: "Ya, Lepaskan", danger: true, onConfirm: () => handleReleaseAssignment(id, assignment),
              })}
              onDeleteAssignment={(id, assignment) => ask({
                title: "Hapus penugasan?", message: `Hapus penugasan pada “${programName(id)}”? Kegiatan tetap tersimpan.`,
                confirmLabel: "Ya, Hapus", danger: true, onConfirm: () => handleDeleteAssignment(id, assignment),
              })}
            />
          )}

          {currentPage === "survey" && (
            <SurveyView
              currentUser={currentUser}
              programs={programs}
              surveys={surveys}
              onSaveSurvey={handleSaveSurvey}
              onDeleteSurvey={handleDeleteSurvey}
            />
          )}

          {currentPage === "adminsurvey" && (
            <AdminSurveyView
              currentUser={currentUser}
              surveys={surveys}
              onRefresh={refreshAll}
              isRefreshing={isRefreshing}
              programs={programs}
              operators={users}
              onVerifySurvey={handleVerifySurvey}
              onRejectSurvey={handleRejectSurvey}
              onRequestRevision={handleRequestRevision}
              onCreateProgramFromSurvey={handleCreateProgramFromSurvey}
            />
          )}

          {currentPage === "schedule" && (
            <ScheduleView
              key={selectedProgramId}
              currentUser={currentUser}
              programs={programs}
              selectedProgramId={selectedProgramId}
              onSelectProgramId={id => { if (id !== selectedProgramId) discard(() => setSelectedProgramId(id)); }}
              onBack={() => navigate("programs")}
              onOpenScheduleModal={(p: Program) => { setTargetProgramForSchedule(p); setScheduleModalOpen(true); }}
              onOpenCostModal={(p: Program) => { setTargetProgramForCost(p); setCostModalOpen(true); }}
              onSaveProgress={handleSaveProgress}
              onMarkComplete={handleMarkComplete}
              onVerifyCost={handleVerifyCost}
              onNotify={showToast}
            />
          )}

          {currentPage === "history" && (
            <HistoryView
              currentUser={currentUser}
              programs={programs}
              selectedProgramId={selectedProgramId}
              onSelectProgramId={setSelectedProgramId}
            />
          )}

          {currentPage === "reports" && (
            <ReportsView
              currentUser={currentUser}
              programs={programs}
              onNotify={(msg: string) => showToast(msg)}
            />
          )}

          {currentPage === "detail" && selectedProgram && (
            <DetailView
              program={selectedProgram}
              currentUser={currentUser}
              onBack={() => setCurrentPage(previousPage)}
              onNavigateToDashboardAdvice={(programId: number) => { setTargetAdviceProgramId(programId); setCurrentPage("dashboard"); }}
              onNotify={showToast}
            />
          )}

          {currentPage === "masteractivitydetail" && selectedProgram && (
            <MasterActivityDetailView
              program={selectedProgram}
              currentUser={currentUser}
              onBack={() => setCurrentPage("masteractivities")}
              onNotify={showToast}
            />
          )}

          {currentPage === "profile" && (
            <ProfileView
              onProfileSaved={changes => onSessionChange({ ...currentUser, ...changes })}
              onNotify={showToast}
              currentUser={currentUser}
              adviceRecords={adviceRecords}
              onDeleteAdvice={handleDeleteAdvice}
              onUpdateAdviceStatus={(id) => ask({
                title: "Perbarui status arahan?", message: `Tandai arahan ini sebagai sudah ditindaklanjuti?`,
                confirmLabel: "Ya, Perbarui", onConfirm: () => handleUpdateAdviceStatus(id),
              })}
              onNavigateToProgram={id => discard(() => handleNavigateSchedulePage(id))}
            />
          )}
        </main>
      </div>

      {userModalOpen && (
        <UserModal user={editingUser} onClose={() => { setUserModalOpen(false); setEditingUser(null); }} onSave={(data) => ask({
                title: "Simpan pengguna?", message: `Simpan data pengguna “${data.nama}”?`,
                confirmLabel: "Ya, Simpan", onConfirm: () => handleSaveUser(data),
              })} />
      )}
      {activityModalOpen && (
        <ActivityModal activity={editingActivity} operators={users} onClose={() => { setActivityModalOpen(false); setEditingActivity(null); }} onSave={saveActivity} />
      )}
      {scheduleModalOpen && targetProgramForSchedule && (
        <ScheduleModal program={targetProgramForSchedule} sourceSurvey={surveys.find((sv) => sv.programId != null && String(sv.programId) === String(targetProgramForSchedule.id)) ?? null} onClose={() => { setScheduleModalOpen(false); setTargetProgramForSchedule(null); }} onSave={(data) => ask({
                title: "Simpan pengaturan?", message: `Simpan jadwal dan target “${targetProgramForSchedule.nama}”?`,
                confirmLabel: "Ya, Simpan", onConfirm: () => handleSaveSchedule(data),
              })} />
      )}
      {costModalOpen && targetProgramForCost && (
        <CostModal program={targetProgramForCost} onClose={() => { setCostModalOpen(false); setTargetProgramForCost(null); }} onSave={(data) => ask({
                title: "Simpan biaya?", message: `Catat biaya ${currency(data.nominal)} untuk “${targetProgramForCost.nama}”?`,
                confirmLabel: "Ya, Simpan", onConfirm: () => handleSaveCost(data),
              })} />
      )}
      <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: null })} />
    </div>
  );
}
