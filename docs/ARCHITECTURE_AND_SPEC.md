# RECALL SaaS — Final MVP Architecture & Technical Specification

## 1. Platform Overview & Strict MVP Scope

**RECALL** is a multi-tenant B2B digital loyalty card SaaS built for Egyptian businesses (starting with the **Starter** plan: **300 EGP / 1 calendar month**, max **1 loyalty program**, unlimited customer memberships under that program, paid via **InstaPay** to `01122380962`).

Customers join in seconds from a mobile browser via the merchant's Program QR code—no mobile app install, Apple Wallet, or Google Wallet required.

### Scope Boundaries Implemented
- **Included**: Public website, payment-gated merchant onboarding, InstaPay receipt upload & fraud signals, Python FastAPI + official Meta WhatsApp Cloud API HITL payment approval, subscription lifecycle & enforcement, merchant portal (`/merchant/*`), loyalty card studio, dual QR architecture, staff scanner (`/merchant/scanner`), reward redemption, customer portal (`/join/*`, `/card/*`), Super Admin portal (`/admin/*`), multi-tenant PostgreSQL RLS, and immutable audit logs.
- **Excluded (by design)**: n8n, AI/Gemini receipt analysis, Apple/Google Wallet passes, geofencing, automated marketing blasts, Redis/Celery, and unofficial InstaPay/WhatsApp APIs.

---

## 2. Four Isolated Application Environments

| Environment | Routes | Auth & Access Rule |
| :--- | :--- | :--- |
| **Public Website** | `/`, `/pricing`, `/templates`, `/subscribe`, `/apply`, `/apply/[id]`, `/payment`, `/application/status`, `/merchant-invite/[token]`, `/login`, `/signup` | Public (`anon`). `/signup` and `/onboarding` no longer allow free self-serve org creation. |
| **Merchant Portal** | `/merchant`, `/merchant/dashboard`, `/merchant/program`, `/merchant/cards`, `/merchant/cards/new`, `/merchant/cards/[id]/editor`, `/merchant/card-designer`, `/merchant/customers`, `/merchant/customers/[id]`, `/merchant/visits`, `/merchant/rewards`, `/merchant/analytics`, `/merchant/staff`, `/merchant/settings`, `/merchant/subscription`, `/merchant/scanner`, `/merchant/scanner/history` | Authenticated org member (`OWNER` or `STAFF`). `STAFF` is restricted to `/merchant/scanner*`. Expired/suspended merchants keep read-only access + `/merchant/subscription` renewal. |
| **Customer Portal** | `/join/[slug]`, `/card/[token]`, `/card/recover` | Public + verified opaque `digital_card_access_tokens` + `HttpOnly` `customer_sessions` cookie. Never redirects to merchant/admin routes. |
| **Super Admin Console** | `/admin`, `/admin/dashboard`, `/admin/payments`, `/admin/applications`, `/admin/merchants`, `/admin/organizations`, `/admin/programs`, `/admin/customers`, `/admin/subscriptions`, `/admin/plans`, `/admin/analytics`, `/admin/audit-logs`, `/admin/system-health`, `/admin/templates`, `/admin/settings` | Authenticated user with `profiles.platform_role = 'PLATFORM_ADMIN'`. |

---

## 3. Dual QR Code & Customer Session Lifecycle

### Root Cause Fixed
Previously, scanning the merchant Program QR a second time without an active session fell back to an unverified phone-recovery message while SMS verification was disabled. Now:
1. **Type A — Program QR Code** (`/join/[slug]`): Public enrollment & returning-customer entry point.
   - Checks `ls_cs_<slug>` `HttpOnly` signed session cookie via `resolve_customer_session_for_program`.
   - If valid, redirects directly to `/card/[token]` without creating duplicate memberships.
   - If not in session, shows new-customer registration (optional 4–6 digit PIN) and secure PIN/staff-code recovery (`/card/recover`). Never exposes a card from a phone number alone.
2. **Type B — Personal Customer Membership QR**: Opaque HMAC-signed payload (`ls1.<card_code>.<sig>`), hashed as `scan_token_digest` on `digital_cards`.
   - Separate from private `access_token_digest` used in `/card/[token]` URLs.
   - Scanned exclusively by authenticated merchant staff (`resolve_loyalty_card_for_staff`) to record visits (`record_loyalty_visit`) or redeem rewards (`redeem_loyalty_reward`).
   - Rotating or revoking a lost card link rotates `digital_card_access_tokens` without changing `card_code` or `scan_token_digest`—keeping the physical/saved QR permanent.

---

## 4. Database Architecture (`supabase/migrations/0001..0006`)

