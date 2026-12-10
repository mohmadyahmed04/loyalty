# Recall — Known Issues & Post-MVP Backlog

**Date:** 2026-12-10

## 1. Non-Blocking Warnings & Operational Items

1. **ESLint `@next/next/no-img-element` Warnings (7 warnings, 0 errors):**
   - Present on dynamic merchant logo data-URLs and generated QR `<img>` elements (`settings-client.tsx`, `loyalty-card-preview.tsx`, `onboarding-wizard.tsx`, `join-enrollment-client.tsx`, `publish-success-view.tsx`). Intentional because data-URLs and user-uploaded dynamic storage URLs do not benefit from static `next/image` optimization.
2. **Production Database Migration `0017` Pending Manual Apply:**
   - `supabase/migrations/0017_points_program_consolidation.sql` is tested on isolated PGlite PostgreSQL (`54/54` tests passing) and must be applied to the live Supabase project before deploying the updated frontend.
3. **Live Browser / Physical Phone Camera QR Verification:**
   - Automated tests verify database RPCs, schemas, RLS, typecheck, lint, build, and the live Supabase account-first lifecycle (`e2e-account-first-lifecycle.test.ts`). Physical iOS/Android camera QR scanning and `localStorage` draft transfer in a real browser should be smoke-tested once on the deployed preview/production URL.

## 2. Intentionally Deferred Post-MVP Items

- **Type C — Promotional Reward Credit:** Disabled in MVP to avoid stored-value/wallet regulatory ambiguity.
- **Growth (500 EGP) & Partner (900 EGP) Public Publication:** Kept in `DRAFT` status until founder validates operational support capacity.
- **Apple Wallet / Google Wallet & Automated Messaging APIs:** Out of MVP scope per founder constraints.
