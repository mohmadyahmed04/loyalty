# Recall — Release & Rollback Plan

**Date:** 2026-12-11  
**Current Production Commit (Vercel `recall`):** `cd9ac82` (`dpl_5qZNPn3dm42LLQ4zeyPdacTioM4c`) / `origin/main` `d33bc55`  
**Rollback Git Tag:** `rollback/pre-stabilization-cd9ac82` (points to `cd9ac82`)  
**Release Candidate Branch & Commit:** `stabilization/mvp-recovery` @ `c09e12e` (plus this documentation commit)  
**Verified Preview Deployment:** `dpl_7Rz8CKt4mtrDL9XgFNE1jjimMR8v`  
- **Preview URL:** `https://recall-roarcq9k5-mohmadyahmed04s-projects.vercel.app`  
- **Branch Alias:** `https://recall-git-stabilization-mvp-recovery-mohmadyahmed04s-projects.vercel.app`  
- **Status:** `READY` (`regions: ["dub1"]`)

---

## 1. Pending Production Database Migrations

1. **`supabase/migrations/0019_stabilization_indexes_rls_security.sql`** — **PENDING APPROVAL**  
   - Adds 10 composite indexes, fixes 3 `auth_rls_initplan` policies, sets `search_path = public, pg_temp` on 6 trigger/helper functions, and revokes `PUBLIC`/`anon` `EXECUTE` on 47 `SECURITY DEFINER` RPCs while preserving `authenticated` (owner/staff/admin) and `service_role` access.
   - **Pre-condition:** Founder must verify Supabase Dashboard → Database → Backups/PITR before applying.
2. **Note on Unapplied `0012_merchant_activation_engine.sql`**:  
   - `0012` (`merchant_onboarding_milestones` + `sync_merchant_activation_milestones`) is **not** applied in production Supabase (`nrirqhxjjrcihrydxxkv`). Our code change in `src/app/merchant/(owner)/page.tsx` eliminates dependency on `0012` at runtime, so applying `0012` is **not required** for this release.

---

## 2. Environment Configuration Audit (Keys Only — No Secrets Exposed)

Verified on Vercel project `prj_3M6bGEcNDxCn3KFOfjz4gZdXLQFW`:
- **Required & Present (`production`, `preview`, `development`)**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CARD_QR_SIGNING_SECRET`, `NEXT_PUBLIC_APP_URL`, `EMAIL_PROVIDER`, `EMAIL_FROM`, `ADMIN_EMAIL`, `RESEND_API_KEY`, `ENABLE_PHONE_OTP_RECOVERY`.
- **Production/Preview Mail Config**: `ADMIN_EMAIL_PROVIDER`, `MERCHANT_EMAIL_PROVIDER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL`, `SMTP_USER`, `SMTP_PASSWORD`.
- **Action Item (Housekeeping)**: Two stray environment variable entries with `sb_*` key-formatted names exist in `production` scope on Vercel. They are unused by the codebase (`src/lib/supabase/env.ts` reads `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`) and should be removed by the founder in Vercel Project Settings → Environment Variables after confirming no external script uses them.

---

## 3. Production Deployment Procedure (Execute Only After Founder Approval)

1. **Verify Backup**: Confirm a recent Supabase snapshot/PITR point in Supabase Dashboard (`nrirqhxjjrcihrydxxkv`).
2. **Apply Migration `0019`**: Execute `supabase/migrations/0019_stabilization_indexes_rls_security.sql` on production Supabase (`nrirqhxjjrcihrydxxkv`).
3. **Merge & Deploy**:
   ```bash
   git checkout main
   git merge --no-ff stabilization/mvp-recovery
   git push origin main
   ```
   Confirm Vercel builds `main` and transitions to `READY` in region `dub1`.

---

## 4. Post-Deploy Production Smoke Tests

1. `GET https://loyalty-project-delta.vercel.app/api/health` → expect `200 OK` and `x-vercel-id` containing `::dub1::`.
2. Open `/` and `/pricing` on mobile (`320px` & `390px`) → verify `dir="rtl"`, zero horizontal scroll, and clean Arabic pricing.
3. Log in as a test/pilot merchant → navigate rapidly across Home → Customers → Scanner → Insights → More → QR Studio → Subscription.
4. On `/merchant/qr-studio`: preview `ستاند كاشير`, download PNG & SVG, verify QR scans with phone camera to `/join/<slug>?src=counter`, and verify Print isolates only the poster.
5. Scan QR on phone → enroll a test customer → save card to home screen → reopen saved icon → scan customer card as cashier → record visit & verify balance refresh.

---

## 5. Instant Rollback Procedure

1. **Vercel Instant Rollback**: In Vercel Dashboard (`recall`) → Deployments → promote `dpl_5qZNPn3dm42LLQ4zeyPdacTioM4c` (`cd9ac82`) to Production (takes < 30 seconds).
2. **Git Rollback (if reverting `main`)**:
   ```bash
   git revert --no-commit cd9ac82..HEAD
   git commit -m "revert: rollback stabilization release to cd9ac82"
   git push origin main
   ```
   (Rollback reference tag preserved at `rollback/pre-stabilization-cd9ac82`.)
3. **Database Rollback (`0019`)**: Run the non-destructive rollback SQL in `docs/DATABASE_CLEANUP_REPORT.md` Section 5 (drops the 10 new indexes and restores the 3 original RLS policies).

---

## 6. Final Release Gate Classification

**Classification:** **READY FOR CONTROLLED PILOT**

- **Why not `READY FOR PRODUCTION` yet?** All automated P0 checks (`72/72` tests, PGlite `0019` security/isolation, QR matrix ZXing decoding, TypeScript, ESLint, Next.js build, `320px`–`1440px` headless browser layout/navigation checks, and Vercel `dub1` Preview deployment) passed with zero unresolved code defects. However, **physical device testing** (real iPhone Safari download/share/Add-to-Home-Screen, physical Android Chrome, and physical printer output) and **production `0019` + `dub1` rollout** have not yet been executed and require founder verification/approval.
