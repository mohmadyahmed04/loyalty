# RECALL — Retention-First Monetization Strategy

## 1. Core Philosophy
Maximize multi-month **Net Revenue Retention (NRR)** rather than first-month signups. Starter delivers full loyalty operations and customer database ownership; Growth and Partner monetize deeper retention intelligence and human strategy.

---

## 2. Revenue Retention Metric Definitions (Mature Cohorts Only)

| Metric | Formula | Measurement Window | Policy |
| --- | --- | --- | --- |
| **First Renewal Rate** | Paid orgs with `>= 2` payments / Paid orgs `>= 30d` since 1st payment | Matured 1st-month cohorts | Excludes immature 1st-month accounts |
| **Month-2 / Month-3 Retention** | Cohort orgs paying in Month 2 (or 3) / Cohort size | Cohort age `>= 30d` / `>= 60d` | Excludes complimentary & pending |
| **Churn Rate by Plan** | Churned paid orgs on plan / (Active paid + Churned paid on plan) | Calendar month | Tracks `PRICE` vs `INSUFFICIENT_VALUE` |
| **Upgrade / Downgrade Rate** | Scheduled `PLAN_CHANGE` transitions completed / Active paid base | Monthly | Next-renewal default |
| **Expansion / Contraction MRR** | Net MRR gained from upgrades / lost from downgrades | Monthly | Verified payments only |
| **Churned / Reactivated MRR** | MRR lost to expiry/cancel vs restored via verified payment | Monthly | Separate from complimentary |
| **Gross Revenue Retention (GRR)** | `(Start MRR - Contraction - Churned MRR) / Start MRR` | Mature cohort month | Capped at 100% |
| **Net Revenue Retention (NRR)** | `(Start MRR + Expansion - Contraction - Churned MRR) / Start MRR` | Mature cohort month | Can exceed 100% via Growth/Partner upgrades |
| **CAC & Support Cost by Plan** | `0 EGP` paid marketing initially; CS minutes × hourly rate | Monthly | Tracked via `merchant_contact_history` |

> **LTV Policy:** Do not extrapolate reliable Lifetime Value (LTV) until at least 3 mature monthly cohorts (`>= 90 days` of real renewal data) are observed. Never delete data or block exports to force renewal.
