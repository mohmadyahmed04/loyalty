# Recall — Performance Before & After Report

**Date:** 2026-12-11  
**Baseline Commit:** `cd9ac82` / `d33bc55`  
**Release Candidate Commit:** `c09e12e` (`stabilization/mvp-recovery`)

---

## 1. Test Conditions & Environments

- **Live Production Baseline (`cd9ac82`)**: Measured via PowerShell `Invoke-WebRequest` (5 sequential requests per URL from Cairo to `https://loyalty-project-delta.vercel.app`, Serverless Region `iad1` → Supabase `eu-west-1`).
- **Local Production Server Before vs After**: Identical Next.js `next start -p 3100` on Windows host against remote Supabase `nrirqhxjjrcihrydxxkv` (`eu-west-1`), 5 sequential runs per route (`Invoke-WebRequest -MaximumRedirection 0`).
- **Vercel Preview Verification (`c09e12e`)**: Deployment `dpl_7Rz8CKt4mtrDL9XgFNE1jjimMR8v` (`https://recall-roarcq9k5-mohmadyahmed04s-projects.vercel.app`), verified `x-vercel-id: iad1::dub1::...` (functions now co-located in **`dub1`**, Dublin).

---

## 2. Measured Route Latency (Before vs After)

### A. Local Production Build (`next start -p 3100`, 5 comparable runs per route)

| Route | Baseline Runs (ms) | Baseline Median | After Runs (ms) | After Median | Change |
|---|---:|---:|---:|---:|---:|
| `/api/health` | `21, 15, 16, 16, 18` | **16 ms** | `265, 18, 18, 21, 19` | **19 ms** | ~0 ms (warm) |
| `/` (Landing) | `1760, 665, 334, 1267, 509` | **665 ms** (max 1760) | `986, 325, 311, 316, 294` | **316 ms** (max 986) | **-52.5%** |
| `/pricing` | `574, 704, 668, 445, 650` | **650 ms** (max 704) | `303, 215, 233, 323, 198` | **233 ms** (max 323) | **-64.2%** |
| `/login` | `77, 36, 43, 44, 48` | **44 ms** | `79, 49, 47, 46, 50` | **49 ms** | ~0 ms |
| `/my-card` | `57, 47, 41, 44, 40` | **44 ms** | `51, 48, 50, 43, 51` | **50 ms** | ~0 ms |
| `/card/recover` | `330, 447, 395, 239, 261` | **330 ms** (max 447) | `187, 157, 258, 213, 179` | **187 ms** (max 258) | **-43.3%** |
| `/merchant` (unauth redirect) | `20, 16, 15, 20, 18` | **18 ms** | `30, 17, 17, 18, 17` | **17 ms** | -5.6% |

### B. Live Production Baseline (`cd9ac82`, `iad1` → `eu-west-1`, 5 runs)

| Production Route | Runs (ms) | Baseline Median | Max | Region Header |
|---|---:|---:|---:|---|
| `/api/health` | `664, 254, 247, 293, 310` | **293 ms** | 664 ms | `fra1::iad1::...` |
| `/` | `1292, 913, 1078, 900, 1331` | **1078 ms** | 1331 ms | `fra1::iad1::...` |
| `/pricing` | `591, 594, 640, 1076, 965` | **640 ms** | 1076 ms | `fra1::iad1::...` |
| `/login` | `624, 532, 312, 326, 298` | **326 ms** | 624 ms | `fra1::iad1::...` |

*Note: Multi-run production comparisons for `c09e12e` on `/` and `/pricing` are pending production deployment (`dub1`), though Preview `web_fetch_vercel_url` confirmed HTTP 200 execution in `dub1` on `/api/health`, `/`, and `/pricing`.*

---

## 3. JavaScript Bundle & Chunk Optimization

