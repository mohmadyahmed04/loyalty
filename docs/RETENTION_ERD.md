# RECALL — Retention System Entity-Relationship Diagram (ERD)

> **Conventions:**
> - **Existing Entities** (verified in `supabase/migrations/0001..0011`) are preserved untouched.
> - **Proposed New Entities** are prefixed with `[NEW]` in descriptions and grouped clearly.
> - Tenant isolation is anchored on `organizations.id` (`organization_id`).

---

## 1. Full Retention & Core Entity-Relationship Diagram

```mermaid
erDiagram
    %% =========================================================
    %% EXISTING CORE ENTITIES
    %% =========================================================
    organizations {
        uuid id PK
        text name
        text slug UK
        text category
        text status "ACTIVE | SUSPENDED"
        timestamptz deleted_at
        timestamptz created_at
    }

    profiles {
        uuid user_id PK
        text email
        text full_name
        text platform_role "USER | PLATFORM_ADMIN"
    }

    subscriptions {
        uuid id PK
        uuid organization_id FK "UK"
        uuid plan_id FK
        text status "UNPAID | PENDING_PAYMENT | TRIAL | ACTIVE | EXPIRED | SUSPENDED | CANCELLED"
        timestamptz current_period_ends_at
        uuid last_confirmed_payment_id FK
    }

    loyalty_programs {
        uuid id PK
        uuid organization_id FK
        text status "DRAFT | PUBLISHED | PAUSED | ARCHIVED"
        timestamptz published_at
    }

    loyalty_accounts {
        uuid id PK
        uuid organization_id FK
        uuid customer_id FK
        uuid program_id FK
        int current_stamps
        int total_visits
        timestamptz last_visit_at
    }

    visits {
        uuid id PK
        uuid organization_id FK
        uuid loyalty_account_id FK
        uuid customer_id FK
        numeric purchase_amount
        text status "CONFIRMED | VOIDED"
        timestamptz visited_at
    }

    rewards {
        uuid id PK
        uuid organization_id FK
        uuid loyalty_account_id FK
        text status "AVAILABLE | REDEEMED | EXPIRED | VOIDED"
        timestamptz earned_at
        timestamptz redeemed_at
    }

    payments {
        uuid id PK
        uuid payment_request_id FK
        uuid organization_id FK
        uuid subscription_id FK
        numeric amount
        timestamptz paid_at
    }

    subscription_history {
        uuid id PK
        uuid subscription_id FK
        uuid organization_id FK
        text event_type
        uuid payment_id FK
        timestamptz created_at
    }

    %% =========================================================
    %% PROPOSED NEW RETENTION ENTITIES
    %% =========================================================
    merchant_onboarding_milestones {
        uuid id PK
        uuid organization_id FK
        text milestone_key "ACCOUNT_CREATED | CARD_DESIGNED | SUBSCRIPTION_ACTIVATED | PROGRAM_PUBLISHED | FIRST_CUSTOMER_ENROLLED | FIRST_REPEAT_VISIT | FIRST_REWARD_REDEEMED"
        timestamptz achieved_at
        jsonb metadata
    }

    merchant_engagement_events {
        uuid id PK
        uuid organization_id FK
        uuid actor_user_id FK
        text event_type
        date event_date "For daily dedup"
        jsonb metadata
        timestamptz created_at
    }

    merchant_economics_profiles {
        uuid id PK
        uuid organization_id FK "UK"
        numeric avg_basket_egp
        numeric gross_margin_pct
        numeric estimated_reward_cost_egp
        uuid updated_by FK
        timestamptz updated_at
    }

    retention_metrics_daily {
        uuid id PK
        uuid organization_id FK
        date metric_date
        int active_customers_count
        int new_customers_count
        int confirmed_visits_count
        int returning_customers_count
        int rewards_redeemed_count
        numeric repeat_visit_rate
    }

    merchant_health_snapshots {
        uuid id PK
        uuid organization_id FK
        date snapshot_date
        int health_score "0-100"
        text health_tier "HEALTHY | WATCH | AT_RISK | CRITICAL"
        int activation_score
        int acquisition_score
        int velocity_score
        int repeat_score
        int engagement_score
        jsonb risk_flags
        timestamptz computed_at
    }

    cs_tasks {
        uuid id PK
        uuid organization_id FK
        uuid assigned_to FK
        text task_type
        text priority "LOW | MEDIUM | HIGH | URGENT"
        text status "OPEN | IN_PROGRESS | COMPLETED | DISMISSED"
        text trigger_rule
        timestamptz due_at
        timestamptz completed_at
    }

    merchant_contact_history {
        uuid id PK
        uuid organization_id FK
        uuid cs_task_id FK
        uuid admin_user_id FK
        text channel "PHONE | WHATSAPP_MANUAL | EMAIL_MANUAL | IN_PERSON | IN_APP"
        text direction "OUTBOUND | INBOUND"
        text summary
        text outcome
        timestamptz contacted_at
    }

    merchant_feedback {
        uuid id PK
        uuid organization_id FK
        uuid submitted_by FK
        text feedback_type "NPS | CSAT | FEATURE_REQUEST | EXIT_SURVEY"
        int score
        text comment
        timestamptz created_at
    }

    churn_records {
        uuid id PK
        uuid organization_id FK
        uuid subscription_id FK
        text churn_type "EXPIRED | CANCELLED | SUSPENDED"
        text primary_reason_code
        text secondary_reason_code
        text notes
        uuid recorded_by FK
        timestamptz churned_at
    }

    winback_attempts {
        uuid id PK
        uuid churn_record_id FK
        uuid organization_id FK
        uuid admin_user_id FK
        text channel
        text offer_summary
        text outcome "PENDING | NO_RESPONSE | DECLINED | PROMISED_RENEWAL | REACTIVATED"
        uuid reactivation_payment_id FK
        timestamptz attempted_at
    }

    case_studies {
        uuid id PK
        uuid organization_id FK
        text title
        text quote
        jsonb verified_metrics_snapshot
        text status "DRAFT | CONSENT_PENDING | PUBLISHED | ARCHIVED"
        uuid created_by FK
        timestamptz published_at
    }

    merchant_consent_records {
        uuid id PK
        uuid organization_id FK
        uuid granted_by_user_id FK
        text consent_type "CASE_STUDY_PUBLICATION | LOGO_DISPLAY | METRIC_QUOTE"
        boolean granted
        text policy_version
        timestamptz created_at
    }

    %% =========================================================
    %% RELATIONSHIPS
    %% =========================================================
    organizations ||--|| subscriptions : "has"
    organizations ||--o{ loyalty_programs : "owns (max 1 active)"
    organizations ||--o{ loyalty_accounts : "holds"
    organizations ||--o{ visits : "records"
    organizations ||--o{ rewards : "grants"
    organizations ||--o{ payments : "pays"
    subscriptions ||--o{ subscription_history : "logs"

    organizations ||--o{ merchant_onboarding_milestones : "achieves"
    organizations ||--o{ merchant_engagement_events : "emits"
    organizations ||--o| merchant_economics_profiles : "configures"
    organizations ||--o{ retention_metrics_daily : "aggregates"
    organizations ||--o{ merchant_health_snapshots : "scores"
    organizations ||--o{ cs_tasks : "triggers"
    organizations ||--o{ merchant_contact_history : "logs outreach"
    organizations ||--o{ merchant_feedback : "submits"
    organizations ||--o{ churn_records : "records churn"
    organizations ||--o{ case_studies : "featured in"
    organizations ||--o{ merchant_consent_records : "grants consent"

    cs_tasks ||--o{ merchant_contact_history : "documented by"
    subscriptions ||--o{ churn_records : "triggers"
    churn_records ||--o{ winback_attempts : "targeted by"
    payments ||--o| winback_attempts : "proves reactivation"
    profiles ||--o{ cs_tasks : "assigned to"
    profiles ||--o{ merchant_contact_history : "logged by"
```

