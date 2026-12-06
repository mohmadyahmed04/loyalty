# Deployment Guide — Supabase & Vercel

## 1. Provision Supabase

1. Create a new Supabase project in the Supabase Dashboard (region closest to your merchants, e.g., `eu-central-1` for Egypt/MENA).
2. Open **SQL Editor** and run the migration files sequentially:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_rpcs.sql`
   - `supabase/migrations/0003_seed_templates.sql`
3. Under **Authentication → URL Configuration**:
   - Set **Site URL** to your production domain (`https://your-domain.vercel.app`).
   - Add `https://your-domain.vercel.app/auth/callback` to **Redirect URLs**.
4. Verify under **Storage** that the private `merchant-assets` bucket was created by `0002_rls_and_rpcs.sql` (`public = false`, 2 MB file size limit).

## 2. Deploy to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket and import it into Vercel.
2. Set the following **Environment Variables** in Vercel Project Settings:
   - `NEXT_PUBLIC_APP_URL` = `https://your-domain.vercel.app`
   - `NEXT_PUBLIC_SUPABASE_URL` = Your Supabase Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = Your Supabase Anon Key
   - `SUPABASE_SERVICE_ROLE_KEY` = Your Supabase Service Role Key (keep encrypted, Server-only)
   - `CARD_QR_SIGNING_SECRET` = Output of `openssl rand -hex 32`
   - `ENABLE_PHONE_OTP_RECOVERY` = `false`
3. Deploy using the default Next.js build preset (`npm run build`).
4. Verify `/api/health` returns `{"ok":true,"supabaseConfigured":true}`.

## 3. Post-Deploy Verification Checklist

- [ ] Sign up a merchant at `/signup` and confirm redirect to `/onboarding`.
- [ ] Complete Step 1 (Business Identity + Logo upload) → verify image loads via `/api/assets/...`.
- [ ] Complete Steps 2–5 and publish an 8-visit card → download PNG/SVG QR.
- [ ] Open `/join/[slug]` in an incognito browser, register a test customer, and confirm immediate redirect to `/card/[token]`.
- [ ] Sign in as merchant or invited staff on `/scanner`, scan or paste the QR payload, record 8 visits, and redeem the earned reward once.
- [ ] Verify a second merchant account cannot view or mutate the first merchant's customers, programs, or rewards.
