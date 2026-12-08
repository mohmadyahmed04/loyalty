import { RecallMark } from "@/components/brand/recall-logo";

export default function LoadingPage() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 px-4 py-12">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white p-2 shadow-xs">
        <RecallMark theme="light" className="h-full w-full animate-pulse" />
      </div>
      <p className="text-xs font-medium text-[#64748B]">Loading Recall...</p>
    </div>
  );
}
