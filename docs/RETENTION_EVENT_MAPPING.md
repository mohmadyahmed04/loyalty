# RECALL — Retention Event & Signal Mapping

Every retention metric, milestone, health score component, and churn warning in Recall must trace back to an **authoritative server-side event or database record**. Client-side events are never trusted for billing, entitlements, or financial metrics.

---

## 1. Onboarding & First-Value Milestone Triggers

| Milestone Key | Authoritative Source / Trigger | Idempotency / Constraint | Time-to-Value KPI |
| --- | --- | --- | --- |
| `ACCOUNT_CREATED` | `INSERT` on `public.organizations` (via `/api/public/merchant-register` or `create_merchant_organization`) | `UNIQUE (organization_id, milestone_key)` | `T0` Baseline |
| `CARD_DESIGNED` | `INSERT` on `public.loyalty_programs` | `ON CONFLICT DO NOTHING` | `T_design - T0` |
| `SUBSCRIPTION_ACTIVATED` | `INSERT` on `public.payments` OR `admin_grant_complimentary_subscription` (`subscription_history.event_type IN ('ACTIVATED', 'COMPLIMENTARY_GRANTED')`) | `ON CONFLICT DO NOTHING` | `T_paid - T0` |
| `PROGRAM_PUBLISHED` | `publish_loyalty_program()` RPC (`loyalty_programs.status = 'PUBLISHED'`) | `ON CONFLICT DO NOTHING` | `T_publish - T_paid` |
| `FIRST_CUSTOMER_ENROLLED` | `enroll_customer_with_card()` RPC (`INSERT` on `public.loyalty_accounts`) | `ON CONFLICT DO NOTHING` | `T_first_cust - T_publish` |
| `FIRST_REPEAT_VISIT` | `record_loyalty_visit()` RPC when `loyalty_accounts.total_visits >= 2` | `ON CONFLICT DO NOTHING` | `T_repeat - T_first_cust` |
| `FIRST_REWARD_REDEEMED` | `redeem_loyalty_reward()` RPC (`rewards.status = 'REDEEMED'`) | `ON CONFLICT DO NOTHING` | `T_reward - T_first_cust` |

---

## 2. Merchant Engagement Events (`merchant_engagement_events`)

All engagement events are emitted server-side (Next.js Server Components / Server Actions / Route Handlers) and deduplicated per `(organization_id, actor_user_id, event_type, event_date)` so repeated page refreshes do not inflate scores.

| Event Type | Emitting Surface | Actor Role | Used In |
| --- | --- | --- | --- |
| `DASHBOARD_VIEWED` | `MerchantOverviewPage` (`/merchant`) | `OWNER` | Health Score (Engagement Pillar) |
| `QR_DOWNLOADED` | Program QR / Counter Display download handler | `OWNER` | Health Score (Activation Pillar) |
| `SCANNER_OPENED` | `ScannerPage` (`/merchant/scanner`) | `OWNER`, `STAFF` | Health Score (Engagement Pillar) |
| `ANALYTICS_VIEWED` | `/merchant/analytics` or ROI tab | `OWNER` | Engagement telemetry |
| `ROI_CALCULATED` | `merchant_economics_profiles` upsert | `OWNER` | Case study candidate signal |
| `STAFF_INVITED` | `inviteStaffAction()` | `OWNER` | Multi-staff adoption signal |
| `RENEWAL_PAGE_VIEWED` | `MerchantSubscriptionPage` (`/merchant/subscription`) | `OWNER` | Renewal intent signal |
| `EXPORT_CUSTOMERS` | `/api/merchant/customers/export` | `OWNER` | Data engagement signal |

---

## 3. Merchant Health Score Formula (0–100 Deterministic)

Computed daily (or on-demand via `compute_merchant_health_snapshot(p_org_id)`) strictly from authoritative tables:

| Pillar | Max Points | Authoritative Inputs | Scoring Rubric |
| --- | --- | --- | --- |
| **1. Activation & Setup** | **15** | `loyalty_programs`, `merchant_onboarding_milestones`, `organization_memberships` | Published program (+8), `QR_DOWNLOADED` achieved (+4), >= 1 active branch or staff (+3) |
| **2. Customer Acquisition** | **20** | `customers`, `loyalty_accounts` | Active customers: >=50 (+12), >=20 (+8), >=5 (+4); New enrollments in last 30d: >=10 (+8), >=3 (+4) |
| **3. Visit Velocity** | **25** | `visits` (`status = 'CONFIRMED'`) | Confirmed visits in last 14d: >=30 (+15), >=10 (+10), >=1 (+5); Visits in 30d >= visits in prior 30d (+10) |
| **4. Repeat & Reward Loop** | **25** | `loyalty_accounts`, `rewards` | Repeat Visit Rate (`total_visits >= 2 / active`): >=35% (+15), >=20% (+10), >=10% (+5); Redeemed rewards in 30d >=1 (+10) |
| **5. Owner Engagement & Billing** | **15** | `merchant_engagement_events`, `subscriptions`, `payment_requests` | Owner/Staff active in last 14d (+10); Subscription `ACTIVE` with no rejected/correction-pending renewal (+5) |

- **Health Tiers:** `75–100 = HEALTHY`, `50–74 = WATCH`, `25–49 = AT_RISK`, `0–24 = CRITICAL`.
- **Hard Invariant:** Health score **never** modifies `organizations.status` or `subscriptions.status`.

---

## 4. Early Churn Warning & CS Task Triggers

| Trigger Rule | Condition | Generated `cs_tasks.task_type` | Priority | Auto-Resolution Condition |
| --- | --- | --- | --- | --- |
| `RULE_STALLED_ONBOARDING` | `SUBSCRIPTION_ACTIVATED` >= 5 days ago AND `PROGRAM_PUBLISHED` IS NULL | `ONBOARDING_RESCUE` | `HIGH` | `PROGRAM_PUBLISHED` achieved |
| `RULE_ZERO_VISITS_14D` | `PROGRAM_PUBLISHED` >= 14 days ago AND 0 `visits` in last 14 days | `INACTIVITY_CHECKIN` | `HIGH` | New `CONFIRMED` visit recorded |
| `RULE_EXPIRING_5D_NO_RENEWAL` | `subscriptions.status = 'ACTIVE'` AND `current_period_ends_at <= now() + 5 days` AND no `SUBMITTED` renewal `payment_requests` | `RENEWAL_OUTREACH` | `URGENT` | Renewal `payment_requests` submitted or `payments` confirmed |
| `RULE_HEALTH_DROP_20` | Latest `health_score` dropped >= 20 pts vs. 7d ago OR entered `CRITICAL` | `HEALTH_DROP_INTERVENTION` | `HIGH` | Admin completes task |
| `RULE_EXPIRED_WINBACK` | `subscriptions.status = 'EXPIRED'` for >= 3 days | `WINBACK_OUTREACH` | `MEDIUM` | Subscription restored/renewed (`ACTIVE`) |
| `RULE_CASE_STUDY_READY` | `health_score >= 80` AND `repeat_visit_rate >= 30%` AND >= 2 confirmed `payments` | `CASE_STUDY_CANDIDATE` | `LOW` | Case study created or dismissed |
