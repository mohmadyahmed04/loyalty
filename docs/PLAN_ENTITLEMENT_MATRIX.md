# RECALL — Centralized Plan Entitlement Matrix

Authorization must be enforced in **Frontend Navigation**, **Next.js Server Actions / Route Handlers**, **PostgreSQL RPCs**, and **Supabase RLS**—never by hiding UI buttons alone.

---

## 1. Feature Entitlement Matrix

| Feature Key | Unpaid / Expired | Starter (300 EGP) | Growth (500 EGP) | Partner (900 EGP) | Enforcement Layer |
| --- | --- | --- | --- | --- | --- |
| `card_studio_draft` | **YES** | **YES** | **YES** | **YES** | `requireMerchantOwner()` |
| `program_publish_and_qr` | NO | **YES** (1 prog) | **YES** (1 prog) | **YES** (1 prog) | `publish_loyalty_program` RPC + `is_subscription_operational()` |
| `staff_scanner_visits_rewards` | NO | **YES** | **YES** | **YES** | `record_loyalty_visit`, `redeem_loyalty_reward` RPCs |
| `customer_database_and_csv` | Read-only (no CSV) | **YES** | **YES** | **YES** | RLS `is_org_owner()` + `/api/merchant/customers/export` |
| `basic_retention_summary` | Historical totals | **YES** | **YES** | **YES** | `/merchant` |
| `recall_advisor_strategy` | NO | NO (Upgrade CTA) | **YES** | **YES** | `getMerchantEntitlements().features.recall_advisor` |
| `recall_insights_cohorts` | NO | NO (Upgrade CTA) | **YES** | **YES** | `/merchant/analytics` server check |
| `partner_human_coaching` | NO | NO | NO (Upgrade CTA) | **YES** (1×30m/mo) | `service_limits` + CS Admin tracker |
| `cashier_staff_role` | Denied CRM/Billing | Scanner only | Scanner only | Scanner only | `requireStaffOrOwner()` + RLS |