---

## 2. Evaluation of Logical Entities vs. Existing Tables

| Logical Entity Requested | Verdict | Justification |
| --- | --- | --- |
| **Merchant onboarding milestones** | **New Table (`merchant_onboarding_milestones`)** | `funnel_events` tracks anonymous web sessions; it does not enforce unique `(organization_id, milestone_key)` completion timestamps for authenticated tenants. |
| **Merchant engagement events** | **New Table (`merchant_engagement_events`)** | `audit_logs` is for security/admin compliance mutations. Product engagement (dashboard views, QR downloads, analytics views) needs a separate, deduplicated telemetry table. |
| **Merchant health snapshots** | **New Table (`merchant_health_snapshots`)** | Historical health trend (e.g., 75 -> 45 week-over-week drop) cannot be reconstructed accurately without persisted daily/weekly snapshots. |
| **Customer Success tasks** | **New Table (`cs_tasks`)** | No task/ticketing entity exists in `0001..0011`. |
| **Merchant contact history** | **New Table (`merchant_contact_history`)** | `notifications` stores system-emitted alerts; manual CS calls/WhatsApp/in-person notes require an admin-only CRM log. |
| **Merchant feedback** | **New Table (`merchant_feedback`)** | No NPS/CSAT/exit-survey storage exists. |
| **Retention metrics** | **New Table (`retention_metrics_daily`)** | Optional rollup for fast Admin CS matrix & cohort queries; all values remain 100% derivable from `visits`, `customers`, `loyalty_accounts`, and `rewards`. |
| **Subscription renewal history** | **Reuse Existing (`subscription_history` + `payments`)** | `subscription_history` (`0005`, `0010`) already records `ACTIVATED`, `RENEWED`, `EARLY_RENEWAL_EXTENDED`, `EXPIRED`, `SUSPENDED`, `CANCELLED`, `RESTORED` with `payment_id` FK. **No new table needed.** |
| **Churn reasons** | **New Table (`churn_records`)** | `organizations.suspension_reason` and `subscriptions.suspension_reason` are single overwritten text columns. A dedicated `churn_records` table preserves multi-cycle churn taxonomy without overwriting history. |
| **Win-back attempts** | **New Table (`winback_attempts`)** | Tracks outreach cadence and links directly to `churn_records.id` and reactivation `payments.id`. |
| **Case studies** | **New Table (`case_studies`)** | Stores curated, consent-verified merchant proof and frozen metric snapshots. |
| **Consent records** | **New Table (`merchant_consent_records`)** | Existing `consent_records` (`0001`) has `customer_id uuid NOT NULL` referencing `customers(id)` for end-customer privacy/marketing consent. Reusing it for merchant B2B case-study consent would break its foreign key and RLS semantics. |
| **Reward Economics** | **New Table (`merchant_economics_profiles`)** | Stores merchant-entered `avg_basket_egp`, `gross_margin_pct`, and `estimated_reward_cost_egp` (1:1 with `organizations`) so ROI persists across sessions. |
