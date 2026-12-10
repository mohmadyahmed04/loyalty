# RECALL — Early Churn Warning Rules & CS Task Generation

All 8 warning rules are evaluated deterministically in [health-score.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/retention/health-score.ts) and persisted to `public.cs_tasks` ([0013_merchant_health_and_warnings.sql](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/supabase/migrations/0013_merchant_health_and_warnings.sql)).

---

## 1. Warning Rules

| Rule Key | Trigger Condition | Priority | Due |
| --- | --- | --- | --- |
| `NO_PROGRAM_PUBLISHED` | `!hasPublishedProgram` AND `subscription_age >= 3 days` | `HIGH` | +1 day |
| `NO_FIRST_CUSTOMER` | `hasPublishedProgram` AND `totalCustomers = 0` AND `days_since_published >= 3` | `HIGH` | +1 day |
| `SCANNER_INTERRUPTION` | `!isSeasonallyClosed` AND `visitsPrior14d >= 3` AND `visitsLast14d = 0` | `HIGH` | +1 day |
| `NO_REPEAT_VISITS` | Past `max(14, expectedCycleDays)` window AND `totalCustomers >= 3` AND `returning = 0` | `MEDIUM` | +3 days |
| `CRITICAL_SUPPORT_ISSUE` | `hasOpenCriticalSupportIssue = true` (overrides score priority) | `URGENT` | Same day |
| `NEGATIVE_FEEDBACK` | `latestFeedbackScore <= 5` | `HIGH` | +1 day |
| `SUBSCRIPTION_EXPIRING` | `status = 'ACTIVE'` AND `daysUntilExpiry <= 5` AND no pending `RENEWAL` request | `URGENT` | +1 day |
| `SUBSCRIPTION_EXPIRED` | `status = 'EXPIRED'` | `URGENT` | +1 day |

---

## 2. Duplicate Prevention & Task Schema
- Each `cs_tasks` row stores `organization_id`, `trigger_rule`, `priority`, `supporting_evidence` (`jsonb`), `recommended_intervention`, `assigned_to`, `due_at`, and `status` (`OPEN | IN_PROGRESS | COMPLETED | DISMISSED`).
- Partial unique index `uq_cs_tasks_open_rule ON public.cs_tasks (organization_id, trigger_rule) WHERE status IN ('OPEN', 'IN_PROGRESS')` guarantees duplicate tasks are never created for the same unresolved issue.
