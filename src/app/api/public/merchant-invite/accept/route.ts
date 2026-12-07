import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { merchantInviteCompleteSchema } from "@/lib/loyalty/schemas";
import { sha256Hex } from "@/lib/security/tokens";
import { enqueueWebhookEvent } from "@/lib/webhooks/dispatcher";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = merchantInviteCompleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || "Invalid invitation completion payload.",
        },
        { status: 400 },
      );
    }

    const tokenDigest = sha256Hex(parsed.data.token);
    const admin = createSupabaseAdminClient();

    const { data: invData } = await admin.rpc("get_merchant_invitation_preview", {
      p_token_digest: tokenDigest,
    });

    const invitation = invData as {
      invitation_id: string;
      email: string;
      status: string;
      expires_at: string;
      business_name: string;
      owner_name: string;
      email_has_existing_account: boolean;
    } | null;

    if (!invitation) {
      return NextResponse.json(
        { ok: false, error: "Invalid merchant invitation link." },
        { status: 404 },
      );
    }

    if (invitation.status !== "PENDING") {
      return NextResponse.json(
        { ok: false, error: "This merchant invitation is no longer active or has expired." },
        { status: 410 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user: existingSessionUser },
    } = await supabase.auth.getUser();

    const targetEmail = invitation.email.toLowerCase();

    if (existingSessionUser) {
      const sessEmail = (existingSessionUser.email || "").toLowerCase();
      if (sessEmail !== targetEmail) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "You are currently signed in with a different email. Please sign out and sign in with the approved email address.",
          },
          { status: 403 },
        );
      }
    } else if (invitation.email_has_existing_account) {
      const { data: signedIn, error: signInErr } =
        await supabase.auth.signInWithPassword({
          email: targetEmail,
          password: parsed.data.password,
        });
      if (signInErr || !signedIn.user) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "An account already exists for this email. Enter your existing account password to link and activate your merchant workspace.",
          },
          { status: 401 },
        );
      }
    } else {
      const fullName = parsed.data.fullName.trim() || invitation.owner_name;
      // Only after verifying the admin-approved payment invitation digest can a merchant user be created
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: targetEmail,
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          preferred_locale: parsed.data.preferredLanguage,
        },
      });

      if (createErr || !created.user) {
        return NextResponse.json(
          {
            ok: false,
            error: createErr?.message || "Could not create merchant user account.",
          },
          { status: 400 },
        );
      }

      const { error: signInAfterCreateErr } =
        await supabase.auth.signInWithPassword({
          email: targetEmail,
          password: parsed.data.password,
        });
      if (signInAfterCreateErr) {
        return NextResponse.json(
          { ok: false, error: signInAfterCreateErr.message },
          { status: 500 },
        );
      }
    }

    const { data: completed, error: completeErr } = await supabase.rpc(
      "complete_merchant_invitation",
      { p_token_digest: tokenDigest },
    );

    if (completeErr || !completed) {
      return NextResponse.json(
        {
          ok: false,
          error: completeErr?.message || "Failed to provision merchant workspace.",
        },
        { status: 400 },
      );
    }

    const done = completed as {
      organization_id: string;
      subscription_id?: string;
      idempotent_replay?: boolean;
    };

    if (!done.idempotent_replay) {
      await enqueueWebhookEvent({
        eventType: "merchant.activated",
        idempotencyKey: `merchant.activated:${done.organization_id}`,
        organizationId: done.organization_id,
        payload: {
          organization_id: done.organization_id,
          subscription_id: done.subscription_id ?? null,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      redirectUrl: "/merchant/onboarding",
      organizationId: done.organization_id,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to complete merchant invitation." },
      { status: 500 },
    );
  }
}
