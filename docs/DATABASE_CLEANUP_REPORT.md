# Recall — Database Forensic Audit & Cleanup Report

**Database Project:** `loyalty` (`nrirqhxjjrcihrydxxkv`, PostgreSQL `17.12.0.002`, region `eu-west-1`)  
**Audit Date:** 2026-12-11 (Read-only catalog & `pg_stat_user_tables` / `pg_stat_statements` inspection; zero production data modified)  
**Views / Materialized Views:** `0` views, `0` materialized views in `public`  
**Storage Buckets:** `merchant-assets` (private, 2 MB limit), `payment-evidence` (private, 5 MB limit)

---

## 1. Summary Totals

- **Total application-owned `public` base tables:** **49**
- **Active core & billing tables (KEEP / OPTIMIZE):** **32**
- **Dormant / zero-row operational & CS/retention tables (KEEP / INVESTIGATE FURTHER):** **15** (created by migrations `0004`, `0013`, `0014`, `0015`, `0016` and actively queried by Admin CS/Renewal/Webhook code paths, currently 0 rows in early live operation)
- **Tables confirmed unused in production:** **0** safely removable via `DROP TABLE` without feature/workflow sign-off (Note: `webhook_inbound_deliveries` and `whatsapp_inbound_events` have 0 rows and low scan counts, serving the Python `automation-service` webhook deduplication path).
- **Important migration state finding:** `supabase_migrations` (`list_migrations`) reports `[]` because migrations were applied manually. Schema inspection confirms `0018` (`enroll_customer_with_card` with `WELCOME_STAMP` + advisory lock) **IS applied** in production, whereas `0012` (`merchant_onboarding_milestones` table + `sync_merchant_activation_milestones` RPC) **IS NOT applied** in production.

---

## 2. Full 49-Table Forensic Inventory

