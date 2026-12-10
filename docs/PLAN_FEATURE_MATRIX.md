# RECALL — Plan Feature Availability & Audit Matrix

> **Audit Rule:** Only features classified as `IMPLEMENTED AND VERIFIED` may be advertised as live on `/pricing`. Future plans (`growth`, `partner`) remain in `DRAFT` until approved and gated.

| Capability | Classification | Codebase Evidence | Target Plan |
| --- | --- | --- | --- |
| Free account creation & card preview | **IMPLEMENTED AND VERIFIED** | `/api/public/merchant-register`, `/merchant/onboarding`, `CardStudio` | Free Pre-Pay |
| 1 loyalty program + templates + branding | **IMPLEMENTED AND VERIFIED** | `plans.max_loyalty_programs = 1`, `SYSTEM_CARD_TEMPLATES` | Starter |
| Program QR + Cashier QR scanner + visits + rewards | **IMPLEMENTED AND VERIFIED** | `/join/[slug]`, `/merchant/scanner`, `record_loyalty_visit`, `redeem_loyalty_reward` | Starter |
| Customer database, search, profile, privacy/consent | **IMPLEMENTED AND VERIFIED** | `/merchant/customers`, `/merchant/customers/[id]`, `consent_records` | Starter |
| Authorized UTF-8 Arabic CSV export | **IMPLEMENTED AND VERIFIED** | `/api/merchant/customers/export` | Starter |
| Basic returning customer & visit summary | **IMPLEMENTED AND VERIFIED** | `/merchant` (`MerchantOverviewPage`) | Starter |
| **Recall Advisor** (Questionnaire, Strategy Rules, ROI Simulator) | **IMPLEMENTED AND VERIFIED** | `strategy-engine.ts`, `roi.ts`, `strategy-questionnaire.tsx`, `roi-simulator.tsx` | Growth *(currently ungated in MVP; gate in Phase 5)* |
| **Recall Insights** (13 metrics, Mature Cohorts, Action Center, Monthly Report) | **IMPLEMENTED AND VERIFIED** | `retention.ts`, `/merchant/analytics`, `retention-value-dashboard.tsx` | Growth *(currently ungated in MVP; gate in Phase 5)* |
| **Recall Partner** human consulting scheduling & SLA tracking | **PROPOSED** | Playbook/CS tools exist for Admin (`/admin/customer-success`), no merchant booking/SLA tracker yet | Partner *(Keep DRAFT)* |
| Plan-level feature gating (`growth` vs `starter`) | **MISSING** (Proposed in Phase 5) | `getMerchantEntitlements()` checks `ACTIVE` status, not feature-level plan flags | All Plans |
| Scheduled next-renewal plan change requests | **MISSING** (Proposed in Phase 7) | `payment_requests.purpose = 'PLAN_CHANGE'` exists in schema, UI/RPC flow needed | All Plans |
| Apple Wallet / Google Wallet passes | **OUTSIDE MVP SCOPE** | Stubs only in `wallet-adapters.ts` | Excluded |
| Automated WhatsApp/SMS marketing blasts | **OUTSIDE MVP SCOPE** | Excluded by business rules | Excluded |
