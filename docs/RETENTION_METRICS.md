# RECALL — Retention Metrics Specification

All retention metrics are computed in [retention.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/analytics/retention.ts) from authoritative committed PostgreSQL records scoped to `organization_id`. Voided visits (`visits.status = 'VOIDED'`) and anonymized customers (`customers.status = 'ANONYMIZED'`) are excluded.

---

## 1. Metric Definitions

| # | Metric | Numerator | Denominator | Window | Event Source | Eligibility Criteria |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Total Registered Customers** | Count of `customers.id` | N/A (absolute count) | All time | `public.customers` | `status <> 'ANONYMIZED'` AND `deleted_at IS NULL` |
| 2 | **New Customers in Period** | Count of `customers.id` with `created_at >= cutoff` | N/A | `7d` / `30d` / `90d` / `all` | `public.customers` | `status <> 'ANONYMIZED'` AND `deleted_at IS NULL` |
| 3 | **Customers with Qualifying Visits** | `COUNT(DISTINCT customer_id)` | N/A | `7d` / `30d` / `90d` / `all` | `public.visits` | `visits.status = 'CONFIRMED'` (distinguished from enrollment) |
| 4 | **Returning Customers** | Count of `customer_id` with `>= 2` confirmed visits | N/A | All time | `public.visits` | `status = 'CONFIRMED'` |
| 5 | **First-to-Second Visit Conversion** | Mature customers with `>= 2` confirmed visits | Mature customers (`first_visit_at <= now - max(14, expected_cycle_days)`) | Mature cohorts only | `public.visits` | Excludes recent signups without sufficient observation time |
| 6 | **Repeat Visit Rate** | Returning customers (`>= 2` visits) | Customers with `>= 1` qualifying visit | All time | `public.visits` | Distinguishes enrolled-only accounts from visited accounts |
| 7 | **Average Visit Frequency** | Total `CONFIRMED` visits | Customers with `>= 1` qualifying visit | All time | `public.visits` | `status = 'CONFIRMED'` |
| 8 | **Average Days Between Visits** | Sum of `(visit[i] - visit[i-1])` in days | Total inter-visit gaps across returning customers | All time | `public.visits` | Customers with `>= 2` `CONFIRMED` visits |
| 9 | **Customers Eligible for Rewards** | `COUNT(DISTINCT customer_id)` with active `AVAILABLE` reward | N/A | Point-in-time (`now()`) | `public.rewards` | `status = 'AVAILABLE'` AND (`expires_at IS NULL` OR `expires_at > now()`) |
| 10 | **Customers 1 Visit Away from Reward** | Accounts where `current_stamps < required` AND `current_stamps + stamps_per_visit >= required` | N/A | Point-in-time (`now()`) | `public.loyalty_accounts` + `loyalty_programs` | Non-anonymized active customers |
| 11 | **Rewards Earned** | Count of `rewards.id` with `earned_at >= cutoff` | N/A | `7d` / `30d` / `90d` / `all` | `public.rewards` | Non-anonymized customers |
| 12 | **Rewards Redeemed** | Count of `rewards.id` with `status = 'REDEEMED'` AND `redeemed_at >= cutoff` | N/A | `7d` / `30d` / `90d` / `all` | `public.rewards` | `status = 'REDEEMED'` |
| 13 | **Potentially Inactive Customers** | Visited customers whose `last_visit_at < now - max(21, expected_cycle_days * 2)` | N/A | Point-in-time (`now()`) | `public.visits` | Never labels a customer inactive merely for a 7-day gap |
