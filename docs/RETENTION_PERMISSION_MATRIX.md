# RECALL — Retention System Security & Permission Matrix

All retention tables enforce `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Authorization is enforced both at the **PostgreSQL RLS / `SECURITY DEFINER` RPC layer** and in **Next.js Server Components / Server Actions** (`requirePlatformAdmin()`, `requireMerchantOwner()`, `requireStaffOrOwner()`).

---

## 1. Role Definitions

| Role | Identifier in DB / Session | Scope |
| --- | --- | --- |
| **Platform Admin (Super Admin / CS)** | `profiles.platform_role = 'PLATFORM_ADMIN'` (`is_platform_admin()`) | Cross-tenant platform & Customer Success operations |
| **Merchant Owner** | `organization_memberships.role = 'OWNER'` (`is_org_owner(organization_id)`) | Own `organization_id` business, analytics, economics, feedback, renewal |
| **Merchant Staff (Cashier)** | `organization_memberships.role = 'STAFF'` (`is_org_member(organization_id)`) | Restricted strictly to `/merchant/scanner*` (scan QR, record visit, redeem reward) |
| **End Customer** | `customer_sessions` + `digital_card_access_tokens` (unauthenticated Supabase role `anon`) | Own `/card/[token]` and `/join/[slug]` only |

---

## 2. Table & Capability Permission Matrix

| Entity / Capability | Platform Admin | Merchant `OWNER` | Merchant `STAFF` (Cashier) | End Customer / Public |
| --- | --- | --- | --- | --- |
| `merchant_onboarding_milestones` | `SELECT` all | `SELECT` own `organization_id` | **DENIED** | **DENIED** |
| `merchant_engagement_events` | `SELECT` all | `SELECT` own `organization_id` | **DENIED** (server logs `SCANNER_OPENED` via RPC) | **DENIED** |
| `merchant_economics_profiles` | `SELECT` all | `SELECT`, `INSERT`, `UPDATE` own `organization_id` | **DENIED** (no financial/margin access) | **DENIED** |
| `retention_metrics_daily` | `SELECT` all | `SELECT` own `organization_id` | **DENIED** | **DENIED** |
| `merchant_health_snapshots` | `SELECT`, `INSERT` (via RPC) all | **DENIED** (internal CS signal) | **DENIED** | **DENIED** |
| `cs_tasks` | `SELECT`, `INSERT`, `UPDATE` all | **DENIED** | **DENIED** | **DENIED** |
| `merchant_contact_history` | `SELECT`, `INSERT` all (append-only) | **DENIED** | **DENIED** | **DENIED** |
| `merchant_feedback` | `SELECT` all | `SELECT`, `INSERT` own `organization_id` | **DENIED** | **DENIED** |
| `churn_records` | `SELECT`, `INSERT`, `UPDATE` all | **DENIED** | **DENIED** | **DENIED** |
| `winback_attempts` | `SELECT`, `INSERT`, `UPDATE` all | **DENIED** | **DENIED** | **DENIED** |
| `merchant_consent_records` | `SELECT` all | `SELECT`, `INSERT` own `organization_id` | **DENIED** | **DENIED** |
| `case_studies` | `SELECT`, `INSERT`, `UPDATE` all | `SELECT` own `organization_id` | **DENIED** | `SELECT` **ONLY** `WHERE status = 'PUBLISHED'` |
| `subscription_history` & `payments` | `SELECT` all (immutable) | `SELECT` own `organization_id` | **DENIED** (no financial data) | **DENIED** |
| `customers` (full list / export) | `SELECT` all (audited) | `SELECT` own `organization_id` | **DENIED** (bounded top-10 search via RPC only) | **DENIED** |

---

## 3. Security Guardrails & Anti-Leakage Rules

1. **No Direct Client Mutations on Telemetry/Scoring/Billing:**
   `REVOKE INSERT, UPDATE, DELETE ON merchant_onboarding_milestones, merchant_engagement_events, retention_metrics_daily, merchant_health_snapshots FROM anon, authenticated;` — all writes go through `SECURITY DEFINER` RPCs or `service_role` server helpers that validate `auth.uid()` and `organization_id`.
2. **Cashier (STAFF) Isolation:**
   `STAFF` cannot access `/merchant/analytics`, `/merchant/subscription`, `/merchant/customers`, `/merchant/settings`, or any CS/economics tables. RLS policies on `merchant_economics_profiles`, `retention_metrics_daily`, `merchant_feedback`, `payments`, and `subscription_history` check `is_org_owner(organization_id)`, **not** `is_org_member(organization_id)`.
3. **CS Confidentiality:**
   Internal health scores, churn risk flags, CS task notes, and contact history are never serialized into Merchant Portal RSC props or API responses.
4. **Audit Logging:**
   All `PLATFORM_ADMIN` actions on `cs_tasks`, `churn_records`, `winback_attempts`, and `case_studies` emit PII-free entries into `public.audit_logs`.
