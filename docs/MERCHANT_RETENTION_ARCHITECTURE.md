# RECALL — Merchant Retention & Customer Retention System Architecture

> **Document Status:** Architecture Specification for Founder Approval (No Code/DB Changes Applied)
> **Scope:** Dual-Level Retention Management (Merchant SaaS Retention + End-Customer Visit Retention)
> **Brand Identity:** Preserves Recall Primary Blue (`#123E5C`), Reward Gold (`#E4AD45`), Dark Navy (`#142431`), and Cloud White (`#F8F9FB`)

---

## 1. Executive Summary & Dual-Retention Thesis

Recall's sustainable growth depends on two tightly coupled retention loops:

1. **Customer Retention (Merchant Value Loop):** Merchants retain end-customers and increase repeat visit frequency through their digital loyalty program (`loyalty_programs`, `visits`, `rewards`).
2. **Merchant Retention (SaaS Revenue Loop):** Merchants who experience measurable first-value milestones and positive **Loyalty Reward Economics** (incremental visit revenue > 300 EGP/month subscription) renew their Starter subscription via InstaPay.

Transforming Recall from a passive digital loyalty card platform into a **Customer Retention Management System** requires bridging raw transactional data (`visits`, `loyalty_accounts`, `rewards`, `payments`, `subscriptions`) into actionable health scoring, early churn warnings, structured Customer Success (CS) workflows, renewal management, churn/win-back tracking, and consent-backed social proof—without introducing external automation dependencies or altering existing financial/loyalty ledgers.

---

## 2. Step 1 — System Discovery & Capability Classification

Every capability below was verified directly against `supabase/migrations/0001..0011`, `src/app/`, `src/actions/`, `src/lib/`, and `docs/`.

