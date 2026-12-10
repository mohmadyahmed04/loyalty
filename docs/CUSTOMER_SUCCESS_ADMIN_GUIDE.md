# RECALL — Customer Success Admin Guide (`/admin/customer-success`)

## 1. Access & Security
- Route: [/admin/customer-success](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/admin/(console)/customer-success/page.tsx)
- Protected by `requirePlatformAdmin()` and `FORCE ROW LEVEL SECURITY` (`is_platform_admin()`) on `merchant_cs_profiles`, `merchant_contact_history`, `merchant_health_snapshots`, and `cs_tasks` ([0014_customer_success_command_center.sql](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/supabase/migrations/0014_customer_success_command_center.sql)).
- Merchant `OWNER` and Cashier `STAFF` accounts cannot access CS profiles, notes, or contact history.

---

## 2. Separating CS Pipeline from Subscription Status
- **Subscription Status** (`subscriptions.status`: `UNPAID`, `ACTIVE`, `EXPIRED`, `SUSPENDED`, `CANCELLED`) governs entitlements.
- **CS Stage** (`merchant_cs_profiles.cs_stage`: `NEW_MERCHANT`, `ONBOARDING`, `FIRST_VALUE_ACHIEVED`, `ADOPTION`, `HEALTHY`, `NEEDS_ATTENTION`, `AT_RISK`, `RENEWAL_DUE`, `CHURNED`, `WIN_BACK`, `REACTIVATED`) governs founder follow-up workflow and never alters billing entitlements.

---

## 3. Daily Operating Workflow
1. Review **Verified Financial Metrics** vs. **Operational & CS Metrics** in Overview.
2. Work through the **Prioritized Daily Action Queue** (1. Critical issues → 7. Win-back).
3. Inspect any **Merchant Success Profile** to review privacy-preserving aggregated activity, 6-component Health Score breakdown, 30-day playbook dates, and interaction log.
4. Record calls, manual WhatsApp/email outreach (with duration in minutes), feedback/NPS, and follow-up dates.
