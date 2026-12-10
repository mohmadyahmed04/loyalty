# RECALL — Subscription Renewal, Churn & Win-Back Engine

## 1. Preserved Subscription Rules
- **Price:** 300 EGP / calendar month (`plans.code = 'starter'`).
- **Payment Method:** Manual InstaPay transfer to `01122380962`.
- **Verification:** Super Admin independently verifies actual bank transfers before creating an immutable `payments` row.
- **No Auto-Charges / No Auto-Discounts:** No automatic billing, discounts, or complimentary extensions are granted without founder action.

---

## 2. Renewal Timeline ([renewal-engine.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/retention/renewal-engine.ts))
Calculated deterministically from `subscriptions.current_period_ends_at`:
- `7D_BEFORE` (4–7 days before expiration)
- `3D_BEFORE` (2–3 days before expiration)
- `1D_BEFORE` (1 day before expiration)
- `EXPIRATION_DAY` (due today)
- `3D_AFTER` (1–3 days past expiration)
- `7D_AFTER` (4+ days past expiration)

---

## 3. Merchant Renewal & Expiration Behavior
- **Merchant Portal ([/merchant/subscription](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/subscription/page.tsx)):** Shows compact subscription status, exact expiration date, **Measured Value Summary (30d)**, InstaPay instructions, receipt upload, payment history, and **optional** exit feedback when expired/cancelled (never required to renew).
- **Pre-Expiry Approval:** Extends `GREATEST(current_period_ends_at, now()) + 1 month`.
- **Post-Expiry Approval:** Starts a new 1-month period from approval timestamp.
- **Expiration Guarantees:** Preserves merchant login, historical records, customer cards, reward balances, and QR identifiers while blocking new paid operations until renewed.
- **Suspension Independence:** `organizations.status = 'SUSPENDED'` is never automatically cleared by payment approval.

---

## 4. Churn Reasons & Win-Back Playbooks ([0015_renewal_churn_winback_engine.sql](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/supabase/migrations/0015_renewal_churn_winback_engine.sql))
Tracks 12 structured churn reasons (`churn_records`) and matches each to an Admin Win-Back Playbook (`winback_attempts` — restricted to `PLATFORM_ADMIN` only).
