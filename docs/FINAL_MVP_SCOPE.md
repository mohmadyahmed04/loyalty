# Recall — Final MVP Scope & Consolidated Capability Inventory

**Date:** 2026-12-10
**Version:** MVP 1.0 (Consolidated Production Candidate)
**Primary Market:** Egypt (EGP, Arabic RTL & English)

## 1. Included in Commercial MVP (Starter — 300 EGP / Month)

| Capability | Classification | Implementation & Notes |
| --- | --- | --- |
| Public Landing & Value Proposition (`/`, `/pricing`, `/demo`, `/templates`) | WORKING AND VERIFIED | Arabic-first RTL, Recall Navy `#123E5C` & Gold `#E4AD45`, Starter plan (300 EGP/mo) published; Growth & Partner remain `DRAFT`. |
| Instant Card Builder (Pre-Registration) | WORKING AND VERIFIED | Supports business category, Program Type (`VISITS` or `POINTS`), live card preview, and `localStorage` draft persistence (`recall_public_card_draft_v1`) auto-imported into `/merchant/onboarding` after registration. |
| Account-First Merchant Registration & Login (`/signup`, `/login`) | WORKING AND VERIFIED | `/api/public/merchant-register` creates `auth.users`, `profiles`, `organizations` (preserving selected `category`), default `branches`, `OWNER` membership, and `UNPAID` subscription. |
| Unified Loyalty Engine — Type A (Visits / Stamps) | WORKING AND VERIFIED | Configurable 2–30 visits (`program_type = 'VISITS'`), atomic `record_loyalty_visit`, automatic reward issuance, and `redeem_loyalty_reward`. |
| Unified Loyalty Engine — Type B (Points) | WORKING AND VERIFIED | Configurable `PER_PURCHASE` (e.g., 1 pt per 10 EGP using integer `FLOOR(amount / egp_per_point) * points_per_unit`) or `FIXED_PER_VISIT`, 2–100,000 points threshold (`0017_points_program_consolidation.sql`). |
| Program Type Lock After Customer Activity | WORKING AND VERIFIED | `publish_loyalty_program` blocks `VISITS <-> POINTS` conversion once `loyalty_accounts` exist (`PROGRAM_TYPE_CHANGE_BLOCKED_WITH_CUSTOMERS`). |
| Simplified Merchant Dashboard Shell | WORKING AND VERIFIED | 6 primary items (`الرئيسية`, `برنامج الولاء`, `العملاء`, `السكانر`, `الأداء`, `الإعدادات`) + compact secondary tools (`استوديو البطاقة`, `المكافآت`, `السجل`, `الموظفون`, `الاشتراك`). |
| Customer Enrollment & Persistent Web Card (`/join/[slug]`, `/card/[token]`) | WORKING AND VERIFIED | Phone normalization, duplicate membership prevention, separate privacy & marketing consent, PIN/backup recovery (`/card/recover`). |
| Customer Database & UTF-8 CSV Export (`/merchant/customers`) | WORKING AND VERIFIED | Search, filter, deterministic segments, and owner-only UTF-8 BOM CSV export (`/api/merchant/customers/export`). Cashiers cannot export. |
| Cashier QR Scanner & Manual Lookup (`/merchant/scanner`) | WORKING AND VERIFIED | Requires `purchaseAmount` when `program_type = 'POINTS' && points_earning_mode = 'PER_PURCHASE'`, idempotency keys, and one-tap reward redemption. |
| Manual InstaPay Payment & Super Admin Control (`/payment`, `/admin/*`) | WORKING AND VERIFIED | 300 EGP/mo to `01122380962`, manual bank reference verification, activation/renewal/suspension, Customer Success (`/admin/customer-success`), Health (`/admin/health`), Renewals (`/admin/renewals`), Plans (`/admin/plans`), Revenue (`/admin/revenue`). |

## 2. Safely Disabled / Post-MVP

| Capability | Status | Rationale |
| --- | --- | --- |
| Type C — Promotional Reward Credit | OUTSIDE MVP (Disabled) | Deferred to post-MVP to avoid stored-value/wallet regulatory complexity and keep Visit + Points MVP clean. |
| Growth Plan (500 EGP/mo) & Partner Plan (900 EGP/mo) Public Sales | DRAFT (Not Public) | Admin preview & entitlement plumbing ready (`0016`), kept `DRAFT` until founder validates operational capacity and publishes. |
| Apple Wallet / Google Wallet Passes | OUTSIDE MVP | Explicit business constraint; persistent Web Card (`/card/[token]`) serves all mobile customers. |
| Automated WhatsApp / SMS / Email Campaigns | OUTSIDE MVP | Zero external messaging dependencies; manual Egyptian Arabic templates provided in Super Admin CS toolkit. |
