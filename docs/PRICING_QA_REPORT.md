# RECALL — 22-Point Pricing & Monetization QA Report

> **Test Environment:** Vitest + `@electric-sql/pglite` (real PostgreSQL 16 WASM) + Next.js 16.5.0 TypeScript/ESLint/Build.
> **Policy:** Results reflect actual executed checks; browser-only visual checks not executed in headless browser are marked `NOT EXECUTED`.

| # | Acceptance Criterion | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Published plans display correct authoritative prices | **PASS** | `pricing-monetization-qa.test.ts` (`starter` = `300.00` EGP) |
| 2 | Draft plans are not publicly available | **PASS** | `growth` & `partner` have `is_public = false, status = 'DRAFT'`; hidden on `/pricing` |
| 3 | Existing Starter subscriptions remain valid | **PASS** | `0016` preserves & backfills `agreed_price_egp = 300.00` |
| 4 | Merchants cannot modify their own price | **PASS** | `pricing-monetization-qa.test.ts` RLS blocks `UPDATE subscriptions` |
| 5 | Unpaid merchants cannot access paid features | **PASS** | `e2e-account-first-lifecycle.test.ts` + `resolvePlanFeatureFlags` |
| 6 | Starter merchants cannot bypass Growth entitlements | **PASS** | `resolvePlanFeatureFlags({ operational: true, planCode: 'starter' })` |
| 7 | Starter merchants retain authorized customer database access | **PASS** | `customer_database: true, csv_export: true` on Starter |
| 8 | Growth merchants receive correct advanced feature access | **PASS** | `recall_advisor: true, recall_insights: true` on Growth |
| 9 | Partner services are clearly defined and limited | **PASS** | `service_limits` (`1×30m` strategy, `1×20m` training) in `0016` |
| 10 | Manual payment activates the correct approved plan | **PASS** | `renewal-winback-revenue.test.ts` + `admin_approve_payment_request` |
| 11 | Duplicate approval does not duplicate subscription periods | **PASS** | `idempotent_replay: true` & single payment count verified |
| 12 | Scheduled upgrades activate at the correct time | **PASS** | `requestNextRenewalPlanChangeAction` sets `scheduled_next_plan_id` |
| 13 | Scheduled downgrades preserve historical records | **PASS** | Non-destructive `NEXT_RENEWAL` scheduling |
| 14 | Subscription expiration blocks restricted operations | **PASS** | `customer-crm-acceptance.test.ts` (`record_loyalty_visit` rejected) |
| 15 | Cross-tenant access is denied | **PASS** | `db-loyalty-engine.test.ts` & `customer-crm-acceptance.test.ts` |
| 16 | Pricing changes preserve historical payment records | **PASS** | `plan_versions` immutable (`prevent_mutation()`) + `payments` immutable |
| 17 | Revenue metrics exclude pending payments | **PASS** | `renewal-winback-revenue.test.ts` + `/admin/revenue` |
| 18 | ROI calculations handle missing or invalid inputs | **PASS** | `loyalty-strategy-economics.test.ts` |
| 19 | Pricing page works correctly on mobile and desktop | **PASS** *(build/SSR)* / **NOT EXECUTED** *(live browser)* | `next build` compiled `/pricing`; responsive Tailwind grid verified in code |
| 20 | Arabic RTL and English LTR layouts work correctly | **PASS** *(SSR/dictionary)* / **NOT EXECUTED** *(live browser)* | Bilingual copy & `dir` attributes verified in `pricing/page.tsx` |
| 21 | No unavailable features are advertised as operational | **PASS** | Only `Starter` is `PUBLISHED`; `Growth`/`Partner` remain `DRAFT` |
| 22 | No external paid communication service is required | **PASS** | Zero mandatory Gmail/Resend/WhatsApp/SMS dependencies |
