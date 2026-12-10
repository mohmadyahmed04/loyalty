# RECALL — Retention System Implementation Roadmap & Migration Plan

> **Phase Constraint:** No application code or database migrations have been modified in this architecture phase. Implementation proceeds only after founder approval.

---

## 1. Phased Implementation Roadmap

### Phase 1 — Onboarding Milestones, Engagement Telemetry & Merchant Economics (Week 1)
- **Database:** Apply **Migration 0012** (`merchant_onboarding_milestones`, `merchant_engagement_events`, `merchant_economics_profiles`, `merchant_feedback`).
- **Backend/UI:**
  - Wire milestone recording into `create_merchant_organization`, `publish_loyalty_program`, `enroll_customer_with_card`, `record_loyalty_visit`, `redeem_loyalty_reward`, and `payments` confirmation.
  - Add **First-Value Onboarding Checklist** widget to `/merchant` (`MerchantOverviewPage`).
  - Persist `calculateRetentionRoi()` inputs in `merchant_economics_profiles` and display **Loyalty Reward Economics** (Incremental Revenue, Reward Cost, Outstanding Liability, Net ROI vs. 300 EGP) on `/merchant/analytics`.
  - Add **Repeat-Visit Cohort & Frequency Breakdown** (1-visit vs. 2–3 vs. 4+ visits, median time-to-second-visit) to `/merchant/analytics`.

### Phase 2 — Health Score Engine, Daily Rollups & Early Churn Radar (Week 2)
- **Database:** Apply **Migration 0013** (`retention_metrics_daily`, `merchant_health_snapshots`, `compute_merchant_health_snapshot` RPC, `run_retention_daily_sweep` RPC).
- **Backend/UI:**
  - Build `/admin/retention` (Super Admin CS Console) showing Merchant Health Matrix (Healthy / Watch / At-Risk / Critical), 5-pillar score breakdown, and Early Churn Warnings.
  - Extend `runSubscriptionLifecycleSweepSafe()` (or admin-triggered sweep) to refresh daily health snapshots and open `cs_tasks`.

### Phase 3 — Customer Success Tasks, Contact History, Churn & Win-Back (Week 3)
- **Database:** Apply **Migration 0014** (`cs_tasks`, `merchant_contact_history`, `churn_records`, `winback_attempts`).
- **Backend/UI:**
  - Build `/admin/retention/tasks` (CS Task Queue with priority filters and one-click "Log Contact" drawer).
  - Add structured **Churn Reason Modal** when Super Admin suspends/cancels/marks expired a merchant, and **Win-Back Tracker** linking manual outreach to reactivation `payments`.
  - Add in-app **Merchant Feedback (NPS / CSAT)** prompt in `/merchant` after `FIRST_REPEAT_VISIT` or 30 days active.

### Phase 4 — Social Proof, Consent & Case Studies (Week 4)
- **Database:** Apply **Migration 0015** (`merchant_consent_records`, `case_studies`, consent-enforcement trigger).
- **Backend/UI:**
  - Add merchant-facing **Case Study Consent** toggle in `/merchant/settings`.
  - Build `/admin/retention/case-studies` to draft, freeze verified metrics (`verified_metrics_snapshot`), and publish approved case studies to the public landing page (`/`).

---

## 2. Proposed Migrations: Justification, Risks, Affected Entities & Rollback

### Migration `0012_retention_milestones_engagement_economics.sql`
- **Justification:** Captures merchant first-value milestones, deduplicated engagement telemetry, unit economics assumptions, and merchant feedback without altering existing loyalty or payment ledgers.
- **Affected Entities:**
  - *New:* `merchant_onboarding_milestones`, `merchant_engagement_events`, `merchant_economics_profiles`, `merchant_feedback`.
  - *Read-only reference:* `organizations`, `loyalty_programs`, `loyalty_accounts`, `visits`, `rewards`, `payments`.
  - *Optional backfill:* `INSERT INTO merchant_onboarding_milestones ... ON CONFLICT DO NOTHING` from existing `organizations`, `loyalty_programs`, `loyalty_accounts`, `visits`, `rewards`, and `payments`.
