# RECALL — Retention System Data Dictionary

All proposed tables use `uuid` primary keys (`gen_random_uuid()`), `timestamptz` timestamps, `organizations(id)` as the tenant foreign key (`organization_id`), and `FORCE ROW LEVEL SECURITY`.

---

## 1. Reused Existing Entities (No Schema Duplication)

| Existing Table | Role in Retention System | Key Columns Used |
| --- | --- | --- |
| `public.organizations` | Tenant root | `id`, `name`, `slug`, `category`, `status`, `created_at`, `deleted_at` |
| `public.subscriptions` | Current entitlement & expiry window | `id`, `organization_id`, `status`, `current_period_ends_at`, `trial_ends_at`, `renewal_reminder_7d_sent_at`, `renewal_reminder_3d_sent_at` |
| `public.subscription_history` | **Authoritative Subscription Renewal History** | `id`, `subscription_id`, `organization_id`, `event_type`, `payment_id`, `previous_status`, `new_status`, `period_starts_at`, `period_ends_at`, `created_at` |
| `public.payments` | Authoritative confirmed revenue | `id`, `organization_id`, `subscription_id`, `amount`, `paid_at` |
| `public.payment_requests` | Pending renewal detection | `id`, `organization_id`, `purpose`, `status`, `created_at` |
| `public.loyalty_programs` | Program publication state | `id`, `organization_id`, `status`, `published_at` |
| `public.loyalty_accounts` | Customer visit frequency & recency | `id`, `organization_id`, `customer_id`, `total_visits`, `last_visit_at`, `created_at` |
| `public.visits` | Authoritative visit timestamps & basket | `id`, `organization_id`, `loyalty_account_id`, `purchase_amount`, `status`, `visited_at` |
| `public.rewards` | Earned & redeemed reward counts | `id`, `organization_id`, `status`, `earned_at`, `redeemed_at`, `expires_at` |

---

## 2. Proposed New Tables

### 2.1 `public.merchant_onboarding_milestones`
Tracks first-value achievement per organization.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
- **Columns:**
  - `milestone_key text NOT NULL CHECK (milestone_key IN ('ACCOUNT_CREATED', 'CARD_DESIGNED', 'SUBSCRIPTION_ACTIVATED', 'PROGRAM_PUBLISHED', 'FIRST_CUSTOMER_ENROLLED', 'FIRST_REPEAT_VISIT', 'FIRST_REWARD_REDEEMED'))`
  - `achieved_at timestamptz NOT NULL DEFAULT now()`
  - `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`
- **Constraints:** `UNIQUE (organization_id, milestone_key)`
- **Indexes:** `idx_milestones_org (organization_id, achieved_at)`
- **Ownership & Access:** Platform Admin full read; Merchant `OWNER` read-only on own `organization_id`; `STAFF` denied. Written only via `SECURITY DEFINER` RPCs/triggers.

### 2.2 `public.merchant_engagement_events`
Lightweight, daily-deduplicated product usage telemetry.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`, `actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL`
- **Columns:**
  - `event_type text NOT NULL CHECK (event_type IN ('DASHBOARD_VIEWED', 'QR_DOWNLOADED', 'SCANNER_OPENED', 'ANALYTICS_VIEWED', 'ROI_CALCULATED', 'STAFF_INVITED', 'RENEWAL_PAGE_VIEWED', 'EXPORT_CUSTOMERS'))`
  - `event_date date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date`
  - `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints:** `UNIQUE (organization_id, actor_user_id, event_type, event_date)` (prevents high-frequency spam/bloat)
- **Indexes:** `idx_engagement_org_date (organization_id, event_date DESC)`
- **Ownership & Access:** Platform Admin read; Merchant `OWNER` no direct raw table need (or read own); `STAFF` denied. Written via server-side helper/RPC.

### 2.3 `public.merchant_economics_profiles`
Persists merchant unit economics assumptions for Loyalty Reward Economics.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE`, `updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
- **Columns:**
  - `avg_basket_egp numeric(10, 2) NOT NULL DEFAULT 0 CHECK (avg_basket_egp >= 0)`
  - `gross_margin_pct numeric(5, 2) NOT NULL DEFAULT 50 CHECK (gross_margin_pct BETWEEN 0 AND 100)`
  - `estimated_reward_cost_egp numeric(10, 2) NOT NULL DEFAULT 0 CHECK (estimated_reward_cost_egp >= 0)`
  - `created_at timestamptz NOT NULL DEFAULT now()`
  - `updated_at timestamptz NOT NULL DEFAULT now()`