| Capability | Classification | Verified Evidence in Repository | Gap / Notes |
| --- | --- | --- | --- |
| **Free Account Creation & Draft Card Preview** | **Existing and verified** | `/api/public/merchant-register` creates `auth.users`, `profiles`, `organizations`, `branches`, `organization_memberships`, and `UNPAID` subscription (`0010`); `/merchant/cards/new` & Card Studio allow draft design before payment. | None for core flow; onboarding milestone tracking is missing. |
| **One Loyalty Program Per Merchant** | **Existing and verified** | `plans.max_loyalty_programs = 1` (`starter`), enforced with `FOR UPDATE` lock in `enforce_loyalty_program_plan_limits()` (`0005`, `0010`). | None. |
| **Manual InstaPay Payment Verification** | **Existing and verified** | `payment_requests`, `payments` (immutable via `prevent_payment_tampering()`), `/api/public/payment-evidence`, `admin_approve_payment_request` / `admin_reject_payment_request` (`0005`, `0008`, `0010`). | Evidence upload is never treated as proof; Super Admin approval creates `payments` row. |
| **Super Admin Subscription Control** | **Existing and verified** | `admin_update_subscription`, `admin_grant_complimentary_subscription`, `admin_suspend_or_restore_subscription`, `admin_set_organization_status` (`0010`), `/admin/subscriptions`, `/admin/payments`. | Lacks structured churn reason & renewal outreach tracking. |
| **Renewal Reminders (In-App) & Lifecycle Sweep** | **Existing but incomplete** | `process_subscription_lifecycle()` (`0005`) emits `SUBSCRIPTION_EXPIRING_7D`, `SUBSCRIPTION_EXPIRING_3D`, `SUBSCRIPTION_EXPIRED` into `notifications` and marks overdue subs `EXPIRED`. | Triggered lazily on layout render (`runSubscriptionLifecycleSweepSafe`); no CS renewal task creation or structured renewal pipeline. |
| **Customer Repeat-Visit Analytics** | **Existing but incomplete** | `MerchantOverviewPage` (`src/app/merchant/(owner)/page.tsx`) computes 10 live metrics: Total Customers, Issued Cards, Confirmed Visits, Returning Customers (2+ visits), Repeat Visit Rate, Avg Visits/Customer, Available/Redeemed Rewards, Last Visit Date, 30d+ Inactive. | No cohort retention (D30/D60/D90), visit frequency distribution, or time-to-second-visit analytics. |
| **Loyalty Reward Economics & ROI** | **Existing but incomplete** | `calculateRetentionRoi()` in `src/lib/analytics/roi.ts`; `program_versions.minimum_purchase_amount`, `visits.purchase_amount`. | `roi.ts` is an isolated pure helper; no persisted merchant assumptions (avg ticket, margin, reward COGS), no outstanding reward liability calculation, no automated ROI card. |
| **Acquisition Conversion Funnel** | **Existing and verified** | `funnel_events` (`0009`) + `admin_get_conversion_funnel()` + `/admin/analytics`. | Covers pre-activation to `first_customer_registered` only; no post-activation retention telemetry. |
| **Merchant Onboarding Milestones** | **Missing (Requires DB changes)** | `organizations.created_at` and `funnel_events` exist, but no per-tenant milestone table. | Needs `merchant_onboarding_milestones` to track Time-to-First-Card, Time-to-Publish, Time-to-First-Customer, Time-to-First-Repeat-Visit, Time-to-First-Reward. |
| **Merchant Engagement Tracking** | **Missing (Requires DB changes)** | `audit_logs` records admin/staff mutations, not product engagement (dashboard views, QR downloads, CSV exports, scanner opens). | Needs `merchant_engagement_events` (lightweight, PII-free, tenant-scoped). |
| **Merchant Health Score & Snapshots** | **Missing (Requires DB changes)** | No health scoring exists (`/admin/system-health` is infrastructure health, not merchant health). | Needs deterministic scoring engine + `merchant_health_snapshots`. |
| **Early Churn Warning & CS Tasks** | **Missing (Requires DB changes)** | No CS task queue, alert rules, or outreach log exists. | Needs `cs_tasks` and `merchant_contact_history`. |
| **Churn Reason & Win-Back Management** | **Missing (Requires DB changes)** | Free-text `suspension_reason` on `organizations`/`subscriptions` (`0010`). | Needs structured `churn_records` (taxonomy) and `winback_attempts`. |
| **Merchant Feedback & Case Studies** | **Missing (Requires DB changes)** | `consent_records` (`0001`) is strictly for end-customers (`customer_id NOT NULL`). | Needs `merchant_feedback`, `case_studies`, and `merchant_consent_records` (or generalized consent model). |
| **External Automation (WhatsApp/Email/n8n)** | **Outside current MVP scope** | `automation-service/`, `src/lib/email/resend.ts`, `smtp.ts` exist in repo. | Per business rules: **zero mandatory external dependencies**. All retention workflows operate natively in PostgreSQL + Next.js Admin/Merchant Portals. |

---

## 3. Step 2 — Connected Retention Architecture

### 3.1 System Architecture Diagram

```mermaid
flowchart TB
    subgraph Authoritative["Authoritative Transactional Layer (Existing Immutable & Core Tables)"]
        ORG["organizations & subscriptions"]
        PROG["loyalty_programs & program_versions"]
        CUST["customers & loyalty_accounts"]
        LEDGER["visits, loyalty_events, loyalty_ledger, rewards"]
        PAY["payment_requests, payments, subscription_history"]
    end

    subgraph Telemetry["Telemetry & Milestones Layer"]
        ONB["merchant_onboarding_milestones"]
        ENG["merchant_engagement_events"]
        RET_M["retention_metrics (daily/monthly rollups)"]
    end

    subgraph Intelligence["Retention Intelligence & Economics Engine (Server-Side SQL / RPC)"]
        ECON["Loyalty Reward Economics<br/>(Break-even, Incremental Rev, Liability)"]
        HEALTH["Merchant Health Score Engine<br/>(0-100: Activation, Visits, Repeat, Engagement, Billing)"]
        WARN["Early Churn Warning Detector<br/>(Inactivity, Zero-Repeat, Expiry-Soon)"]
    end

    subgraph CS_Ops["Customer Success & Lifecycle Operations (Platform Admin Only)"]
        TASKS["cs_tasks (Prioritized Queue)"]
        CONTACT["merchant_contact_history"]
        FDBK["merchant_feedback (NPS / CSAT)"]
        CHURN["churn_records & winback_attempts"]
        PROOF["case_studies & merchant_consent_records"]
    end

    subgraph Portals["Isolated Application Portals"]
        MP["Merchant Portal (/merchant/*)<br/>Onboarding Checklist, ROI, Repeat Analytics, Renewal"]
        SA["Super Admin CS Console (/admin/retention/*)<br/>Health Matrix, Churn Radar, CS Tasks, Win-Back, Case Studies"]
    end

    ORG & PROG & CUST & LEDGER & PAY --> ONB & ENG
    CUST & LEDGER --> RET_M
    RET_M & PAY & PROG --> ECON
    ONB & ENG & RET_M & PAY & ORG --> HEALTH
    HEALTH & ORG & LEDGER --> WARN
    WARN --> TASKS
    TASKS <--> CONTACT
    ORG --> FDBK & CHURN
    CHURN --> WINBACK["winback_attempts"]
    ECON & FDBK --> PROOF
    MP -.->|"Reads own org metrics, milestones, ROI"| ECON & ONB & RET_M
    SA -.->|"Full CS Read/Write"| HEALTH & TASKS & CONTACT & CHURN & PROOF
```

