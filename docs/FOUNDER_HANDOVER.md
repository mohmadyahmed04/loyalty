# Recall — Founder Handover & Operations Guide

**Date:** 2026-12-10
**Subscription:** Recall Starter — **300 EGP / calendar month** (InstaPay: `01122380962`)

## 1. Pre-Launch Operational Checklist

1. **Apply Migration `0017` to Production Supabase:**
   - Review and apply `supabase/migrations/0017_points_program_consolidation.sql` in the Supabase SQL Editor (migrations `0001`–`0016` must already be applied).
   - Verify `Starter` plan (`300 EGP`) is `PUBLISHED` and `Growth` / `Partner` remain `DRAFT` in `/admin/plans`.
2. **Verify Environment Variables on Vercel:**
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` (production domain for QR links)
3. **Run One Live Device Smoke Test:**
   - Open `/demo` on mobile -> design a card -> sign up at `/signup` -> confirm draft auto-imports on `/merchant/onboarding`.
   - Submit InstaPay test receipt at `/payment` -> approve in `/admin/payments`.
   - Publish program -> scan enrollment QR with a phone camera -> enroll customer -> scan customer QR at `/merchant/scanner` -> confirm visit/points & reward redemption.

## 2. Daily Founder Operations (Super Admin `/admin`)

- **Payment Approvals (`/admin/payments`):** Verify actual InstaPay transfer reference in your bank/InstaPay app before clicking Approve. Receipt uploads alone never activate accounts.
- **Customer Success Command Center (`/admin/customer-success`):** Review the prioritized daily queue (critical issues, stuck onboarding, missing first customer, at-risk merchants, upcoming renewals) and use the built-in Egyptian Arabic manual templates.
- **Health & Churn Radar (`/admin/health`):** Click refresh to recalculate lifecycle-aware Merchant Health Scores (0–100) and generate non-duplicate CS tasks.
- **Renewals & Win-Back (`/admin/renewals`):** Track merchants 7/3/1 days before expiration, collect optional churn reasons, and manage win-back follow-ups.
- **Plans & Revenue (`/admin/plans`, `/admin/revenue`):** Keep Growth (500 EGP) and Partner (900 EGP) in `DRAFT` until you are ready to deliver and support them operationally.