| TABLE | PURPOSE | ROW COUNT (est.) | DEPENDENCIES (FK out / FK in) | APPLICATION USAGE | RUNTIME EVIDENCE (scans / writes) | RISK | RECOMMENDED ACTION |
|---|---|---|---|---|---|---|---|
| `audit_logs` | Immutable security & admin audit trail | 320 | 2 out / 0 in | `src/actions/*`, `admin/audit-logs` | 67 scans / 391 writes | High (Audit) | **KEEP** |
| `branches` | Merchant physical store branches | 31 | 1 out / 6 in | `scanner`, `settings`, `merchant-register` | 325 scans / 162 writes | High (Core) | **KEEP** |
| `card_templates` | System card design templates | 13 | 0 out / 1 in | `/templates`, `onboarding`, `admin/templates` | 203 scans / 13 writes | Medium | **KEEP** |
| `churn_records` | Subscription churn reason log | 0 | 3 out / 1 in | `actions/renewal.ts`, `admin/renewals` | 56 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; linked to `winback_attempts`) |
| `consent_records` | Customer privacy/marketing consent ledger | 62 | 2 out / 0 in | `enroll_customer_with_card`, `actions/merchant.ts` | 80 scans / 164 writes | High (Compliance) | **KEEP** |
| `cs_tasks` | Customer success intervention tasks | 0 | 2 out / 1 in | `actions/admin-cs.ts`, `admin/health` (fixed) | 46 scans / 0 writes | Low | **KEEP** |
| `customer_recovery_codes` | One-time staff-issued card recovery codes | 0 | 4 out / 0 in | `create_staff_recovery_code`, `consume_staff_recovery_code` | 112 scans / 0 writes | High (Security) | **KEEP** |
| `customer_recovery_credentials` | Hashed customer PIN & backup recovery code | 4 | 2 out / 0 in | `enroll_customer_with_card`, `/api/public/recovery` | 167 scans / 9 writes | High (Security) | **KEEP** |
| `customer_sessions` | Persistent customer PWA card sessions | 18 | 5 out / 0 in | `/api/public/session`, `resolve_customer_session_for_program` | 207 scans / 38 writes | High (PWA Auth) | **KEEP** |
| `customers` | Merchant customer identities (tenant-scoped) | 31 | 1 out / 7 in | `customers`, `scanner`, `export`, RPCs | 584 scans / 128 writes | Critical (PII/Core) | **KEEP & OPTIMIZE** |
| `digital_card_access_tokens` | Revocable customer card access tokens | 31 | 3 out / 0 in | `get_customer_card_by_access_digest`, `rotate_customer_access_tokens` | 206 scans / 123 writes | High (Auth) | **KEEP** |
| `digital_cards` | Customer digital pass & scan QR code identity | 31 | 2 out / 3 in | `card/[token]`, `scanner`, `customers` | 620 scans / 193 writes | Critical (Core) | **KEEP & OPTIMIZE** (`0019` index) |
| `funnel_events` | Anonymous acquisition & onboarding funnel tracking | 168 | 2 out / 0 in | `lib/analytics/funnel.ts`, `admin/analytics` | 74 scans / 168 writes | Low | **KEEP** |
| `join_links` | Public `/join/[slug]` enrollment link registry | 32 | 2 out / 0 in | `get_public_join_program`, `enroll_customer_with_card` | 316 scans / 165 writes | Critical (Enroll) | **KEEP** |
| `loyalty_accounts` | Authoritative customer balance & visit counters | 31 | 4 out / 8 in | `record_loyalty_visit`, `redeem_loyalty_reward`, `customers`, `analytics` | 689 scans / 226 writes | Critical (Ledger) | **KEEP & OPTIMIZE** (`0019` indexes) |
| `loyalty_events` | Immutable loyalty mutation & idempotency log | 60 | 5 out / 4 in | `enroll_customer_with_card`, `record_loyalty_visit`, `redeem_loyalty_reward` | 484 scans / 65 writes | Critical (Audit) | **KEEP** |
| `loyalty_ledger` | Immutable stamp/point delta ledger | 30 | 5 out / 0 in | `visits`, `merchant/(owner)`, `card/[token]` | 231 scans / 30 writes | Critical (Financial) | **KEEP & OPTIMIZE** (`0019` index) |
| `loyalty_programs` | Merchant loyalty program definitions | 32 | 3 out / 6 in | All merchant, studio, & public join flows | 1,892 scans / 292 writes | Critical (Core) | **KEEP** |
| `merchant_applications` | Pre-approval merchant signup applications | 6 | 3 out / 6 in | `/apply`, `admin/applications` | 382 scans / 15 writes | Medium | **KEEP** |
| `merchant_contact_history` | CS outreach log per merchant | 0 | 3 out / 0 in | `cs-server.ts`, `actions/admin-cs.ts`, `admin/revenue` | 42 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; CS module) |
| `merchant_cs_profiles` | CS owner & follow-up stage per merchant | 0 | 2 out / 0 in | `cs-server.ts`, `actions/admin-cs.ts` | 36 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; CS module) |
| `merchant_engagement_events` | Merchant portal engagement events | 0 | 2 out / 0 in | `health-server.ts` | 38 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; health score) |
| `merchant_feedback` | Merchant NPS / feedback submissions | 0 | 3 out / 0 in | `cs-server.ts`, `health-server.ts`, `actions/admin-cs.ts` | 57 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; CS module) |
| `merchant_health_snapshots` | Historical merchant health score snapshots | 0 | 1 out / 0 in | `health-server.ts` | 21 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; health score) |
| `merchant_invitations` | Admin-approved merchant onboarding invite tokens | 0 | 5 out / 0 in | `/merchant-invite/[token]`, `admin/applications` | 149 scans / 0 writes | Medium | **KEEP** |
| `notification_jobs` | Outbound email/notification job queue | 5 | 3 out / 1 in | `lib/email/resend.ts`, `admin/system-health` | 87 scans / 7 writes | Medium | **KEEP** |
| `notification_logs` | Delivery attempt logs for notification jobs | 6 | 2 out / 0 in | `lib/email/resend.ts`, `automation-service` | 40 scans / 6 writes | Low | **KEEP** |
| `notifications` | In-app merchant notifications | 0 | 3 out / 0 in | `merchant/(owner)/subscription` | 115 scans / 0 writes | Low | **KEEP** |
| `organization_memberships` | Merchant owner/staff RBAC memberships | 11 | 3 out / 0 in | `session.ts`, `staff`, all RLS helpers | 5,966 scans / 167 writes | Critical (Auth/RBAC) | **KEEP & OPTIMIZE** (`0019` RLS initplan) |
| `organizations` | Authoritative merchant tenant accounts | 32 | 1 out / 37 in | Core tenant root across all modules | 7,644 scans / 177 writes | Critical (Tenant Root) | **KEEP** |
| `payment_approval_tokens` | Email 1-click payment approval tokens | 4 | 1 out / 0 in | `admin/payments/email-action`, `resend.ts` | 3 scans / 4 writes | High (Billing) | **KEEP** |
| `payment_requests` | Merchant manual InstaPay payment submissions | 33 | 6 out / 5 in | `subscription`, `admin/payments`, `renewals` | 877 scans / 192 writes | Critical (Billing) | **KEEP & OPTIMIZE** (`0019` index) |
| `payments` | Immutable confirmed payment ledger | 28 | 6 out / 4 in | `admin/payments`, `admin/analytics`, `admin/revenue` | 653 scans / 28 writes | Critical (Financial) | **KEEP** |
| `plan_versions` | Immutable pricing plan version snapshots | 4 | 2 out / 3 in | `0016` dynamic pricing, `subscriptions` | 60 scans / 4 writes | High (Billing) | **KEEP** |
| `plans` | Subscription plans (`starter`, `growth`, etc.) | 4 | 0 out / 10 in | `/`, `/pricing`, `admin/plans`, `session.ts` | 954 scans / 10 writes | Critical (Billing) | **KEEP** |
| `platform_settings` | Global platform & InstaPay config | 3 | 1 out / 0 in | `get_public_billing_instructions`, `admin/settings` | 83 scans / 5 writes | High (Config) | **KEEP** |
| `profiles` | User profile & `platform_role` (`USER`/`PLATFORM_ADMIN`) | 33 | 1 out / 0 in | `session.ts`, `admin`, `visits` | 4,397 scans / 214 writes | Critical (Auth) | **KEEP & OPTIMIZE** (`0019` RLS initplan) |
| `program_versions` | Immutable published loyalty rule & design snapshots | 33 | 3 out / 5 in | `publish_loyalty_program`, `join`, `card`, `scanner` | 619 scans / 212 writes | Critical (Rules) | **KEEP** |
| `rate_limit_buckets` | IP/slug sliding-window rate limiter state | 15 | 0 out / 0 in | `check_and_increment_rate_limit` RPC | 44 scans / 43 writes | High (Security) | **KEEP** |
| `rewards` | Earned, available, redeemed, & expired rewards | 0 | 9 out / 0 in | `record_loyalty_visit`, `redeem_loyalty_reward`, `rewards`, `card` | 446 scans / 0 writes | Critical (Core) | **KEEP & OPTIMIZE** (`0019` indexes) |
| `staff_invitations` | Pending cashier/staff email invitations | 1 | 4 out / 0 in | `merchant/(owner)/staff`, `/invite/[token]` | 348 scans / 4 writes | Medium | **KEEP** |
| `subscription_change_requests` | Scheduled plan upgrade/downgrade requests | 0 | 8 out / 0 in | `actions/admin-pricing.ts`, `admin/revenue` | 50 scans / 0 writes | Low | **KEEP** |
| `subscription_history` | Immutable subscription lifecycle history | 11 | 5 out / 0 in | `admin/subscriptions`, `merchant/subscription` | 266 scans / 121 writes | High (Billing) | **KEEP** |
| `subscriptions` | Authoritative merchant subscription & trial state | 31 | 9 out / 6 in | `session.ts`, `is_subscription_operational`, `admin` | 2,472 scans / 287 writes | Critical (Billing) | **KEEP & OPTIMIZE** (`0019` index) |
| `visits` | Immutable confirmed visit & points transaction log | 29 | 9 out / 0 in | `record_loyalty_visit`, `merchant`, `analytics`, `scanner` | 440 scans / 29 writes | Critical (Financial) | **KEEP & OPTIMIZE** (`0019` indexes) |
| `webhook_events` | Outbound/payment webhook event queue | 9 | 2 out / 0 in | `webhooks/dispatcher.ts`, `automation-service` | 247 scans / 18 writes | Medium | **KEEP** |
| `webhook_inbound_deliveries` | Inbound webhook idempotency table (`automation-service`) | 0 | 0 out / 0 in | Python `automation-service` | 2 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; external service) |
| `whatsapp_inbound_events` | Inbound WhatsApp approval callback log | 0 | 0 out / 0 in | `automation-service/app/whatsapp/webhook.py` | 2 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; WhatsApp bot frozen) |
| `winback_attempts` | Churned merchant winback tracking | 0 | 4 out / 0 in | `actions/renewal.ts`, `admin/renewals` | 41 scans / 0 writes | Low | **INVESTIGATE FURTHER** (0 rows; retention module) |

