# RECALL — Merchant Health Score Specification

> **Model Version:** `v1.0.0` (Experimental Hypothesis)
> **Purpose:** Internal Super Admin Customer Success prioritization tool. **Never** used to alter subscription entitlements, restrict features, or auto-suspend accounts.

---

## 1. Scoring Model (`v1.0.0`, 0–100 Points)

Implemented in [health-score.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/retention/health-score.ts) with configurable weights in `HEALTH_SCORE_MODEL_V1`:

| Component | Max Points | Authoritative Signal |
| --- | --- | --- |
| **Published Loyalty Program** | 15 | `loyalty_programs.status = 'PUBLISHED'` |
| **First Real Customer Registered** | 15 | `customers` count `>= 1` |
| **Consistent Operational Usage** | 20 | Confirmed `visits` in last 14d (grace during `<7d` sub age or `is_seasonally_closed`) |
| **Observed Returning Activity** | 25 | Returning customers (`total_visits >= 2`), withheld until `max(14, expected_cycle_days)` passes |
| **Dashboard / Report Engagement** | 10 | `merchant_engagement_events` in last 14d |
| **Feedback & Support Issues** | 15 | Neutral `8/15` when no feedback recorded (never treated as satisfied); `0/15` on open critical issue |

---

## 2. Lifecycle-Aware Rules & Confidence
- **Insufficient Data (`INSUFFICIENT_DATA`):** Accounts `< 7` days old with `0` visits, no critical issues, and non-expired subscription are classified `INSUFFICIENT_DATA` (`confidenceLevel = 'LOW'`).
- **Seasonal Closures:** `organizations.is_seasonally_closed = true` preserves operational usage grace and suppresses `SCANNER_INTERRUPTION`.
- **Risk Classification:**
  - `HEALTHY`: `80–100`
  - `NEEDS_ATTENTION`: `50–79`
  - `AT_RISK`: `< 50` OR critical override (`hasOpenCriticalSupportIssue` or `SUBSCRIPTION_EXPIRED`)
  - `INSUFFICIENT_DATA`: New accounts lacking observation window

---

## 3. Evaluation Cadence & Security
- **On-Demand Server Evaluation:** Runs when Platform Admin opens [/admin/health](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/admin/(console)/health/page.tsx) or clicks **Recalculate Now**, displaying the last evaluation timestamp. Evaluations are **not continuous** because no external background worker or paid scheduler is used.
- **Access Control:** `merchant_health_snapshots` and `cs_tasks` enforce `FORCE ROW LEVEL SECURITY` restricted strictly to `is_platform_admin()`.
