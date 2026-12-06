# Loyalty Studio MVP V1 — Completion Report & Known Limitations

## 1. Delivered Scope

All core modules, security controls, database migrations, and application routes defined for Loyalty Studio MVP V1 have been implemented in a modular monolith architecture (`Next.js 16.5.0 App Router + TypeScript + Tailwind CSS + Supabase PostgreSQL/Auth/Storage`).

### Database & Security Architecture
- **Migrations**:
  - `supabase/migrations/0001_initial_schema.sql`: Core 18 required tables plus `staff_invitations` (19 total tables), UUID primary keys, `timestamptz` columns, composite tenant foreign keys `(id, organization_id)`, JSONB design & offer check constraints, and `prevent_mutation()` immutability triggers on `loyalty_events` and `loyalty_ledger`.
  - `supabase/migrations/0002_rls_and_rpcs.sql`: `FORCE ROW LEVEL SECURITY` on all tables, role-scoped tenant isolation policies (`OWNER`, `STAFF`, `PLATFORM_ADMIN`), private `merchant-assets` Storage policies, privilege revocations blocking direct client ledger mutations, DB rate limiting (`check_and_increment_rate_limit`), and transactional `SECURITY DEFINER` RPCs (`create_merchant_organization`, `publish_loyalty_program`, `set_program_status`, `get_public_join_program`, `enroll_customer_with_card`, `get_customer_card_by_access_digest`, `resolve_loyalty_card_for_staff`, `search_customers_for_staff`, `record_loyalty_visit`, `redeem_loyalty_reward`, `reissue_digital_card`, `anonymize_customer`, `accept_staff_invitation`, and audited `admin_*` RPCs).
  - `supabase/migrations/0003_seed_templates.sql`: 13 structured, editable system card templates across all business categories (English & Arabic metadata).

### Application Routes Implemented
- **Public Routes**: `/`, `/pricing`, `/templates`, `/login`, `/signup`, `/join/[slug]`, `/card/[token]`, `/invite/[token]`, `/manifest.webmanifest`.
- **Merchant Routes**: `/onboarding`, `/dashboard`, `/dashboard/cards`, `/dashboard/cards/new`, `/dashboard/cards/[id]/editor`, `/dashboard/customers`, `/dashboard/customers/[id]`, `/dashboard/visits`, `/dashboard/rewards`, `/dashboard/staff`, `/dashboard/settings`, `/dashboard/subscription`.
- **Staff Routes**: `/scanner`, `/scanner/history`.
- **Platform Admin Routes**: `/admin`, `/admin/organizations`, `/admin/templates`, `/admin/subscriptions`.
- **API Endpoints**: `/api/health`, `/api/locale`, `/api/public/enroll`, `/api/public/recovery`, `/api/upload/logo`, `/api/assets/[orgId]/[file]`, `/api/dashboard/customers/export`.

### Core Product Features
- **Loyalty Card Studio**: Canva/Shopify-inspired visual editor with live preview across 5 customer lifecycle states, smartphone/desktop frame switcher, Undo/Redo stack, debounced autosave, manual save, reset-to-template, draft duplication, unsaved changes guard, Offer Builder with automatic EN/AR rule summary, and rule-change versioning confirmation modal.
- **Publishing & Distribution**: Atomic versioning, public `/join/[slug]` links, PNG/SVG QR generation, and printable counter display.
- **Customer Experience**: Mobile-first enrollment with E.164 phone normalization (Egyptian & international), privacy/marketing consent logs, anti-enumeration duplicate protection, standalone digital card with separate HMAC-signed cashier QR code, transaction history, and add-to-home-screen prompt.
- **Staff Operations**: ZXing camera scanner, manual QR token lookup, bounded manual customer search (top 10), idempotent visit recording, automatic cycle reset & reward issuance, single-use reward redemption, and counter card link re-issuance.
- **Bilingual EN/AR**: Full English LTR and Arabic RTL support with Cairo & IBM Plex Sans Arabic fonts.
- **Future Wallet Abstraction**: Channel render adapters (`WEB` enabled; `APPLE_WALLET` & `GOOGLE_WALLET` clean stubs decoupled from `loyalty_accounts`).

---

## 2. Verification Summary

- **TypeScript (`npm run typecheck`)**: Passed with zero errors.
- **ESLint (`npm run lint`)**: Passed with 0 errors (7 non-blocking `<img>` optimization warnings for dynamic user/QR data URLs).
- **Production Build (`npm run build`)**: Compiled cleanly across all 35 static/dynamic routes and Next.js 16 `proxy.ts`.
- **Automated Tests (`npm test`)**: 11/11 tests passed across:
  - `tests/security-and-schemas.test.ts` (9 tests): E.164 phone normalization & masking, QR HMAC signing & tamper rejection, CSV formula injection escaping, all 13 template schemas, EN/AR offer summaries, and Wallet adapters.
  - `tests/db-loyalty-engine.test.ts` (2 comprehensive integration suites executed on real PostgreSQL via `@electric-sql/pglite`): Migration execution, 13-template seeding, end-to-end 8-visit reward cycle + reset, duplicate phone anti-enumeration, idempotency replay, concurrent `FOR UPDATE` visit serialization, single-use reward redemption, cross-tenant RLS & RPC isolation, profile role escalation protection, append-only ledger immutability, rule-change versioning, rate limiting, and subscription expiration enforcement.

---

## 3. Known Limitations & Environment Prerequisites

1. **Live Supabase Project Credentials Required for Cloud Runtime**:
   - No `.env.local` with live Supabase credentials (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) was supplied in this workspace, and no remote Supabase project was provisioned automatically without explicit user billing/organization confirmation.
   - Database migrations, RLS policies, and RPCs were verified locally against an embedded PostgreSQL engine (`@electric-sql/pglite`) with `auth.users` and `auth.uid()` test stubs; applying the 3 SQL migrations to a live Supabase instance and running browser-based Playwright E2E tests against live Supabase Auth & Storage remain to be executed once credentials are configured.
2. **Phone OTP Recovery Disabled**:
   - In accordance with security policy (Section 11), `POST /api/public/recovery` returns HTTP `501` and duplicate unauthenticated phone registrations return an anti-enumeration verification-required response until a real SMS OTP provider is integrated. Lost card links can be securely re-issued at the counter by authorized staff or owners.
3. **Manual Subscription Billing in V1**:
   - Payment gateways (Paymob / InstaPay) are intentionally omitted in V1. Subscriptions begin with a 14-day `TRIAL` and are activated/expired/suspended manually by Platform Admins in `/admin/subscriptions`.
4. **Apple Wallet & Google Wallet Disabled in V1**:
   - Only `WEB` digital cards are active in V1; `APPLE_WALLET` and `GOOGLE_WALLET` remain clean architectural stubs in `src/lib/loyalty/wallet-adapters.ts`.
5. **Logo Upload Staging Before Organization Creation**:
   - During Step 1 of `/onboarding`, uploaded logos are stored in a `pending-<user_id>` folder inside the private `merchant-assets` bucket and served via `/api/assets/...` so public cards render logos without making the entire storage bucket public.
