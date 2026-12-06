# Loyalty Studio — API, Server Actions & PostgreSQL RPC Documentation

## 1. HTTP Route Handlers (`src/app/api/`)

### `GET /api/health`
Returns service readiness and whether Supabase public environment variables are configured.

### `POST /api/locale`
Sets the `ls_locale` UI language cookie (`"en"` or `"ar"`).
- **Body**: `{ "locale": "en" | "ar" }`

### `POST /api/public/enroll`
Public customer self-enrollment endpoint for a published loyalty program.
- **Rate Limit**: Enforced via `check_and_increment_rate_limit` (`15 requests / 10 minutes` per IP + slug).
- **Body**: `{ slug, firstName, lastName?, phone, privacyConsent: true, marketingConsent? }`
- **Behavior**:
  - Normalizes `phone` to E.164 (`libphonenumber-js`, default country `EG`).
  - Calls `enroll_customer_with_card` RPC using SHA-256 digests of fresh random `rawAccessToken` and HMAC-signed `qrToken`.
  - If new customer: returns `{ status: "ENROLLED", cardPath: "/card/<rawAccessToken>" }`.
  - If existing phone in organization: returns anti-enumeration `{ status: "VERIFICATION_REQUIRED", message: "..." }` without revealing existence or issuing access to the existing card.

### `POST /api/public/recovery`
Intentionally returns `501` (`PHONE_RECOVERY_UNAVAILABLE`) until real SMS OTP verification infrastructure is configured.

### `POST /api/upload/logo`
Authenticated logo & background asset upload endpoint for merchant owners / onboarding users.
- **Validation**: Restricts MIME types to PNG, JPEG, WebP, and script-free SVG (`<= 2 MB`), verifies file magic bytes, and stores files in private Supabase Storage bucket `merchant-assets`.
- **Response**: `{ url: "/api/assets/<folder>/<filename>", storagePath }`

### `GET /api/assets/[orgId]/[file]`
Validates path strictly against regex allowlists and streams merchant assets from the private `merchant-assets` Storage bucket.

### `GET /api/dashboard/customers/export`
Owner-only endpoint exporting enrolled non-anonymized customers as CSV with spreadsheet formula-injection escaping (`src/lib/security/csv.ts`).

---

## 2. Next.js Server Actions (`src/actions/`)

### Merchant Actions (`src/actions/merchant.ts`)
All verify `requireMerchantOwner()` (except `createOrganizationAction` which requires `requireAuthenticatedUser()`) and validate inputs with Zod:
- `createOrganizationAction(input)` — Creates organization, default branch, `OWNER` membership, and 14-day `TRIAL` subscription atomically.
- `createProgramDraftAction(input)` — Initializes a `DRAFT` loyalty program from a template personalized with the organization's name and logo.
- `saveProgramDraftAction(input)` — Saves validated `draft_design_config` and `draft_offer_config`.
- `duplicateProgramDraftAction(programId)` — Clones a program into a new draft.
- `publishProgramAction(input)` — Saves and publishes via `publish_loyalty_program` RPC, returning the live enrollment URL and version details.
- `setProgramStatusAction(programId, status)` — Transitions between `PUBLISHED`, `PAUSED`, and `ARCHIVED`.
- `updateOrganizationSettingsAction(input)` — Updates business identity, phone, language, and logo.
- `createBranchAction(input)` — Adds a branch to the merchant organization.
- `inviteStaffAction(input)` — Generates a SHA-256-hashed staff invitation valid for 7 days and returns the private `/invite/[token]` link.
- `revokeStaffInvitationAction(invitationId)` / `updateStaffMembershipStatusAction(membershipId, status)` — Revokes pending invites or suspends/reactivates staff members.
- `anonymizeCustomerAction(customerId)` — Scrubs PII from a customer record and revokes active cards via `anonymize_customer` RPC.

### Scanner Actions (`src/actions/scanner.ts`)
All verify `requireStaffOrOwner()`:
- `resolveScannedCardAction(qrPayload)` — Verifies HMAC signature (`ls1.<cardCode>.<sig>`) and resolves account via `resolve_loyalty_card_for_staff`.
- `resolveAccountByIdForStaffAction(loyaltyAccountId)` — Resolves a bounded-lookup account for the active staff member's organization.
- `searchCustomersForStaffAction(query)` — Bounded manual lookup (min 2 chars, max 10 rows).
- `recordVisitAction(input)` — Executes atomic, idempotent visit & stamp credit via `record_loyalty_visit`.
- `redeemRewardAction(input)` — Executes atomic, single-use reward redemption via `redeem_loyalty_reward`.
- `reissueCustomerCardAction(loyaltyAccountId)` — Counter recovery tool that revokes prior web cards and issues a fresh opaque personal link.

### Admin Actions (`src/actions/admin.ts`)
All verify `requirePlatformAdmin()`:
- `adminSetOrganizationStatusAction(organizationId, status)` — Activates or suspends a merchant organization.
- `adminUpdateSubscriptionAction(input)` — Updates subscription status (`TRIAL`, `ACTIVE`, `EXPIRED`, `SUSPENDED`), plan code, and period window.
- `adminToggleTemplateActiveAction(templateId, isActive)` — Controls system template availability.

---

## 3. PostgreSQL Transactional RPCs (`supabase/migrations/0002_rls_and_rpcs.sql`)

| RPC Name | Security | Purpose |
| --- | --- | --- |
| `create_merchant_organization` | Authenticated | Atomic org + default branch + owner membership + 14-day trial creation |
| `publish_loyalty_program` | Owner only | Validates config, detects rule changes for versioning, creates `join_links` |
| `set_program_status` | Owner only | Toggles `PUBLISHED` / `PAUSED` / `ARCHIVED` and updates `join_links.is_active` |
| `get_public_join_program` | Public safe read | Returns public branding, design, offer rules, and enrollment availability |
| `enroll_customer_with_card` | Server-validated | Creates customer, consents, loyalty account, digital card, and optional welcome stamp |
| `get_customer_card_by_access_digest` | Token-digest auth | Fetches card balances, available rewards, and history (even after trial expiry) |
| `resolve_loyalty_card_for_staff` | Staff / Owner | Resolves QR scan digest strictly inside caller's organization |
| `search_customers_for_staff` | Staff / Owner | Bounded (10 rows) customer search scoped to caller's organization |
| `record_loyalty_visit` | Staff / Owner | Row-locks account, enforces idempotency & subscription, awards stamps, resets completed cycles, issues rewards |
| `redeem_loyalty_reward` | Staff / Owner | Row-locks reward & account, enforces idempotency & single redemption without re-deducting stamps |
| `reissue_digital_card` | Staff / Owner | Revokes prior web cards and issues a fresh card credential |
| `anonymize_customer` | Owner only | Scrubs customer PII while preserving aggregate ledger math |
| `accept_staff_invitation` | Authenticated | Validates token digest, expiration, and email match to grant `STAFF` membership |
| `admin_get_platform_stats` | Platform Admin | Returns non-PII platform aggregates with audit log |
| `admin_update_subscription` | Platform Admin | Updates organization subscription lifecycle with audit log |
| `admin_set_organization_status` | Platform Admin | Activates/suspends merchant organization with audit log |
