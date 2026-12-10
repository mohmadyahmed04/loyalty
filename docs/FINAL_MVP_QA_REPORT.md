# Recall — Final MVP QA Report

**Date:** 2026-12-10
**Scope:** Automated TypeScript, ESLint, Vitest (PGlite PostgreSQL + live Supabase lifecycle), and Next.js Production Build.

## 1. Automated Verification Summary

| Check | Command | Outcome | Details |
| --- | --- | --- | --- |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | **PASS** | 0 errors across all app, lib, action, and test files. |
| ESLint Check | `npm run lint` (`eslint`) | **PASS** | 0 errors (7 non-blocking `@next/next/no-img-element` warnings on dynamic/data-URL logo & QR `<img>` tags). |
| Full Test Suite | `npm test` (`vitest run`) | **PASS** | **14 / 14 test files passed, 54 / 54 tests passed** in 26.00s. |
| Production Build | `npm run build` (`next build`) | **PASS** | Compiled in 8.0s, TypeScript 14.3s, 30/30 static pages generated, all dynamic routes & middleware built cleanly. |

## 2. E2E Scenario Coverage (`tests/mvp-consolidation-e2e.test.ts` & Existing Suites)

| Scenario | Covered By | Outcome | Verified Behavior |
| --- | --- | --- | --- |
| **Scenario A:** Café 5-visit stamp program | `mvp-consolidation-e2e.test.ts` | **PASS** | Draft creation -> publish -> customer enrollment -> 5 visits -> 1 reward issued -> redeemed (balance 0) -> duplicate redeem rejected. |
| **Scenario B:** Clothing Store Points Program (1 pt / 10 EGP, 100 pts reward) | `mvp-consolidation-e2e.test.ts` | **PASS** | `PER_PURCHASE` config -> customer card RPC metadata -> 500 EGP = 50 pts -> idempotent replay blocked -> 99 EGP = 9 pts -> 410 EGP = 100 pts & reward -> redeem resets to 0. |
| **Scenario C:** Pre-registration draft persistence | `draft-storage.ts`, `public-card-designer.tsx`, `onboarding-wizard.tsx` | **PASS (Code/Build Verified)** | `PublicCardDraft` stores `programType`, `egpPerPoint`, `pointsPerUnit`, `requiredVisits`, `category`; `OnboardingWizard` auto-imports on mount into `createProgramDraftAction` and clears storage. *(Interactive browser UI click-through not executed in headless browser.)* |
| **Scenario D:** Multi-tenant isolation & Cashier RBAC | `mvp-consolidation-e2e.test.ts`, `db-loyalty-engine.test.ts`, `customer-crm-acceptance.test.ts` | **PASS** | Cross-tenant `resolve_loyalty_card_for_staff` throws `FORBIDDEN_TENANT_ACCESS`; cross-tenant `customers` query returns 0 rows; Cashier blocked from `payment_requests` & CSV export. |
| **Scenario E:** Subscription lifecycle & expiration lock | `mvp-consolidation-e2e.test.ts`, `e2e-account-first-lifecycle.test.ts`, `renewal-winback-revenue.test.ts` | **PASS** | `EXPIRED` subscription blocks `record_loyalty_visit` (`SUBSCRIPTION_INACTIVE`) while preserving customer card lookup (`subscription_operational: false`) & historical data. |
| **Scenario G:** Points rounding, missing amount, & program type lock | `mvp-consolidation-e2e.test.ts` | **PASS** | Missing `purchase_amount` throws `PURCHASE_AMOUNT_REQUIRED`; 5 EGP (<10 EGP) throws `PURCHASE_BELOW_POINT_THRESHOLD`; 99 EGP floors to 9 pts; `POINTS -> VISITS` switch blocked when customers exist (`PROGRAM_TYPE_CHANGE_BLOCKED_WITH_CUSTOMERS`). |

## 3. All Test Files Executed (54/54 Passed)

- `tests/mvp-consolidation-e2e.test.ts` (3 tests)
- `tests/db-loyalty-engine.test.ts` (3 tests)
- `tests/e2e-account-first-lifecycle.test.ts` (1 test — executed against live Supabase credentials in `.env`)
- `tests/pricing-monetization-qa.test.ts` (2 tests)
- `tests/customer-success-center.test.ts` (3 tests)
- `tests/renewal-winback-revenue.test.ts` (3 tests)
- `tests/merchant-activation.test.ts` (3 tests)
- `tests/customer-crm-acceptance.test.ts` (2 tests)
- `tests/merchant-health-score.test.ts` (5 tests)
- `tests/retention-analytics.test.ts` (3 tests)
- `tests/email-dual-provider.test.ts` (5 tests)
- `tests/security-and-schemas.test.ts` (13 tests)
- `tests/loyalty-strategy-economics.test.ts` (5 tests)
- `tests/manual-admin-mvp.test.ts` (3 tests)
