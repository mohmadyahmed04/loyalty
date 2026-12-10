# RECALL — Customer Database & CRM Architecture

## 1. Existing System Reuse & Discovery Summary
Recall's CRM reuses the existing PostgreSQL multi-tenant schema (`0001_initial_schema.sql`, `0002_rls_and_rpcs.sql`, `0004_persistent_cards_visits_recovery.sql`) without duplicating tables or requiring unapproved production migrations:

- **Customer Identity & Anti-Duplicate Membership:** `public.customers` enforces `UNIQUE (organization_id, phone_e164) WHERE status <> 'ANONYMIZED' AND deleted_at IS NULL`, and `public.loyalty_accounts` enforces `UNIQUE (organization_id, customer_id, program_id)`. Re-enrollment with an existing phone returns `VERIFICATION_REQUIRED` without revealing existence or issuing access to an unverified phone number.
- **Permanent Loyalty Card Identifier:** `public.digital_cards.card_code` and `scan_token_digest` remain permanent across token rotations (`digital_card_access_tokens`).
- **Privacy & Consent Separation:** `customers.privacy_consent_at`, `customers.marketing_consent`, `customers.phone_verified`, and `public.consent_records` (`PRIVACY` vs `MARKETING`) track enrollment consent, phone verification, and marketing opt-in separately. Marketing consent defaults to `false`.

---

## 2. CRM Capabilities Implemented
1. **Merchant Customer Database ([/merchant/customers](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/customers/page.tsx)):**
   - Displays Customer Name, Masked Phone, Registration Date, First Visit, Last Visit, Total Qualifying Visits, Loyalty Progress (`current_stamps / required_stamps`), Available & Redeemed Rewards, Deterministic Segment, and Marketing Consent Status.
   - Supports search by name or phone, segment & consent filters, sorting (`created_desc`, `visits_desc`, `last_visit_desc`), and pagination (25/page).
2. **Deterministic Segmentation ([segmentation.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/crm/segmentation.ts)):**
   - Classifies customers into `REWARD_READY`, `APPROACHING_REWARD`, `LOYAL`, `RETURNING`, `NEW`, `POTENTIALLY_INACTIVE` (using `max(21, expectedVisitCycleDays * 2)` days), and `INSUFFICIENT_DATA`.
3. **Individual Customer Profile & Privacy Controls ([customers/[id]/page.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/customers/[id]/page.tsx), [customer-detail-actions.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/dashboard/customer-detail-actions.tsx)):**
   - Displays `phone_verified`, `marketing_consent`, visit history, rewards, and ledger.
   - Supports marketing consent withdrawal (`updateCustomerPrivacyAndCorrectionAction` logging to `consent_records` and `audit_logs`), data correction, and PII anonymization (`anonymize_customer`).
4. **Arabic-Compatible Tenant-Scoped CSV Export ([/api/merchant/customers/export](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/api/merchant/customers/export/route.ts)):**
   - Owner-only (`role === 'OWNER'`), requires active subscription (`isSubscriptionActiveOrTrial`), prepends UTF-8 BOM (`\uFEFF`) for Arabic Excel compatibility, neutralizes CSV formula injection, and logs `MERCHANT_EXPORTED_CUSTOMERS_CSV` to `audit_logs`.
   - Cashier (`STAFF`) accounts are denied access (`403`) to `/merchant/customers` and `/api/merchant/customers/export`.