- **Ownership & Access:** Merchant `OWNER` select/upsert own `organization_id`; Platform Admin select; `STAFF` denied.

### 2.4 `public.retention_metrics_daily`
Pre-aggregated daily snapshot per merchant for fast Admin CS queries & cohort trends.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
- **Columns:**
  - `metric_date date NOT NULL`
  - `active_customers_count integer NOT NULL DEFAULT 0`
  - `new_customers_count integer NOT NULL DEFAULT 0`
  - `confirmed_visits_count integer NOT NULL DEFAULT 0`
  - `returning_customers_count integer NOT NULL DEFAULT 0`
  - `rewards_redeemed_count integer NOT NULL DEFAULT 0`
  - `repeat_visit_rate numeric(5, 2) NOT NULL DEFAULT 0`
  - `computed_at timestamptz NOT NULL DEFAULT now()`
- **Constraints:** `UNIQUE (organization_id, metric_date)`
- **Indexes:** `idx_retention_daily_org_date (organization_id, metric_date DESC)`
- **Ownership & Access:** Platform Admin read; Merchant `OWNER` read own; `STAFF` denied.

### 2.5 `public.merchant_health_snapshots`
Point-in-time Merchant Health Score (0–100) and component breakdown.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
- **Columns:**
  - `snapshot_date date NOT NULL`
  - `health_score integer NOT NULL CHECK (health_score BETWEEN 0 AND 100)`
  - `health_tier text NOT NULL CHECK (health_tier IN ('HEALTHY', 'WATCH', 'AT_RISK', 'CRITICAL'))`
  - `activation_score integer NOT NULL CHECK (activation_score BETWEEN 0 AND 15)`
  - `acquisition_score integer NOT NULL CHECK (acquisition_score BETWEEN 0 AND 20)`
  - `velocity_score integer NOT NULL CHECK (velocity_score BETWEEN 0 AND 25)`
  - `repeat_score integer NOT NULL CHECK (repeat_score BETWEEN 0 AND 25)`
  - `engagement_score integer NOT NULL CHECK (engagement_score BETWEEN 0 AND 15)`
  - `risk_flags jsonb NOT NULL DEFAULT '[]'::jsonb`
  - `computed_at timestamptz NOT NULL DEFAULT now()`
- **Constraints:** `UNIQUE (organization_id, snapshot_date)`
- **Indexes:** `idx_health_tier_date (health_tier, snapshot_date DESC)`, `idx_health_org_date (organization_id, snapshot_date DESC)`
- **Ownership & Access:** **Platform Admin ONLY.** Never exposed to Merchant `OWNER` or `STAFF`.

### 2.6 `public.cs_tasks`
Customer Success action queue triggered by early churn rules or created manually by Platform Admins.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`, `assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL`, `created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
- **Columns:**
  - `task_type text NOT NULL CHECK (task_type IN ('ONBOARDING_RESCUE', 'INACTIVITY_CHECKIN', 'RENEWAL_OUTREACH', 'HEALTH_DROP_INTERVENTION', 'WINBACK_OUTREACH', 'CASE_STUDY_CANDIDATE', 'MANUAL'))`
  - `priority text NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT'))`
  - `status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'DISMISSED'))`
  - `trigger_rule text`
  - `title text NOT NULL`
  - `notes text`
  - `due_at timestamptz`
  - `completed_at timestamptz`
  - `created_at timestamptz NOT NULL DEFAULT now()`
  - `updated_at timestamptz NOT NULL DEFAULT now()`
- **Indexes:** `idx_cs_tasks_status_priority (status, priority, due_at)`, `idx_cs_tasks_org (organization_id, created_at DESC)`
- **Partial Unique Index (anti-spam):** `uq_cs_tasks_open_rule ON public.cs_tasks (organization_id, task_type) WHERE status IN ('OPEN', 'IN_PROGRESS')`
- **Ownership & Access:** **Platform Admin ONLY.**