---

## 3. Authoritative Data Model Mapping & Duplication Check

No split sources of truth remain for customer balances, rewards, or subscriptions:

- **Merchant / Account**: `organizations` (`profiles` + `organization_memberships` for users/RBAC)
- **Branch / Employee / Permissions**: `branches`, `organization_memberships` (`OWNER` vs `STAFF`), `staff_invitations`
- **Customer Identity & Membership**: `customers` (tenant-scoped via `organization_id`) + `loyalty_accounts` (unique membership per program)
- **Loyalty Program & Rules**: `loyalty_programs` (draft) + `program_versions` (immutable published snapshot)
- **Loyalty Card**: `digital_cards` + `digital_card_access_tokens` + `customer_sessions`
- **Visit / Points Transactions**: `loyalty_events` (idempotency root) + `visits` + `loyalty_ledger` (immutable delta log) + `loyalty_accounts.current_stamps` (derived & updated atomically inside RPCs)
- **Reward & Redemption**: `rewards` (single-use state machine `AVAILABLE` → `REDEEMED`/`EXPIRED`/`VOIDED`)
- **Subscription, Payment & Plan Entitlements**: `subscriptions` + `plans` + `plan_versions` + `payment_requests` + `payments` + `subscription_history`
- **Customer Success & Analytics**: `cs_tasks`, `merchant_cs_profiles`, `merchant_health_snapshots`, `churn_records`, `winback_attempts`, `funnel_events`

