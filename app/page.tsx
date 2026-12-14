"use client";

import { ConfirmationProvider, useConfirmation } from "./components/ui/ConfirmationProvider";
import { currency, operatorAssignment } from "./utils/helpers";
import type { PageType, Program, User } from "@/app/types";
import { PublicLanding } from "@/app/components/PublicLanding";
import { LoginScreen } from "@/app/components/LoginScreen";
import { Sidebar } from "@/app/components/Sidebar";
import { Topbar } from "@/app/components/Topbar";
import { Toast } from "@/app/components/Toast";
import { DashboardView } from "@/app/components/views/DashboardView";
import { UsersView } from "@/app/components/views/UsersView";
import { MasterActivitiesView } from "@/app/components/views/MasterActivitiesView";
import { ProgramsView } from "@/app/components/views/ProgramsView";
import { SurveyView } from "@/app/components/views/SurveyView";
import { AdminSurveyView } from "@/app/components/views/AdminSurveyView";
import { ScheduleView } from "@/app/components/views/ScheduleView";
import { HistoryView } from "@/app/components/views/HistoryView";
import { ReportsView } from "@/app/components/views/ReportsView";
import { DetailView } from "@/app/components/views/DetailView";
import { MasterActivityDetailView } from "@/app/components/views/MasterActivityDetailView";
import { ProfileView } from "@/app/components/views/ProfileView";
import { UserModal, ActivityModal, ScheduleModal, CostModal } from "@/app/components/Modals";
import { useAppState } from "@/app/hooks/useAppState";

export default function Home() {
  return <ConfirmationProvider><Application /></ConfirmationProvider>;
}

function Application() {
  const { ask, discard, hasDraft } = useConfirmation();
  const {
    screen, setScreen,
    currentPage, setCurrentPage,
    previousPage,
    sidebarOpen, setSidebarOpen,
    selectedProgramId, setSelectedProgramId,
    targetAdviceProgramId, setTargetAdviceProgramId,
    currentUser, setCurrentUser,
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
    handleLoginSuccess,
    handleLogout,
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
    refreshAdvice,
    pendingNotificationCount,
    toast, setToast,
  } = useAppState();

  // Public Landing Screen
  if (screen === "landing") {
    return (
      <>
        <PublicLanding
          onOpenLogin={() => setScreen("login")}
          onSelectProgram={(id) => {
            setSelectedProgramId(id);
            setScreen("login");
          }}
        />
        <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: null })} />
      </>
    );
  }

  // Login Screen
  if (screen === "login") {
    return (
      <>
        <LoginScreen onLoginSuccess={handleLoginSuccess} onBackToLanding={() => setScreen("landing")} />
        <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: null })} />
      </>
    );
  }

  const navigate = (page: PageType) => {
    if (page !== currentPage) discard(() => setCurrentPage(page));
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
  const selectedProgram = programs.find((p) => p.id === selectedProgramId) || programs[0];

  return (
    <div className="min-h-screen flex bg-[#F4F7FA]">
      {currentUser && (
        <Sidebar
          currentUser={currentUser}
          currentPage={currentPage}
          isOpen={sidebarOpen}
          onNavigate={navigate}
          onLogout={() => ask({ title: "Keluar dari aplikasi?", confirmLabel: "Ya, Keluar",
            message: hasDraft() ? "Perubahan yang belum disimpan akan hilang jika Anda keluar." : "Anda perlu masuk kembali untuk menggunakan aplikasi.",
            onConfirm: handleLogout })}
          onCloseMobile={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {currentUser && (
          <Topbar
            currentUser={currentUser}
            currentPage={currentPage}
            pendingNotificationCount={pendingNotificationCount}
            onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
            onNavigate={navigate}
          />
        )}

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">
          {currentUser && currentPage === "dashboard" && (
            <DashboardView
              currentUser={currentUser}
              programs={programs}
              adviceRecords={adviceRecords}
              surveys={surveys}
              onNavigate={navigate}
              onSelectProgram={id => discard(() => handleViewProgram(id))}
              onDeleteProgram={handleDeleteActivity}
              onDeleteSurvey={handleDeleteSurvey}
              onAdviceCreated={refreshAdvice}
              initialAdviceProgramId={targetAdviceProgramId}
              onClearInitialAdviceProgramId={() => setTargetAdviceProgramId(null)}
            />
          )}

          {currentUser && currentPage === "users" && currentUser.role === "Admin" && (
            <UsersView
              users={users}
              currentUser={currentUser}
              onOpenAddUser={() => { setEditingUser(null); setUserModalOpen(true); }}
              onOpenEditUser={(u: User) => { setEditingUser(u); setUserModalOpen(true); }}
              onDeleteUser={handleDeleteUser}
              onResetPassword={handleResetPassword}
            />
          )}

          {currentUser && currentPage === "masteractivities" && currentUser.role === "Admin" && (
            <MasterActivitiesView
              programs={programs}
              onOpenAddActivity={() => { setEditingActivity(null); setActivityModalOpen(true); }}
              onOpenEditActivity={(p: Program) => { setEditingActivity(p); setActivityModalOpen(true); }}
              onViewProgram={handleViewMasterActivity}
              onDeleteActivity={handleDeleteActivity}
            />
          )}

          {currentUser && currentPage === "programs" && (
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

          {currentUser && currentPage === "survey" && (
            <SurveyView
              currentUser={currentUser}
              programs={programs}
              surveys={surveys}
              onSaveSurvey={handleSaveSurvey}
              onDeleteSurvey={handleDeleteSurvey}
              onNavigateToProgram={id => discard(() => handleNavigateSchedulePage(id))}
            />
          )}

          {currentUser && currentPage === "adminsurvey" && (
            <AdminSurveyView
              currentUser={currentUser}
              surveys={surveys}
              programs={programs}
              operators={users}
              onVerifySurvey={handleVerifySurvey}
              onRejectSurvey={handleRejectSurvey}
              onRequestRevision={handleRequestRevision}
              onCreateProgramFromSurvey={handleCreateProgramFromSurvey}
              onViewProgram={handleViewProgram}
            />
          )}

          {currentUser && currentPage === "schedule" && (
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

          {currentUser && currentPage === "history" && (
            <HistoryView
              currentUser={currentUser}
              programs={programs}
              selectedProgramId={selectedProgramId}
              onSelectProgramId={setSelectedProgramId}
            />
          )}

          {currentUser && currentPage === "reports" && (
            <ReportsView
              currentUser={currentUser}
              programs={programs}
              onNotify={(msg: string) => showToast(msg)}
            />
          )}

          {currentUser && currentPage === "detail" && selectedProgram && (
            <DetailView
              program={selectedProgram}
              currentUser={currentUser}
              onBack={() => setCurrentPage(previousPage)}
              onNavigateToDashboardAdvice={(programId: number) => { setTargetAdviceProgramId(programId); setCurrentPage("dashboard"); }}
              onNotify={showToast}
            />
          )}

          {currentUser && currentPage === "masteractivitydetail" && selectedProgram && (
            <MasterActivityDetailView
              program={selectedProgram}
              currentUser={currentUser}
              onBack={() => setCurrentPage("masteractivities")}
              onNotify={showToast}
            />
          )}

          {currentUser && currentPage === "profile" && (
            <ProfileView
              onProfileSaved={changes => setCurrentUser({ ...currentUser, ...changes })}
              onNotify={showToast}
              currentUser={currentUser}
              adviceRecords={adviceRecords}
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