```mermaid
erDiagram
    plans ||--o{ subscriptions : governs
    organizations ||--|| subscriptions : has
    organizations ||--o{ organization_memberships : has
    organizations ||--o{ loyalty_programs : owns
    loyalty_programs ||--o{ program_versions : versions
    loyalty_programs ||--o{ loyalty_accounts : tracks
    customers ||--o{ loyalty_accounts : holds
    loyalty_accounts ||--|| digital_cards : issues
    digital_cards ||--o{ digital_card_access_tokens : authorizes
    loyalty_accounts ||--o{ visits : records
    loyalty_accounts ||--o{ rewards : grants
    merchant_applications ||--o{ payment_requests : submits
    payment_requests ||--o| payments : confirms
    payment_requests ||--o{ payment_approval_tokens : secures
    payment_requests ||--o{ notification_jobs : queues
    merchant_applications ||--o{ merchant_invitations : issues
```

### Key Integrity & Security Guarantees
- **Tenant Isolation (RLS)**: All merchant tables (`organizations`, `branches`, `loyalty_programs`, `customers`, `loyalty_accounts`, `visits`, `rewards`, `payments`, `subscriptions`) enforce `is_org_member(organization_id)`.
- **Append-Only Ledger & Visits**: Triggers block `UPDATE`/`DELETE` on `visits`, `loyalty_ledger`, and `loyalty_events`.
- **Plan Limit Concurrency Protection**: Trigger `enforce_program_plan_limits` locks the parent `organizations` row (`FOR UPDATE`) and checks `plans.max_loyalty_programs` (1 for `starter`), preventing race conditions on concurrent requests.
- **Duplicate Fraud Checks**:
  - `evidence_sha256` checked on `payment_requests` (`duplicate_evidence_warning`).
  - `transaction_reference_normalized` checked against `payment_requests` (`duplicate_reference_warning`) and enforced `UNIQUE` across confirmed `payments` (`uq_payments_verified_tx_ref` and `verified_bank_transaction_id`).
- **Early Renewal Preservation**: `admin_approve_payment_request` and `automation_process_whatsapp_decision` extend `current_period_ends_at` from `GREATEST(current_period_ends_at, now()) + make_interval(months => billing_period_months)`.

---

## 5. Python FastAPI Automation Service & Official Meta WhatsApp HITL

Located in `automation-service/`:
- **Internal Dispatch (`POST /internal/events/payment-submitted`)**: Authenticated via HMAC-SHA256 (`X-Internal-Timestamp`, `X-Internal-Signature` using `INTERNAL_SERVICE_SECRET` with 300s skew check).
- **Durable Queue (`notification_jobs`)**: Stores WhatsApp jobs with exponential backoff retry (`app/jobs/retry.py`, `app/jobs/worker.py`). Failures never auto-approve payments.
- **Interactive WhatsApp Approval**: Sends interactive quick-reply buttons (`APPROVE:<raw_token>`, `REJECT:<raw_token>`, `REVIEW_LATER:<raw_token>`). Only `sha256(raw_token)` is stored in `payment_approval_tokens` with a 24h TTL and single-use consumption (`used_at`).
- **Webhook Verification (`GET/POST /webhooks/whatsapp`)**:
  - `GET`: Validates `hub.verify_token` (`WHATSAPP_VERIFY_TOKEN`).
  - `POST`: Validates `X-Hub-Signature-256` (`WHATSAPP_APP_SECRET`), restricts sender to `ADMIN_WHATSAPP_ID`, rejects plain text messages (such as raw `"تم"`), and blocks message replays via `whatsapp_inbound_events (message_id UNIQUE)`.

---

## 6. Deployment & Pending Operational Steps

1. **Apply Database Migrations (`0004`, `0005`, `0006`) to Supabase**:
   Run `0004_persistent_cards_visits_recovery.sql`, `0005_saas_billing_rbac_upgrade.sql`, and `0006_whatsapp_python_automation_and_fraud.sql` in order against the target Supabase PostgreSQL instance (`nrirqhxjjrcihrydxxkv`).
2. **Deploy Python FastAPI Service**:
   Build `automation-service/Dockerfile`, configure `.env` (`DATABASE_URL`, `INTERNAL_SERVICE_SECRET`, `WHATSAPP_*`, `ADMIN_WHATSAPP_ID=201122380962`), and set `AUTOMATION_SERVICE_URL` + `INTERNAL_SERVICE_SECRET` in Vercel environment variables.
3. **Configure Meta WhatsApp Cloud API Webhook**:
   Point Meta webhook callback to `<AUTOMATION_SERVICE_URL>/webhooks/whatsapp` with `WHATSAPP_VERIFY_TOKEN` and subscribe to `messages`.