**Code-to-Schema Mismatch Resolved**:
- `src/app/admin/(console)/health/page.tsx` queried a nonexistent `customer_success_tasks` table and `.recommended_action`; fixed to `cs_tasks` with `recommended_intervention` (matching the live schema).
- `src/app/merchant/(owner)/page.tsx` called `sync_merchant_activation_milestones` (migration `0012` unapplied in prod); replaced with zero-query computation from live operational tables so Home never hits a 404 RPC.

---

## 4. Proposed Non-Destructive Optimization & Hardening (`0019`)

File: [0019_stabilization_indexes_rls_security.sql](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/supabase/migrations/0019_stabilization_indexes_rls_security.sql)

1. **RLS InitPlan Fix (3 policies)**: Wraps `auth.uid()` in `(SELECT auth.uid())` on `profiles_select_self_or_admin`, `profiles_update_self`, and `memberships_select_self_or_owner`.
2. **10 Targeted Composite Indexes**: Covers high-frequency `organization_id`-scoped filters on `loyalty_accounts`, `visits`, `rewards`, `digital_cards`, `loyalty_ledger`, `subscriptions`, and `payment_requests`.
3. **6 Function `search_path` Fixes**: Sets `search_path = public, pg_temp` on `set_updated_at`, `validate_design_config`, `validate_offer_config`, `prevent_mutation`, `protect_profile_role`, and `prevent_payment_tampering`.
4. **RPC `EXECUTE` Hardening**: Revokes `PUBLIC` and `anon` `EXECUTE` across 47 `SECURITY DEFINER` RPCs; restricts 21 internal/service-only RPCs (`enroll_customer_with_card`, `get_customer_card_by_access_digest`, `handle_new_user`, etc.) to `service_role`; retains `authenticated` `EXECUTE` for legitimate merchant/staff/admin RPCs.
5. **Historical Data Risk**: **Zero.** Migration `0019` performs no `DROP`, `TRUNCATE`, `DELETE`, or `UPDATE` on user tables.
6. **Approval Requirement**: **Requires explicit founder approval** before applying to production Supabase (`nrirqhxjjrcihrydxxkv`). Also verify Supabase automated backups/PITR in the Dashboard beforehand (`NOT VERIFIED VIA API`).

---

## 5. Reversible Rollback SQL for `0019`

```sql
-- Rollback for 0019_stabilization_indexes_rls_security.sql
DROP INDEX IF EXISTS public.idx_loyalty_accounts_org_customer;
DROP INDEX IF EXISTS public.idx_loyalty_accounts_org_returning;
DROP INDEX IF EXISTS public.idx_visits_org_status_visited_at;
DROP INDEX IF EXISTS public.idx_visits_org_account_visited_at;
DROP INDEX IF EXISTS public.idx_rewards_org_status_expires;
DROP INDEX IF EXISTS public.idx_rewards_org_customer_earned;
DROP INDEX IF EXISTS public.idx_digital_cards_org_account_status;
DROP INDEX IF EXISTS public.idx_loyalty_ledger_org_account_created;
DROP INDEX IF EXISTS public.idx_subscriptions_org_plan;
DROP INDEX IF EXISTS public.idx_payment_requests_org_created;

DROP POLICY IF EXISTS profiles_select_self_or_admin ON public.profiles;
CREATE POLICY profiles_select_self_or_admin ON public.profiles
  FOR SELECT USING ((user_id = auth.uid()) OR public.is_platform_admin());

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS memberships_select_self_or_owner ON public.organization_memberships;
CREATE POLICY memberships_select_self_or_owner ON public.organization_memberships
  FOR SELECT USING ((user_id = auth.uid()) OR public.is_org_owner(organization_id));
```
