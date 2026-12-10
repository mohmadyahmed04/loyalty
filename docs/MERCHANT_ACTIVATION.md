# RECALL — Merchant Activation & First Value Engine

## 1. Objective
Prevent merchants from subscribing to Recall and abandoning the platform before experiencing their first real customer return. The Activation & First Value Engine guides each merchant from registration through 12 backend-verified milestones to their first confirmed visit, repeat visit, and reward redemption.

---

## 2. 12 Backend-Verified Milestones (`merchant_onboarding_milestones`)

All milestones are computed authoritatively in PostgreSQL (`sync_merchant_activation_milestones` in [0012_merchant_activation_engine.sql](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/supabase/migrations/0012_merchant_activation_engine.sql)). Client-side checkboxes cannot mark milestones complete.

| # | Milestone Key | Phase | Verification Source |
| --- | --- | --- | --- |
| 1 | `ACCOUNT_CREATED` | Free Draft | `organizations.created_at` |
| 2 | `BUSINESS_PROFILE_COMPLETED` | Free Draft | `organizations.name`, `category`, and (`phone_e164` or `address` or `logo_url`) |
| 3 | `PROGRAM_DRAFT_SAVED` | Free Draft | `loyalty_programs` row exists |
| 4 | `REWARD_CONFIGURED` | Free Draft | `draft_offer_config->>'rewardTitle'` & `requiredVisits >= 2` |
| 5 | `CARD_PREVIEW_COMPLETED` | Free Draft | `record_merchant_activation_event()` on Card Studio preview/publish |
| 6 | `SUBSCRIPTION_ACTIVATED` | Live Gate | Confirmed `payments` row or `ACTIVE`/`TRIAL`/complimentary `subscriptions` |
| 7 | `PROGRAM_PUBLISHED` | Live Gate | `loyalty_programs.status = 'PUBLISHED'` |
| 8 | `ENROLLMENT_QR_GENERATED` | Live Gate | Active `join_links` or verified QR generation in `PublishSuccessView` |
| 9 | `FIRST_CUSTOMER_REGISTERED` | First Value | First `loyalty_accounts` record |
| 10 | `FIRST_VALID_VISIT_RECORDED` | First Value | First `CONFIRMED` row in `visits` |
| 11 | `FIRST_RETURNING_CUSTOMER_RECORDED` | First Value | First `loyalty_accounts` with `total_visits >= 2` |
| 12 | `FIRST_REWARD_REDEEMED` | First Value | First `rewards` row with `status = 'REDEEMED'` |

---

## 3. Dynamic Dashboard & Friction Prevention
- **New / Activating Merchants** ([activation-dashboard.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/merchant/activation-dashboard.tsx)): Displays personalized welcome, `X/12` progress bar, remaining setup steps, single **Next Recommended Action** CTA, clear locked states before payment, and expandable cashier/customer counter scripts.
- **Active Merchants**: Once `FIRST_VALID_VISIT_RECORDED` is achieved, the onboarding hero collapses into a compact operational bar with quick scanner access.
- **No Repetitive Subscription Banners**: Removed the repeated full-width unpaid banner from [layout.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/layout.tsx).
- **Resumable Draft Setup**: Unpaid merchants can resume `/merchant/onboarding` ([page.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/onboarding/page.tsx)) to complete draft milestones 1–5 while live enrollment and scanning remain gated by `subscriptions`.

---

## 4. Business-Specific Setup Guidance
Configured in [activation-guidance.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/loyalty/activation-guidance.ts) for:
- **Cafés**, **Restaurants**, **Bakeries**, **Barbershops**, **Beauty Salons**, **Car Washes**, **Clothing Stores**, **Shoe Stores**, and **Perfume Stores** (plus Gym, Retail, Other).
- Recommends starting stamp count, reward copy, expected visit cycle, cashier script, and counter QR placement—all 100% editable in Card Studio.

---

## 5. Super Admin Activation Visibility & Test Exclusion
- `organizations.is_test_account` excludes demo/test accounts from production funnel metrics.
- `admin_get_activation_funnel()` powers [/admin/activation](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/admin/(console)/activation/page.tsx), tracking stage conversions, time-between-milestones against internal targets (`≤ 5 min` publish, `≤ 24h` first customer), and **Stuck Merchants** with recommended CS interventions.
