"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function MoreSignOutButton({ isAr }: { isAr: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);

  async function handleSignOut() {
    setLoading(true);
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className="flex w-full min-h-[48px] items-center justify-between px-4 py-3 text-sm font-semibold text-rose-600 hover:bg-rose-50/70 transition-colors cursor-pointer"
    >
      <span className="flex items-center gap-3">
        <LogOut className="h-4 w-4 shrink-0" />
        <span>{isAr ? "تسجيل الخروج" : "Sign Out"}</span>
      </span>
    </button>
  );
}
