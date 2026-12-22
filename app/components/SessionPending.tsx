export function SessionPending() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <p role="status" className="flex items-center gap-3 text-sm font-semibold text-[#35536F]">
        <span aria-hidden="true" className="h-5 w-5 rounded-full border-2 border-[#C8DCEC] border-t-[#1E4E8C] motion-safe:animate-spin" />
        Memeriksa sesi…
      </p>
    </main>
  );
}