| Metric | Baseline (`cd9ac82`) | After (`c09e12e`) | Impact |
|---|---:|---:|---|
| Largest JS chunk (`@zxing/library`) | `442.1 KB` (`2jeccfvmx48eh.js`) | `442.4 KB` (`2piacx4tcd8-l.js`) | Isolated into lazy async chunk |
| References to ZXing chunk in `.next/server/app` initial manifests | Present via `schemas.ts` & `staff-scanner-client.tsx` | **0 references** | Non-QR routes (`/`, `/customers`, `/join`, `/merchant`) & initial `/merchant/scanner` load **0 KB** of ZXing until QR verification or camera scan starts |
| Unused packages removed | `react-hook-form`, `@hookform/resolvers`, `@radix-ui/react-label`, `@radix-ui/react-select` | Removed (`-15` packages in `node_modules`) | Cleaner dependency graph |
| `RoiSimulator` on Home & Analytics | Eagerly imported | Lazy-loaded (`RoiSimulatorLazy`, `ssr: false`) | Defers secondary ROI calculator JS behind primary KPIs |

---

## 4. Database Query & Request Count Reductions (By Code Inspection)

| Route / Flow | Before | After | Identified Bottleneck & Fix |
|---|---|---|---|
| **Public routes (`proxy.ts`)** (`/`, `/pricing`, `/join/*`, `/card/*`, `/card/recover`) | 1 `auth.getUser()` network call per request + 1 in `getAuthContext()` | **0 Auth calls** when no `sb-*` cookie is present; `getClaims()` first when cookie exists | `proxy.ts` previously invoked `supabase.auth.getUser()` unconditionally even for anonymous visitors. |
| **Merchant Home (`/merchant`)** | Full-table downloads (`customers`, `accounts`, `visits`, `rewards`) + failing `0012` RPC `sync_merchant_activation_milestones` | Parallel `{ count: "exact", head: true }` aggregates + 0 missing-RPC calls (in-memory milestone summary) | Eliminated 1 guaranteed-failing RPC round-trip + unbounded dataset download into Node.js. |
| **Customers CRM (`/merchant/customers`)** | `<form method="GET">` full-page reload + org-wide `visits`/`accounts`/`rewards`/`cards` fetch up to 1,000 rows | Client-side `CustomerFilterBar` (`router.push`) + SQL `.range()` 25-row pagination + `.in("customer_id", pageIds)` | Zero full-document reloads on filter/search; default view fetches only 25 rows + matching relations. |
| **Customer Detail (`/merchant/customers/[id]`)** | 3-stage sequential waterfall + `SELECT *` on `customers` | 2-stage parallel fetch + explicit column selection | Collapsed `account` + `rewards` + `customer` into Stage 1. |
| **Visits Ledger (`/merchant/visits`)** | 2-stage sequential fetch + `<form method="GET">` reload | 1 parallel stage (`branches`, `staffMembers`, `loyalty_ledger`) + `VisitsFilterBar` client navigation | Eliminated sequential waterfall & full-page reloads. |
| **Scanner (`/merchant/scanner`)** | Sequential `entitlements` then `branches` + static `@zxing/browser` | Parallel `Promise.all([entitlements, branches])` + dynamic `import("@zxing/browser")` on camera start | Faster initial scanner render + camera stream tracks explicitly stopped on unmount. |
| **Customer Card (`/card/[token]`)** | 2× `get_customer_card_by_access_digest` RPC calls (`generateMetadata` + page) | **1× RPC call** via `React.cache()` | Halved DB lookups per cold card launch. |

---

## 5. Remaining Infrastructure Limitations

1. **Authenticated Merchant Journey Timings in Production**: End-to-end 5-run browser traces for authenticated merchant transitions (`/merchant` → `/customers` → `/scanner` → `/analytics` → `/more` → `/qr-studio` → `/subscription`) require logging into an isolated merchant account on the `dub1` deployment after production release (skipped here to avoid polluting live merchant analytics).
2. **Symmetric vs Asymmetric JWT**: `getClaims()` falls back to `getUser()` if Supabase project uses HS256 symmetric signing or needs session verification, preserving security while still eliminating unauthenticated public-route Auth calls.
