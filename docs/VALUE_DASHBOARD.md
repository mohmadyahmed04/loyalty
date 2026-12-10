# RECALL — Merchant Retention & Value Dashboard

## 1. Objective
Answer **"What value did my business receive from Recall this month?"** using authoritative loyalty transactions, business-specific revisit intervals, deterministic insights, and strict attribution honesty.

---

## 2. Dashboard States ([page.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/analytics/page.tsx), [retention-value-dashboard.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/merchant/retention-value-dashboard.tsx))

| State | Condition | Behavior |
| --- | --- | --- |
| **New Merchant** | `0` confirmed visits and `< 3` customers | Displays insufficient-data guidance and Staff Scanner CTA instead of misleading percentages. |
| **Active Merchant** | `entitlements.operational === true` | Full 13 retention KPIs, 5 Customer Segment Views, Action Center, Monthly Value Report, and ROI Simulator. |
| **Expired / Suspended** | `entitlements.operational === false` | Displays permitted historical aggregate counts + contextual renewal CTA; locks granular customer segments, Action Center, and ROI Simulator. |

---

## 3. Retention Action Center
Deterministic insights in [retention.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/analytics/retention.ts) surface:
- Customers 1 visit away from a reward (`one_visit_away`)
- Unredeemed available rewards (`reward_ready`)
- Low mature 1st-to-2nd visit conversion (`mature_one_timers`)
- Weekly visit drops (`>= 25%` WoW decrease)
- Low operational usage (`>= 7` days live with `< 5` visits)

Every insight states **What happened**, **Why it matters**, **Recommended action**, **Relevant customer segment**, and **Supporting data**. Recall never sends automated customer messages.

---

## 4. Monthly Value Report & Attribution Rules
- Includes reporting window, measured visit activity, returning customers, reward activity, WoW trends, recommended actions, subscription status, and explicit **Data Limitations**.
- Supports browser printing (`window.print()`) and Markdown report download (`recall-value-report-<range>.md`) with zero external dependencies.
- **Strict Attribution:**
  1. Recorded visits are **not** presented as confirmed monetary purchases unless `visits.purchase_amount` is present.
  2. Recall reports observed repeat behavior without claiming causation for all returning visits.
  3. Hypothetical ROI Simulator outputs are separated and labeled as simulations.