### 3.2 Core Architectural Modules

1. **Merchant Onboarding & First-Value Milestones:**
   Tracks 6 deterministic milestones per `organization_id`:
   - `ACCOUNT_CREATED` (auto-recorded on `organizations` insert)
   - `CARD_DESIGNED` (first `loyalty_programs` created)
   - `SUBSCRIPTION_ACTIVATED` (first confirmed `payments` or `admin_grant_complimentary_subscription`)
   - `PROGRAM_PUBLISHED` (first `loyalty_programs.status = 'PUBLISHED'`)
   - `FIRST_CUSTOMER_ENROLLED` (first `loyalty_accounts` row)
   - `FIRST_REPEAT_VISIT` (first `loyalty_accounts.total_visits >= 2`)
   - `FIRST_REWARD_REDEEMED` (first `rewards.status = 'REDEEMED'`)
   Surfaces an interactive **First-Value Checklist** in `/merchant` until all milestones are achieved.

2. **Merchant Engagement Tracking:**
   Lightweight server-side event capture (`merchant_engagement_events`) recording `DASHBOARD_VIEWED`, `QR_DOWNLOADED`, `SCANNER_OPENED`, `VISIT_RECORDED`, `REWARD_REDEEMED`, `ANALYTICS_VIEWED`, `STAFF_INVITED`, `RENEWAL_PAGE_VIEWED`. Strictly deduplicated/throttled (e.g., max 1 `DASHBOARD_VIEWED` per org per day) to avoid table bloat.

3. **Customer Repeat-Visit Analytics:**
   Extends the 10 existing metrics on `/merchant` with:
   - **Visit Frequency Distribution:** 1-visit (one-timers), 2–3 visits (returning), 4+ visits (loyalists).
   - **Time-to-Second-Visit:** Median days between visit #1 and visit #2.
   - **At-Risk Customer Segments:** 14–29 days inactive vs. 30+ days inactive (already counted, now segmented).
   - **Cohort Repeat Rate:** % of customers enrolled in Month M who record >= 2 visits within 30 days.

4. **Loyalty Reward Economics:**
   Combines merchant-configured economics (`avg_basket_egp`, `gross_margin_pct`, `estimated_reward_cost_egp` stored on `loyalty_programs` or a lightweight economics profile) with authoritative `visits` and `rewards` counts:
   - **Incremental Repeat Revenue:** `(returning_visits_count) × avg_basket_egp` (or actual `SUM(visits.purchase_amount)` where recorded).
   - **Reward Cost (COGS):** `redeemed_rewards_count × estimated_reward_cost_egp`.
   - **Outstanding Reward Liability:** `available_rewards_count × estimated_reward_cost_egp`.
   - **Net Retention ROI vs. Recall Fee:** `Incremental Gross Margin - Reward Cost - 300 EGP`.

5. **Merchant Health Score (0–100):**
   Computed deterministically from 5 weighted pillars (never used to suspend an account):
   - **Activation & Setup (15 pts):** Published program + QR downloaded + >=1 branch/staff ready.
   - **Customer Acquisition (20 pts):** Total active customers & new enrollments in last 30d.
   - **Visit Velocity (25 pts):** Confirmed visits in last 14d & 30d.
   - **Repeat & Reward Loop (25 pts):** Repeat visit rate & reward redemptions.
   - **Owner Engagement & Billing Hygiene (15 pts):** Owner active in last 14d + no overdue/rejected payment friction.
   Classified into tiers: **Healthy (75–100)**, **Watch (50–74)**, **At-Risk (25–49)**, **Critical (0–24)**.

