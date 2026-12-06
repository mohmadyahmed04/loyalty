# Loyalty Studio — Self-Service Digital Loyalty Card SaaS (MVP V1)

**Loyalty Studio** is a production-oriented, multi-tenant self-service digital loyalty card platform built with Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Supabase PostgreSQL, Supabase Auth, and Supabase Storage.

Business owners can sign up, customize a structured digital stamp card in a Canva/Shopify-inspired **Card Studio**, define a repeatable stamp offer, publish a live customer enrollment page and counter QR code, and start issuing mobile web cards and scanning customer visits in minutes—with zero app downloads required.

> Centralized product branding lives in [`src/config/brand.ts`](src/config/brand.ts) so the platform can be rebranded in one place.

---

## Key Capabilities (MVP V1)

- **Public Marketing & Activation**: Interactive card preview landing page (`/`), filterable 13-template gallery (`/templates`), pricing overview (`/pricing`).
- **Guided 5-Step Merchant Onboarding (`/onboarding`)**: Business identity setup (9 categories + logo upload) → 13 industry templates → Card Studio → Offer Builder → Live Preview & Publishing.
- **Loyalty Card Studio (`/dashboard/cards/[id]/editor`)**: Real-time visual card editor with Undo/Redo, debounced autosave, manual save, reset-to-template, draft duplication, smartphone/desktop frame toggle, and 5 preview states (`New Customer`, `In Progress`, `1 Visit Left`, `Reward Ready`, `Redeemed`).
- **Program Versioning**: Visual updates refresh live cards immediately without disrupting progress; reward threshold or term changes create a new `program_versions` record while protecting existing customer cycles and earned rewards.
- **Publishing Engine**: Generates unique public `/join/[slug]` URLs, PNG/SVG QR downloads, and a printable counter display stand.
- **Customer Enrollment & Digital Card (`/join/[slug]`, `/card/[token]`)**: E.164 phone normalization (Egyptian `+20` & international), anti-enumeration duplicate guard, opaque token digests, HMAC-signed cashier QR payloads, transaction history, and lightweight PWA add-to-home-screen support.
- **Staff Scanner (`/scanner`, `/scanner/history`)**: Browser camera QR scanning via ZXing, bounded customer lookup (max 10 matches), atomic & idempotent visit recording, automatic cycle reset & reward generation, and single-use reward redemption.
- **Merchant Dashboard (`/dashboard/*`)**: Overview analytics with date-range filters, My Cards manager, searchable Customers table + formula-safe CSV export, Customer detail + anonymization, Visits ledger filters, Rewards tracker, Staff invite management, Settings & Branches, and Subscription status.
- **Platform Admin Portal (`/admin/*`)**: Audited platform stats, merchant status controls, manual subscription activation/expiration/suspension, and system template management.
- **Bilingual Support**: Full English (`LTR`) and Arabic (`RTL`) with Cairo & IBM Plex Sans Arabic typography.

---

## Architecture Overview

- **Modular Monolith**: Next.js 16 App Router (`src/app`), TypeScript strict mode, Zod validation (`src/lib/loyalty/schemas.ts`), Server Actions (`src/actions/*`), Route Handlers (`src/app/api/*`).
- **Database & Tenant Isolation**: Shared Supabase PostgreSQL database (`supabase/migrations/`) with `organization_id` and composite tenant foreign keys on all tenant-owned tables, `FORCE ROW LEVEL SECURITY`, append-only ledger triggers, and `SECURITY DEFINER` transactional RPCs (`record_loyalty_visit`, `redeem_loyalty_reward`, `enroll_customer_with_card`, `publish_loyalty_program`).
- **Future Wallet Compatibility**: Distribution channel abstraction in `src/lib/loyalty/wallet-adapters.ts` (`WEB` active in V1; `APPLE_WALLET` and `GOOGLE_WALLET` stub adapters decoupled from the canonical `loyalty_accounts` ledger).

---

## Local Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and supply your Supabase credentials and signing secret:

```bash
cp .env.example .env.local
```

Required variables:

- `NEXT_PUBLIC_APP_URL` — Public base URL (e.g. `http://localhost:3000`)
- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase anon/publishable key
- `SUPABASE_SERVICE_ROLE_KEY` — Server-only Supabase service role key (never exposed to browser)
- `CARD_QR_SIGNING_SECRET` — Random 32+ byte hex secret for signing customer QR codes (`openssl rand -hex 32`)
- `ENABLE_PHONE_OTP_RECOVERY` — Keep `false` unless a real SMS OTP provider is integrated

### 3. Apply Database Migrations & Seed Templates

Run the three migration files in order inside your Supabase SQL Editor or via Supabase CLI:

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_rls_and_rpcs.sql`
3. `supabase/migrations/0003_seed_templates.sql`

### 4. Create a Platform Admin (Optional)

Sign up normally via `/signup`, then promote your user in the Supabase SQL Editor:

```sql
UPDATE public.profiles
SET platform_role = 'PLATFORM_ADMIN'
WHERE email = 'your-admin@example.com';
```

### 5. Run Development Server & Tests

```bash
npm run dev
npm test
npm run typecheck
npm run build
```

---

## Documentation Index

- [API & RPC Reference](docs/API.md)
- [Deployment Guide (Supabase + Vercel)](docs/DEPLOYMENT.md)
- [MVP Completion Report & Known Limitations](docs/MVP_COMPLETION_REPORT.md)
