# RECALL — Customer Success Playbook (First 30 Days & Manual Outreach)

## 1. First 30-Day Playbook
Implemented dynamically in [cs-playbook.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/retention/cs-playbook.ts), adjusting Day 14/21 checkpoints by business category revisit cycle and anchoring expiration checkpoints to `subscriptions.current_period_ends_at`:

| Checkpoint | Goal | Recommended Founder Action |
| --- | --- | --- |
| **Day 0** | Setup & Program Configuration | Confirm category template, visit threshold, and Program QR publication. |
| **Day 1** | First Customer & Scanner Verification | Verify counter QR placement and test 1 customer scan with cashier. |
| **Day 3** | Operational Adoption | Check daily scanning consistency without counter friction. |
| **Day 7** | First Performance Review | Review week-1 enrollments & confirmed visits. |
| **Day 14 / 18** | Loyalty Strategy Optimization | Evaluate early repeat trend against category revisit cycle. |
| **Day 21 / 24** | Satisfaction & Renewal Risk Review | Collect owner feedback (NPS) and resolve open concerns. |
| **3 Days Before Expiry** | Value Report & Renewal Discussion | Walk owner through Monthly Value Report & InstaPay 300 EGP renewal steps. |
| **After Expiry (+2d)** | Reason Collection & Win-Back Assessment | Record churn reason respectfully and assess win-back fit. |

---

## 2. Manual Egyptian Arabic Communication Toolkit
All 6 templates (`onboarding_assist`, `first_customer_followup`, `scanner_training`, `reward_review`, `renewal_reminder`, `churn_feedback`) are editable in [/admin/customer-success](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/admin/(console)/customer-success/page.tsx). Messages are copied and sent manually by the founder; communications are logged as sent **only** when the administrator explicitly confirms delivery.

---

## 3. Capacity Management Hypothesis
Calibrated for **10 pilot merchants** at **~3 support hours (180 minutes) per week** (`CS_CAPACITY_HYPOTHESIS`), tracking logged support minutes and estimated open task workload (`15 min/task`).
