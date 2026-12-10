# RECALL — Retention Revenue & Cohort Metrics Specification

All revenue and cohort retention metrics are computed in [renewal-engine.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/retention/renewal-engine.ts) and displayed in [/admin/renewals](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/admin/(console)/renewals/page.tsx).

---

## 1. Separation of Subscription Types
- **Active Paid Subscriptions:** `status = 'ACTIVE'`, not expired, `is_complimentary = false`, and backed by at least 1 confirmed `payments` row.
- **Complimentary Subscriptions:** `is_complimentary = true` (excluded from Paid MRR and Paid Churn).
- **Pending Payments:** `payment_requests` with `status IN ('SUBMITTED', 'CORRECTION_REQUIRED')` (excluded from revenue until verified).

---

## 2. Revenue & Cohort Definitions

| Metric | Definition | Observation & Eligibility Rule |
| --- | --- | --- |
| **Active Paid MRR** | Sum of monthly `price_egp` across Active Paid subscriptions | Excludes complimentary and pending |
| **Actual Collected Revenue** | `SUM(payments.amount)` | Authoritative verified bank transfers only |
| **Eligible for Renewal** | Paid orgs whose period ended, or who have renewed | Excludes new merchants not yet at cycle end |
| **Verified Renewals** | `subscription_history` (`RENEWED`, `EARLY_RENEWAL_EXTENDED`) with `payment_id IS NOT NULL` | Must link to immutable `payments` row |
| **First Renewal Rate** | Paid orgs with `>= 2` payments / Paid orgs `>= 30d` since 1st payment | Excludes immature 1st-month merchants |
| **Monthly Paid Churn** | Paid orgs in `EXPIRED` or `CANCELLED` | Rate = `churned / (active_paid + churned)` |
| **Churned MRR** | Sum of monthly `price_egp` of `EXPIRED`/`CANCELLED` paid orgs | Paid orgs only |
| **Reactivated MRR (30d)** | Paid orgs with `RESTORED` or `RENEWED` + `payment_id` in last 30d | Verified payment required |
| **Month 2 & Month 3 Cohort Retention** | Grouped by first-payment `YYYY-MM` | Marks `Pending (Immature)` until cohort reaches 30d / 60d age |
