export default function MerchantOwnerLoading() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-6 w-40 rounded-lg bg-slate-200/80" />
          <div className="h-4 w-64 rounded-lg bg-slate-200/60" />
        </div>
        <div className="h-9 w-24 rounded-xl bg-slate-200/70" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2">
            <div className="h-3 w-16 rounded bg-slate-200/70" />
            <div className="h-7 w-12 rounded bg-slate-200/90" />
          </div>
        ))}
      </div>

      <div className="h-64 rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
        <div className="h-4 w-32 rounded bg-slate-200/80" />
        <div className="h-40 w-full rounded-xl bg-slate-100" />
      </div>
    </div>
  );
}
