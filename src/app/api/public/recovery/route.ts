import { NextResponse } from "next/server";

/**
 * Phone-based card recovery endpoint.
 * Disabled until real SMS OTP verification infrastructure is configured (Section 11).
 */
export async function POST() {
  return NextResponse.json(
    {
      error: "PHONE_RECOVERY_UNAVAILABLE",
      message:
        "Phone-based card recovery is disabled because phone OTP verification is not configured. Ask staff in-store to re-issue your personal card link.",
    },
    { status: 501 },
  );
}