- **Risks & Mitigations:**
  - *Risk:* High-frequency `merchant_engagement_events` writes could slow dashboard loads.
  - *Mitigation:* `UNIQUE (organization_id, actor_user_id, event_type, event_date)` + `ON CONFLICT DO NOTHING` + fire-and-forget server helper (matching `trackFunnelEventServer`).
- **Rollback Procedure:**
  ```sql
  DROP TABLE IF EXISTS public.merchant_feedback CASCADE;
  DROP TABLE IF EXISTS public.merchant_economics_profiles CASCADE;
  DROP TABLE IF EXISTS public.merchant_engagement_events CASCADE;
  DROP TABLE IF EXISTS public.merchant_onboarding_milestones CASCADE;
  ```
  Zero impact on existing `0001..0011` tables.

### Migration `0013_retention_metrics_and_health_snapshots.sql`
- **Justification:** Enables historical Merchant Health Score tracking (0–100) and fast Super Admin CS filtering without expensive real-time full-table scans across all tenants.
- **Affected Entities:**
  - *New:* `retention_metrics_daily`, `merchant_health_snapshots`, RPCs `compute_merchant_health_snapshot(uuid)` and `run_retention_daily_sweep()`.
- **Risks & Mitigations:**
  - *Risk:* Health score misinterpreted as an entitlement gate.
  - *Mitigation:* RLS restricts `merchant_health_snapshots` strictly to `is_platform_admin()`; `is_subscription_operational()` is never modified.
- **Rollback Procedure:**
  ```sql
  DROP FUNCTION IF EXISTS public.run_retention_daily_sweep();
  DROP FUNCTION IF EXISTS public.compute_merchant_health_snapshot(uuid);
  DROP TABLE IF EXISTS public.merchant_health_snapshots CASCADE;
  DROP TABLE IF EXISTS public.retention_metrics_daily CASCADE;
  ```

### Migration `0014_cs_tasks_contact_churn_winback.sql`
- **Justification:** Provides structured Customer Success task management, manual outreach logging, churn reason taxonomy, and win-back tracking—replacing ad-hoc notes and single overwritten `suspension_reason` fields.
- **Affected Entities:**
  - *New:* `cs_tasks`, `merchant_contact_history`, `churn_records`, `winback_attempts`.
  - *Read-only reference:* `organizations`, `subscriptions`, `payments`.
- **Risks & Mitigations:**
  - *Risk:* Duplicate open CS tasks generated on repeated sweeps.
  - *Mitigation:* Partial unique index `uq_cs_tasks_open_rule ON public.cs_tasks (organization_id, task_type) WHERE status IN ('OPEN', 'IN_PROGRESS')`.
- **Rollback Procedure:**
  ```sql
  DROP TABLE IF EXISTS public.winback_attempts CASCADE;
  DROP TABLE IF EXISTS public.churn_records CASCADE;
  DROP TABLE IF EXISTS public.merchant_contact_history CASCADE;
  DROP TABLE IF EXISTS public.cs_tasks CASCADE;
  ```

### Migration `0015_merchant_consent_and_case_studies.sql`
- **Justification:** Separates B2B merchant publication consent from end-customer `consent_records` and enforces explicit, revocable consent before publishing social proof.
- **Affected Entities:**
  - *New:* `merchant_consent_records`, `case_studies`, trigger `enforce_case_study_consent()`.
- **Risks & Mitigations:**
  - *Risk:* Publishing a case study after a merchant revokes consent.
  - *Mitigation:* Trigger validates latest `merchant_consent_records.granted = true` on `PUBLISH`, and revoking consent automatically transitions linked `case_studies` back to `ARCHIVED`.
- **Rollback Procedure:**
  ```sql
  DROP TRIGGER IF EXISTS trg_enforce_case_study_consent ON public.case_studies;
  DROP FUNCTION IF EXISTS public.enforce_case_study_consent();
  DROP TABLE IF EXISTS public.case_studies CASCADE;
  DROP TABLE IF EXISTS public.merchant_consent_records CASCADE;
  ```