6. **Early Churn Warning & Customer Success Tasks:**
   Rule-based triggers generate `cs_tasks` (assigned to `PLATFORM_ADMIN` CS operators):
   - `STALLED_ONBOARDING`: Activated > 5 days ago, `PROGRAM_PUBLISHED` not reached.
   - `ZERO_VISITS_14D`: Published > 14 days, 0 confirmed visits in last 14 days.
   - `EXPIRING_SOON_NO_RENEWAL`: `current_period_ends_at` within 5 days and no `SUBMITTED` renewal `payment_requests`.
   - `HEALTH_DROP`: Health score dropped >= 20 points week-over-week or entered `At-Risk`/`Critical`.
   - `EXPIRED_WINBACK`: Subscription moved to `EXPIRED` -> triggers Day-3 and Day-14 win-back tasks.

7. **Renewal Management, Churn Reason Tracking & Win-Back:**
   - **Renewal Pipeline:** Unified admin view of subscriptions expiring in 7d/3d/0d, linked directly to `payment_requests` and `merchant_contact_history`.
   - **Churn Reason Taxonomy:** Structured codes (`PRICE_VALUE`, `LOW_CUSTOMER_ADOPTION`, `STAFF_FRICTION`, `BUSINESS_CLOSED`, `SEASONAL_PAUSE`, `COMPETITOR`, `PAYMENT_FRICTION`, `OTHER`) captured when a subscription expires/cancels/suspends.
   - **Win-Back Management:** Tracks manual outreach (`PHONE_CALL`, `WHATSAPP_MANUAL`, `IN_APP_OFFER`, `EMAIL_MANUAL`), outcome (`NO_RESPONSE`, `DECLINED`, `PROMISED_RENEWAL`, `REACTIVATED`), and links to reactivation `payments`.

8. **Social Proof & Case Study Management:**
   - Identifies high-health merchants (Health >= 80, Repeat Rate >= 30%, 2+ renewals) as case study candidates.
   - Enforces explicit, revocable `merchant_consent_records` (`CASE_STUDY_PUBLICATION`, `LOGO_DISPLAY`, `METRIC_QUOTE`) before any `case_studies` record can transition to `PUBLISHED`.

---

## 4. Step 4 — Business Logic & Invariants

1. **Strict Separation of Five Independent States:**
   - **Authentication State** (`auth.users` + `profiles`): Can the user sign in?
   - **Payment Status** (`payment_requests.status` + `payments`): Has an InstaPay transfer been verified by Super Admin?
   - **Subscription Status** (`subscriptions.status`: `UNPAID`, `PENDING_PAYMENT`, `ACTIVE`, `EXPIRED`, `SUSPENDED`, `CANCELLED`): Does the merchant have operational entitlements?
   - **Merchant Lifecycle Stage** (derived from milestones: `REGISTERED` -> `DESIGNING` -> `ACTIVATED` -> `LIVE` -> `GROWING` -> `AT_RISK` -> `CHURNED` -> `REACTIVATED`).
   - **Merchant Health Score** (`0–100` in `merchant_health_snapshots`): Predictive retention signal for CS.
2. **Non-Punitive Health Score:** A low `health_score` **MUST NEVER** suspend an organization, expire a subscription, or block scanner/customer access. It only drives CS visibility and `cs_tasks`.
3. **Receipt != Proof of Payment:** Uploading a receipt to `payment_requests` only sets `status = 'SUBMITTED'`. Only Super Admin verification creating an immutable `payments` row activates/renews `subscriptions`.
4. **Ledger Immutability:** Existing `visits`, `loyalty_events`, `loyalty_ledger`, `payments`, and `customer` balances are **never** mutated or back-edited by retention analytics.
5. **Traceability:** Every metric in `merchant_health_snapshots`, `retention_metrics`, and `case_studies` must be reproducible from authoritative rows (`visits`, `loyalty_accounts`, `rewards`, `payments`, `subscriptions`).
