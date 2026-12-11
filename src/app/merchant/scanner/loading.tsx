export default function ScannerLoading() {
  return (
    <div className="min-h-dvh bg-[#F8F9FB] px-4 py-6 pb-[calc(6.75rem+env(safe-area-inset-bottom))] animate-pulse">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="h-6 w-36 rounded-lg bg-slate-200/80" />
        <div className="aspect-square w-full max-w-xs mx-auto rounded-3xl bg-slate-200/70" />
        <div className="h-12 w-full rounded-xl bg-white border border-[#E2E8F0]" />
      </div>
    </div>
  );
}