### 2.7 `public.merchant_contact_history`
Log of all manual Customer Success touchpoints with a merchant.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`, `cs_task_id uuid REFERENCES public.cs_tasks(id) ON DELETE SET NULL`, `admin_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT`
- **Columns:**
  - `channel text NOT NULL CHECK (channel IN ('PHONE', 'WHATSAPP_MANUAL', 'EMAIL_MANUAL', 'IN_PERSON', 'IN_APP'))`
  - `direction text NOT NULL DEFAULT 'OUTBOUND' CHECK (direction IN ('OUTBOUND', 'INBOUND'))`
  - `summary text NOT NULL CHECK (length(trim(summary)) BETWEEN 3 AND 2000)`
  - `outcome text NOT NULL CHECK (outcome IN ('REACHED', 'NO_ANSWER', 'CALLBACK_REQUESTED', 'ISSUE_RESOLVED', 'RENEWAL_CONFIRMED', 'CHURN_CONFIRMED'))`
  - `contacted_at timestamptz NOT NULL DEFAULT now()`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Indexes:** `idx_contact_history_org (organization_id, contacted_at DESC)`
- **Ownership & Access:** **Platform Admin ONLY.**

### 2.8 `public.merchant_feedback`
Structured NPS, CSAT, feature requests, and exit surveys from merchant owners.
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`, `submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
- **Columns:**
  - `feedback_type text NOT NULL CHECK (feedback_type IN ('NPS', 'CSAT', 'FEATURE_REQUEST', 'EXIT_SURVEY'))`
  - `score integer CHECK (score IS NULL OR score BETWEEN 0 AND 10)`
  - `comment text`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Indexes:** `idx_merchant_feedback_org (organization_id, created_at DESC)`
- **Ownership & Access:** Merchant `OWNER` can insert & read own; Platform Admin can read all; `STAFF` denied.

### 2.9 `public.churn_records`
Structured churn reason log per churn event (supports multi-cycle churn & reactivation).
- **PK:** `id uuid`
- **FK:** `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`, `subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE`, `recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
- **Columns:**
  - `churn_type text NOT NULL CHECK (churn_type IN ('EXPIRED', 'CANCELLED', 'SUSPENDED'))`
  - `primary_reason_code text NOT NULL CHECK (primary_reason_code IN ('PRICE_VALUE', 'LOW_CUSTOMER_ADOPTION', 'STAFF_FRICTION', 'BUSINESS_CLOSED', 'SEASONAL_PAUSE', 'COMPETITOR', 'PAYMENT_FRICTION', 'POLICY_SUSPENSION', 'UNRESPONSIVE', 'OTHER'))`
  - `secondary_reason_code text`
  - `notes text`
  - `churned_at timestamptz NOT NULL DEFAULT now()`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Indexes:** `idx_churn_records_org (organization_id, churned_at DESC)`, `idx_churn_records_reason (primary_reason_code, churned_at DESC)`
- **Ownership & Access:** **Platform Admin ONLY.**

### 2.10 `public.winback_attempts`
Tracks structured win-back outreach for churned merchants.
- **PK:** `id uuid`
- **FK:** `churn_record_id uuid NOT NULL REFERENCES public.churn_records(id) ON DELETE CASCADE`, `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`, `admin_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT`, `reactivation_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL`
- **Columns:**
  - `channel text NOT NULL CHECK (channel IN ('PHONE', 'WHATSAPP_MANUAL', 'EMAIL_MANUAL', 'IN_APP'))`
  - `offer_summary text`
  - `outcome text NOT NULL DEFAULT 'PENDING' CHECK (outcome IN ('PENDING', 'NO_RESPONSE', 'DECLINED', 'PROMISED_RENEWAL', 'REACTIVATED'))`
  - `attempted_at timestamptz NOT NULL DEFAULT now()`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Indexes:** `idx_winback_churn (churn_record_id, attempted_at DESC)`
- **Ownership & Access:** **Platform Admin ONLY.**

### 2.11 `public.case_studies` & `public.merchant_consent_records`
- **`case_studies`**: `id`, `organization_id` (FK), `title`, `quote`, `verified_metrics_snapshot` (`jsonb`), `status` (`DRAFT | CONSENT_PENDING | PUBLISHED | ARCHIVED`), `consent_record_id` (FK to `merchant_consent_records`), `created_by`, `published_at`, `created_at`, `updated_at`.
- **`merchant_consent_records`**: `id`, `organization_id` (FK), `granted_by_user_id` (FK `auth.users`), `consent_type` (`CASE_STUDY_PUBLICATION | LOGO_DISPLAY | METRIC_QUOTE`), `granted` (`boolean`), `policy_version`, `created_at`.
- **Invariant:** A `case_studies` row cannot be set to `PUBLISHED` unless the latest `merchant_consent_records` for `(organization_id, 'CASE_STUDY_PUBLICATION')` has `granted = true`.
- **Ownership & Access:** `merchant_consent_records` readable/insertable by Merchant `OWNER` (own org) and Platform Admin; `case_studies` managed by Platform Admin (publicly readable only when `status = 'PUBLISHED'`).
