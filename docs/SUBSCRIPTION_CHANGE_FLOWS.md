# RECALL — Subscription Change Flows (Upgrades, Downgrades & Expiration)

## 1. Default Policy: Next-Renewal Plan Changes
To avoid proration disputes and double-charging in a manual InstaPay workflow, plan changes default to **effective at next renewal** (`scheduled_next_plan_id`), while immediate upgrades require explicit Super Admin verification of the differential or full new-period transfer.

---

## 2. Upgrade Flow (Starter → Growth / Partner)
1. Merchant previews current plan, target plan, additional features, effective date, and new monthly price (500 or 900 EGP).
2. Merchant submits a `PLAN_CHANGE` `payment_requests` entry with InstaPay receipt (`01122380962`).
3. Super Admin verifies bank transfer -> activates target `plan_id` + `plan_version_id` and records `PLAN_CHANGED` in `subscription_history` and `audit_logs`.
4. Unpaid upgrade requests **never** unlock Growth/Partner entitlements.

---

## 3. Downgrade Flow (Growth/Partner → Starter)
1. Merchant requests downgrade for the **next billing period** (`scheduled_next_plan_id = starter`).
2. UI clearly discloses which advanced features (e.g., Recall Advisor, Cohort Insights, Coaching) will become unavailable at next renewal.
3. **Non-Destructive Guarantee:** All customer records, phone numbers, loyalty cards, visit history, reward balances, and program configurations are preserved. Active operations continue uninterrupted until the current paid period ends.

---

## 4. Expiration & Suspension Rules
- Expiration preserves all data and blocks new paid operations until renewed.
- Administrative suspension (`organizations.status = 'SUSPENDED'`) remains independent of billing and is never cleared automatically by payment.
