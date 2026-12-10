# RECALL — Proposed Dynamic Pricing & Plan Versioning Architecture

> **Status:** Phase 3 Architecture Proposal (No Schema Changes Applied Yet)
> **Principle:** Reuse existing `public.plans`, `public.subscriptions`, `public.payment_requests`, `public.payments`, `public.subscription_history`, and `public.audit_logs`.

---

## 1. Proposed Non-Destructive Schema Additions

### 1.1 Extend `public.plans`
- Add `status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED'))` (backfill existing `starter` to `'PUBLISHED'`, `starter_trial` to `'ARCHIVED'`).
- Add `version_number integer NOT NULL DEFAULT 1`.
- Add `feature_flags jsonb NOT NULL DEFAULT '{}'::jsonb` (authoritative entitlement map, e.g. `{"recall_advisor": true, "recall_insights": true, "partner_coaching": false}`).
- Add `service_limits jsonb NOT NULL DEFAULT '{}'::jsonb` (e.g. `{"monthly_strategy_sessions": 1, "staff_training_sessions": 1}`).

### 1.2 `public.plan_versions` (Immutable Price & Entitlement Snapshot)
- `id uuid PRIMARY KEY`, `plan_id uuid REFERENCES plans(id)`, `version_number integer`, `price_egp numeric(10,2)`, `feature_flags jsonb`, `max_loyalty_programs integer`, `max_branches integer`, `published_at timestamptz`, `published_by uuid`.
- Ensures changing a plan's price from 500 -> 550 EGP in the future **never** silently alters existing subscribers' agreed price.

### 1.3 Extend `public.subscriptions`
- Add `plan_version_id uuid REFERENCES public.plan_versions(id)`.
- Add `agreed_price_egp numeric(10,2)` (locked at subscription/renewal).
- Add `scheduled_next_plan_id uuid REFERENCES public.plans(id)` and `scheduled_next_plan_version_id uuid` (supports non-destructive next-renewal upgrades and downgrades!).

### 1.4 `public.subscription_change_requests`
- Tracks merchant-initiated `UPGRADE` or `DOWNGRADE` requests (`status`: `PENDING_PAYMENT | SCHEDULED | APPLIED | CANCELLED`), linked to `payment_requests` when payment is required.

---

## 2. Migration Risks & Rollback Plan
- **Risk:** Breaking existing `starter` subscriptions during backfill.
- **Mitigation:** Backfill `plan_version_id` and `agreed_price_egp = 300.00` for all existing active `starter` rows; `is_subscription_operational()` continues to work identically.
- **Rollback:** Drop added columns/tables (`plan_versions`, `subscription_change_requests`) without touching `payments` or `subscription_history`.
