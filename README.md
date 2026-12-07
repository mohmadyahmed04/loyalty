# RECALL SaaS — Digital Loyalty Platform

Multi-tenant B2B digital loyalty SaaS platform for Egyptian merchants (**Starter Plan: 300 EGP/month** via **InstaPay `01122380962`**), built with **Next.js 16**, **Supabase PostgreSQL (RLS + Security Definer RPCs)**, and a **Python FastAPI** automation service for **Meta WhatsApp Cloud API** HITL payment verification.

## Architecture Highlights

- **4 Isolated Environments**:
  - **Public** (`/`): Landing, `/pricing`, `/templates`, `/subscribe`, `/apply/[id]`, `/merchant-invite/[token]`, `/login`.
  - **Merchant Portal** (`/merchant/*`): Dashboard, card studio, loyalty programs, customers, visits, rewards, subscription renewal, and staff QR scanner (`/merchant/scanner`).
  - **Customer Portal** (`/join/[slug]`, `/card/[token]`, `/card/recover`): Mobile-first Egyptian Arabic digital loyalty card with permanent QR, `HttpOnly` persistent customer sessions, and PIN / staff-code recovery.
  - **Super Admin** (`/admin/*`): Payment verification queue, merchant applications, organizations, programs, privacy-masked customers, subscriptions, plans, real-DB analytics, audit logs, system health, and InstaPay settings.
- **Python Automation Service (`automation-service/`)**:
  - Receives HMAC-signed payment/lifecycle events from Next.js.
  - Dispatches interactive WhatsApp approval requests via the official Meta Cloud API.
  - Validates `X-Hub-Signature-256`, enforces `ADMIN_WHATSAPP_ID`, rejects plain-text approvals, prevents replay via `whatsapp_inbound_events`, and executes single-use `payment_approval_tokens`.

## Documentation

- Full architecture, ERD, state machines, security controls, and API reference: [docs/ARCHITECTURE_AND_SPEC.md](docs/ARCHITECTURE_AND_SPEC.md)

## Local Development

### 1. Next.js Application

```bash
cp .env.example .env
npm install
npm run dev
```

Run checks:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

### 2. Python FastAPI Automation Service

```bash
cd automation-service
cp .env.example .env
python -m venv .venv
.venv\Scripts\activate  # or source .venv/bin/activate
pip install -r requirements.txt
pytest tests -v
uvicorn app.main:app --host 0.0.0.0 --port 8001
```

## Database Migrations

SQL migrations live in `supabase/migrations/`:
- `0001_initial_schema.sql`
- `0002_rls_and_rpcs.sql`
- `0003_seed_templates.sql`
- `0004_persistent_cards_visits_recovery.sql`
- `0005_saas_billing_rbac_upgrade.sql`
- `0006_whatsapp_python_automation_and_fraud.sql`
