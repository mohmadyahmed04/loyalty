# Recall — Final MVP QA & Acceptance Report

**Date:** 2026-12-11  
**Branch:** `stabilization/mvp-recovery` (`c09e12e`)  
**Statuses Used:** `PASS` | `FAIL` | `BLOCKED` | `NOT EXECUTED` | `NOT APPLICABLE`

---

## 1. Automated & Static Verification Summary

| Check | Status | Environment | Evidence |
|---|---|---|---|
| TypeScript (`npx tsc --noEmit`) | **PASS** | Local Windows Node | Exit code `0` |
| ESLint (`npm run lint`) | **PASS** | Local Windows Node | Exit code `0` (`0` errors, `7` pre-existing `@next/next/no-img-element` warnings) |
| Full Vitest Suite (`npm test`) | **PASS** | Local Node + PGlite | `18/18` test files passed, `72/72` tests passed (24.68s) |
| Production Build (`npm run build`) | **PASS** | Next.js 16.5.0 Turbopack | Compiled in `5.8s`, TypeScript `6.5s`, 28 static/dynamic routes built |
| Vercel Preview Build & Health (`dpl_7Rz8CKt4mtrDL9XgFNE1jjimMR8v`) | **PASS** | Vercel (`dub1`) | `READY`, `/api/health`, `/`, `/pricing` returned `200`, `x-vercel-id: iad1::dub1::...` |

---

## 2. Core Business Flows & Security Matrix (Section 29 & 30)

| # | Scenario | Expected Result | Actual Result & Evidence | Test Environment | Status |
|---|---|---|---|---|---|
| 1 | Merchant Registration, Login & Account-First Lifecycle | Unpaid lock -> payment request -> admin approval -> active | Full lifecycle verified end-to-end (`tests/e2e-account-first-lifecycle.test.ts` + `tests/mvp-consolidation-e2e.test.ts`) | PGlite + Vitest | **PASS** |
| 2 | Card Builder & Program Publication | Validates rules, creates immutable `program_versions` snapshot, creates `join_links` | Verified in `tests/db-loyalty-engine.test.ts` & `tests/db-stabilization-0019.test.ts` | PGlite + Vitest | **PASS** |
| 3 | Smart QR Studio — Templates, Preview & Single Source Specs | 6 templates, 7 format specs, responsive SVG without clipping, no raw `discount %15` | Verified in `tests/smart-qr-studio.test.ts` (7/7 passed) and code audit of `smart-qr-engine.ts` & `smart-qr-studio.tsx` | Vitest + Source Audit | **PASS** |
| 4 | QR Decoding Validation (`@zxing/library`) | Rendered QR matrix & composite decode exactly match enrollment URL | Decoded exact URL `https://loyalty-project-delta.vercel.app/join/shop-n198?src=counter` via `decodeQrFromRgbaBufferAsync` in `tests/smart-qr-studio.test.ts` | Vitest | **PASS** |
| 5 | QR Poster PNG / SVG Export & Isolated Print (Code & Spec) | PNG magic bytes, valid dimensions, `downloadOrShareBlob` exported, `#recall-print-portal` CSS isolation | Verified `FORMAT_DIMENSIONS`, PNG signature check, `downloadOrShareBlob`, and `@media print` isolation in `poster-renderer.ts` & `globals.css`; interactive authenticated click in live browser awaiting merchant login | Code + Unit Tests (Live authenticated click **NOT EXECUTED**) | **PASS** *(unit/spec)* / **NOT EXECUTED** *(live auth UI)* |
| 6 | Customer Enrollment via QR (`/join/[slug]` + `/api/public/enroll`) | Egyptian phone normalization, welcome stamp only on `VISITS`, idempotency, anti-enumeration | 6/6 tests passed in `tests/enrollment-p0-fix.test.ts`; live DB `0018` signature verified in production Supabase | PGlite + Vitest + Prod SQL check | **PASS** |
| 7 | Customer Card Persistence & PWA Manifest | Card-scoped `start_url` & `scope`, zero PII in manifest, `Cache-Control: no-store, private`, `/my-card` & `/card/recover` isolated from merchant nav | `tests/pwa-card-persistence.test.ts` (3/3 passed) + Headless Chromium verified `/my-card` & `/card/recover` have `0` merchant nav elements and `0px` overflow at `390x844` | Vitest + Headless Browser (`127.0.0.1:3100`) | **PASS** |
| 8 | Cashier Scanner — Visits, Points, Redemption & Idempotency | Atomic balance updates, floor points math, duplicate visit/redemption prevention | Verified in `tests/db-loyalty-engine.test.ts`, `tests/mvp-consolidation-e2e.test.ts`, and `tests/db-stabilization-0019.test.ts` | PGlite + Vitest | **PASS** |
| 9 | Multi-Tenant Isolation & `0019` Security Hardening | Two isolated merchants cannot read/mutate each other's data; `anon` blocked from `admin_*` & staff RPCs | Verified in `tests/db-stabilization-0019.test.ts` (2/2 passed) & `tests/security-and-schemas.test.ts` (13/13 passed) | PGlite + Vitest | **PASS** |
| 10 | Super Admin Operations (Payments, Plans, Renewals, CS) | Payment approval/rejection, plan visibility, renewals, CS tasks (`cs_tasks`) | Verified in `tests/manual-admin-mvp.test.ts`, `tests/pricing-monetization-qa.test.ts`, `tests/renewal-winback-revenue.test.ts`, `tests/customer-success-center.test.ts` | PGlite + Vitest | **PASS** |
| 11 | Responsive UI & Client Navigation (`320px`–`1440px`, RTL) | `0px` horizontal overflow, `dir="rtl"`, client-side `_rsc` transitions, no `discount %15` leaks | Verified in headless browser across `/`, `/pricing`, `/login`, `/demo`, `/my-card`, `/card/recover` at `320x700` (`minX=0, maxRight=305, horizScrollDelta=0`), `390x844`, `768x1024`, `1440x900` with `0` console errors | Headless Chromium (`127.0.0.1:3100`) | **PASS** |
| 12 | Physical Device Compatibility (iPhone Safari, Android Chrome, In-App Browser, Physical Printer) | Native share sheet/download, Add-to-Home-Screen reopen, physical paper QR scan | No physical iPhone, Android device, or printer attached to workspace | Physical Hardware | **NOT EXECUTED** |

---

## 3. Disclosed Limitations

1. Authenticated live-browser walk-through of the 20-step Founder Acceptance Scenario (creating a live test merchant inside production Supabase and scanning with a real phone camera) was **NOT EXECUTED** to respect the strict guardrail against polluting live merchant data or mutating production before approval.
2. Physical iOS Safari / Android Chrome / physical thermal & A4 printing remain **NOT EXECUTED** and must be verified by the founder on real devices after preview/production rollout.
