# RECALL — Pricing Security Validation

1. **Server-Side Price Authority:** Client-submitted pricing is ignored; `submit_payment_request` and `requestNextRenewalPlanChangeAction` read authoritative `plans.price_egp` in PostgreSQL.
2. **Draft Plan Isolation:** `growth` and `partner` are `is_public = false` (`DRAFT`). `/pricing?preview=drafts` is gated by `auth?.profile.platform_role === "PLATFORM_ADMIN"`.
3. **Immutable Plan Snapshots:** `public.plan_versions` has `BEFORE UPDATE OR DELETE` trigger `prevent_mutation()` and `REVOKE INSERT, UPDATE, DELETE FROM anon, authenticated`.
4. **Privilege Escalation Prevention:** `admin_publish_plan` and `admin_archive_plan` enforce `is_platform_admin()`. Merchants cannot update `subscriptions.agreed_price_egp` or `subscription_change_requests`.
5. **Audit Trail:** Plan creation, publication, archival, and merchant plan change requests all write to `public.audit_logs`.
