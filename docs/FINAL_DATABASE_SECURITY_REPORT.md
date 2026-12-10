# Recall — Final Database & Security Report

**Date:** 2026-12-10
**Migrations Covered:** `0001_initial_schema.sql` through `0017_points_program_consolidation.sql`

## 1. Database Consolidation Summary

Instead of creating parallel tables or a separate points wallet system, **Migration `0017_points_program_consolidation.sql`** consolidates Type A (Visits/Stamps) and Type B (Points) onto the existing authoritative schema:

- **`public.program_versions`**: Extended with `program_type` (`'VISITS' | 'POINTS'`), `points_earning_mode` (`'PER_PURCHASE' | 'FIXED_PER_VISIT'`), `points_per_unit` (`1..10000`), and `egp_per_point` (`> 0`). Widened `required_stamps` check constraint to `BETWEEN 2 AND 100000`.
- **`public.validate_offer_config(jsonb)`**: Enforces `2..30` for `VISITS` and `2..100000` for `POINTS`, validating `pointsPerUnit` and `egpPerPoint`. Re-bound `loyalty_programs_draft_offer_config_check` on `public.loyalty_programs`.
- **`public.publish_loyalty_program(...)`**: Persists Points metadata onto immutable `program_versions` and blocks `VISITS <-> POINTS` changes when `loyalty_accounts` exist (`PROGRAM_TYPE_CHANGE_BLOCKED_WITH_CUSTOMERS`).
- **`public.record_loyalty_visit(...)`**: Uses row-level locking (`FOR UPDATE`) and integer floor arithmetic `FLOOR(p_purchase_amount / v_ver.egp_per_point)::integer * v_ver.points_per_unit` for `PER_PURCHASE` points (rejecting null/`<=0` purchase amounts with `PURCHASE_AMOUNT_REQUIRED` and `<1` earned point with `PURCHASE_BELOW_POINT_THRESHOLD`).
- **`public.get_customer_card_by_access_digest` & `public.resolve_loyalty_card_for_staff`**: Return `program_type`, `points_earning_mode`, `points_per_unit`, and `egp_per_point` for accurate UI rendering.

## 2. Security & Integrity Controls Verified

| Control | Verification |
| --- | --- |
| **Tenant Isolation (RLS & RPC)** | Cross-tenant `resolve_loyalty_card_for_staff` raises `FORBIDDEN_TENANT_ACCESS`; RLS isolates `customers`, `loyalty_accounts`, `visits`, `rewards`, `loyalty_programs`. |
| **Cashier (STAFF) Least Privilege** | Cashiers cannot access `payment_requests`, platform admin routes, or owner-only UTF-8 CSV customer exports (`/api/merchant/customers/export`). |
| **Ledger & Balance Integrity** | Direct `INSERT`/`UPDATE`/`DELETE` on `loyalty_accounts`, `visits`, `rewards`, and `loyalty_ledger` are revoked from `anon` and `authenticated`; all balance mutations happen via `SECURITY DEFINER` RPCs with idempotency keys. |
| **Subscription Enforcement** | `is_subscription_operational(org_id)` is checked server-side inside `record_loyalty_visit` and `publish_loyalty_program`. Expired/unpaid merchants cannot record visits or publish programs, while existing customer cards remain readable (`subscription_operational: false`). |
| **Pricing & Payment Integrity** | Only `starter` (300 EGP/mo) is `PUBLISHED`; `growth` and `partner` remain `DRAFT`. Payment approval requires `PLATFORM_ADMIN`, validates transfer reference uniqueness, and prevents duplicate approvals. |

## 3. Rollback Procedure for Migration `0017`

Migration `0017_points_program_consolidation.sql` is additive and non-destructive:
- Existing `VISITS` rows default to `program_type = 'VISITS'`, `points_earning_mode = 'PER_PURCHASE'`, `points_per_unit = 1`, `egp_per_point = 10`.
- If rollback is needed before any `POINTS` programs are created, restore the prior `validate_offer_config`, `publish_loyalty_program`, `record_loyalty_visit`, `get_customer_card_by_access_digest`, and `resolve_loyalty_card_for_staff` definitions from `0004` and drop the 4 new columns on `public.program_versions`.
