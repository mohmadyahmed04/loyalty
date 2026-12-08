import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { dispatchPaymentApprovalEmailDirect } from "@/lib/email/resend";
import { getWebhookSigningSecret, signWebhookPayload } from "@/lib/security/tokens";

export async function enqueueWebhookEvent(input: {
  eventType: string;
  idempotencyKey: string;
  organizationId?: string | null;
  applicationId?: string | null;
  payload: Record<string, unknown>;
}): Promise<void> {
  const admin = createSupabaseAdminClient();
  await admin.from("webhook_events").upsert(
    {
      event_type: input.eventType,
      idempotency_key: input.idempotencyKey,
      organization_id: input.organizationId ?? null,
      application_id: input.applicationId ?? null,
      payload: input.payload,
      delivery_status: "PENDING",
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true },
  );
  await dispatchPendingWebhookEvents(5);
}

export async function notifyAutomationPaymentSubmitted(payload: {
  paymentRequestId: string;
  notificationJobId?: string | null;
}): Promise<{ delivered: boolean; providerMessageId?: string; error?: string }> {
  const baseUrl = process.env.AUTOMATION_SERVICE_URL?.trim().replace(/\/+$/, "");
  if (baseUrl) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify(payload);

    try {
      const secret =
        process.env.INTERNAL_SERVICE_SECRET?.trim() || getWebhookSigningSecret();
      const sig = signWebhookPayload(secret, timestamp, body);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(`${baseUrl}/internal/events/payment-submitted`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Recall-Timestamp": timestamp,
          "X-Recall-Signature": `sha256=${sig}`,
        },
        body,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        return { delivered: true };
      }
    } catch {
      // Fall through to direct server-side Resend dispatch
    }
  }

  return dispatchPaymentApprovalEmailDirect(payload.paymentRequestId);
}

export async function dispatchPendingWebhookEvents(limit = 20): Promise<{
  attempted: number;
  sent: number;
  failed: number;
  skipped: number;
}> {
  const admin = createSupabaseAdminClient();
  const baseUrl = process.env.AUTOMATION_SERVICE_URL?.trim().replace(/\/+$/, "");

  const { data: events } = await admin
    .from("webhook_events")
    .select("id, event_type, idempotency_key, organization_id, application_id, payload, attempts")
    .eq("delivery_status", "PENDING")
    .order("created_at", { ascending: true })
    .limit(limit);

  const list = events || [];
  if (list.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, skipped: 0 };
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const evt of list) {
    if (!baseUrl) {
      await admin
        .from("webhook_events")
        .update({
          delivery_status: "SKIPPED",
          attempts: (evt.attempts ?? 0) + 1,
          last_error: "AUTOMATION_SERVICE_URL not configured",
        })
        .eq("id", evt.id);
      skipped++;
      continue;
    }

    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({
      id: evt.id,
      event: evt.event_type,
      idempotencyKey: evt.idempotency_key,
      organizationId: evt.organization_id,
      applicationId: evt.application_id,
      timestamp,
      data: evt.payload,
    });

    try {
      const secret =
        process.env.INTERNAL_SERVICE_SECRET?.trim() || getWebhookSigningSecret();
      const signature = signWebhookPayload(secret, timestamp, body);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(`${baseUrl}/internal/events/lifecycle`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Recall-Event": evt.event_type,
          "X-Recall-Delivery-Id": evt.id,
          "X-Recall-Idempotency-Key": evt.idempotency_key,
          "X-Recall-Timestamp": timestamp,
          "X-Recall-Signature": `sha256=${signature}`,
        },
        body,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (res.ok) {
        await admin
          .from("webhook_events")
          .update({
            delivery_status: "SENT",
            attempts: (evt.attempts ?? 0) + 1,
            response_status: res.status,
            sent_at: new Date().toISOString(),
            last_error: null,
          })
          .eq("id", evt.id);
        sent++;
      } else {
        await admin
          .from("webhook_events")
          .update({
            delivery_status: "FAILED",
            attempts: (evt.attempts ?? 0) + 1,
            response_status: res.status,
            last_error: `HTTP ${res.status}`,
          })
          .eq("id", evt.id);
        failed++;
      }
    } catch (err) {
      await admin
        .from("webhook_events")
        .update({
          delivery_status: "FAILED",
          attempts: (evt.attempts ?? 0) + 1,
          last_error: err instanceof Error ? err.message : "Delivery failed",
        })
        .eq("id", evt.id);
      failed++;
    }
  }

  return { attempted: list.length, sent, failed, skipped };
}

export async function runSubscriptionLifecycleSweepSafe(): Promise<{
  reminded_7d: number;
  reminded_3d: number;
  expired: number;
} | null> {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("process_subscription_lifecycle");
    if (error || !data) return null;
    await dispatchPendingWebhookEvents(15);
    return data as { reminded_7d: number; reminded_3d: number; expired: number };
  } catch {
    return null;
  }
}
