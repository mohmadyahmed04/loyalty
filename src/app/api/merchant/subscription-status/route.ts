import { NextResponse } from "next/server";
import { getAuthContext, getMerchantEntitlements } from "@/lib/auth/session";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth || !auth.membership) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const entitlements = await getMerchantEntitlements({
    ...auth,
    membership: auth.membership,
  });

  return NextResponse.json(
    {
      ok: true,
      operational: entitlements.operational,
      status: entitlements.status,
      currentPeriodEndsAt: entitlements.currentPeriodEndsAt,
      daysRemaining: entitlements.daysRemaining,
      canPublishProgram: entitlements.canPublishProgram,
    },
    { headers: { "Cache-Control": "no-store, private" } },
  );
}
