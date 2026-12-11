# Recall — UX, QR Rendering, Export & Application Performance Stabilization Report

**Date:** 2026-12-10  
**Scope:** Stabilization of Smart QR Studio, QR rendering & export, printing, Arabic reward localization, mobile application shell, and merchant navigation latency.

---

## 1. Root Causes Identified

1. **QR Overflow & Overlapping Elements:**
   - `buildBrandedQrSvg` emitted hardcoded pixel attributes `width="${viewBoxSize}" height="${viewBoxSize}"` (330–410px) while `smart-qr-studio.tsx` rendered it inside a `176px`/`192px` container without constraining child `<svg>` dimensions, causing the SVG to overflow its white container and overlap poster text/CTA.
2. **Broken Logo Inlining & Tainted Canvas Risk in SVG → Canvas Export:**
   - Embedding relative `/api/assets/...` URLs inside `<image href="...">` in an SVG blob prevents browsers from loading the image inside `new Image()` and risks tainting the `<canvas>`. Added `inlineImageAsDataUrl` to convert logos to `data:` URIs before embedding.
3. **Non-Functional / Unreliable Mobile Downloads:**
   - `handleDownloadRaster` used `canvas.toDataURL("image/png")` (memory-heavy on 2480×3508 A4 on mobile Safari) and called `a.click()` without appending `<a>` to `document.body`, revoking the `ObjectURL` synchronously on the next line (breaking Safari/iOS/Firefox).
   - Canvas export did not await `document.fonts.ready`, did not wrap multi-line Arabic text, did not set `ctx.direction = "rtl"`, and did not draw the merchant logo.
4. **Non-Functional Print:**
   - `window.print()` printed the entire merchant dashboard (controls, inputs, template cards, headers) instead of isolating the poster.
5. **QR Studio Mobile-First UX Order:**
   - Controls column appeared above the preview on mobile, forcing merchants to scroll through configuration fields before seeing their design.
6. **Mixed-Language Reward Copy (`discount %15`):**
   - `buildSmartQrCopy` interpolated raw `rewardTitle` strings verbatim (`"أكمل 4 زيارات مؤهلة واحصل على: discount %15."`).
7. **Excessive Merchant Navigation Latency:**
   - `src/app/merchant/(owner)/layout.tsx` executed `await runSubscriptionLifecycleSweepSafe()` on every single merchant route navigation.
   - `getAuthContext()` and `getMerchantEntitlements()` in `src/lib/auth/session.ts` were not wrapped in `React.cache()`, causing `supabase.auth.getUser()`, `profiles`, `organization_memberships`, `subscriptions`, and `loyalty_programs` queries to execute 2×–3× per navigation (layout + page).
   - `src/app/layout.tsx` preloaded all 6 Google Fonts on every route instead of only `Cairo` and `Plus Jakarta Sans`.
   - No `loading.tsx` skeletons existed under `src/app/merchant/(owner)/` or `src/app/merchant/scanner/`.

---

## 2. Files Modified / Created

- [smart-qr-engine.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/qr/smart-qr-engine.ts) — Added `formatLocalizedRewardText`, `QR_VISUAL_STYLES` (`كلاسيكي`, `ناعم`, `بسيط`, `أنيق`), `inlineImageAsDataUrl`, conservative center logo mask (`12%–18%`), and crisp finder corner radii.
- [poster-renderer.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/qr/poster-renderer.ts) — Added independent high-res PNG poster renderer (`1500×2100`, `2480×3508`, `1748×2480`, `1080×1080`, `1080×1920`, `1200×1200`), `document.fonts.ready` wait, RTL text wrapping, logo compositing, ZXing composite verification, `canvas.toBlob` download, iOS/in-app `navigator.share` + open-image fallback, and isolated `<iframe>` print workflow (`@page` sizing).
- [smart-qr-studio.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/studio/smart-qr-studio.tsx) — Rebuilt into mobile-first workflow (`دعوة العملاء` → format selector → responsive square-constrained `[&>svg]:w-full [&>svg]:h-full` preview → `تنزيل التصميم` & `طباعة التصميم` → share/copy → collapsible `تخصيص التصميم` → collapsed `إعدادات متقدمة`), with real ZXing scan verification states.
- [schemas.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/loyalty/schemas.ts) — Unified `buildHumanReadableOfferSummary` with `formatLocalizedRewardText`.
- [session.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/auth/session.ts) — Wrapped `getAuthContext` and `fetchMerchantEntitlementsCached` in `React.cache()`.
- [layout.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/layout.tsx) — Removed blocking `runSubscriptionLifecycleSweepSafe()` from every merchant navigation.
- [layout.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/layout.tsx) — Set `preload: false` on secondary card fonts (`Inter`, `DM_Sans`, `Playfair_Display`, `IBM_Plex_Sans_Arabic`).
- [dashboard-shell.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/dashboard/dashboard-shell.tsx) — Increased bottom padding (`pb-[calc(6.75rem+env(safe-area-inset-bottom))]`) and marked sidebar `.no-print`.
- [mobile-bottom-nav.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/dashboard/mobile-bottom-nav.tsx) — Added `prefetch={true}` on the 5 primary bottom nav links.
- [loading.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/loading.tsx) & [loading.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/scanner/loading.tsx) — Added instant skeleton loading screens.
- [smart-qr-studio.test.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/tests/smart-qr-studio.test.ts) — Added tests for Arabic/English reward normalization, 4 visual styles, and format export dimensions.

---

## 3. Verification & Test Matrix

| Check / Category | Result | Evidence / Scope |
|---|---|---|
| TypeScript (`npx tsc --noEmit`) | **PASS** | Exit code 0 |
| Next.js 16 Production Build (`npm run build`) | **PASS** | Compiled in 31.1s, TypeScript 14.0s, all 28 static/dynamic routes built |
| Full Automated Test Suite (`npm test`) | **PASS** | All Vitest suites (including `smart-qr-studio.test.ts` & `enrollment-p0-fix.test.ts`) |
| QR Matrix & ZXing Decoding | **PASS** | Verified in `smart-qr-studio.test.ts` (decodes exact enrollment URL) |
| Arabic Reward Localization (`discount %15` → `خصم 15%`) | **PASS** | Verified in `smart-qr-studio.test.ts` |
| Format Dimensions (`countertop`, `A4`, `A5`, `1080×1080`, `1080×1920`, `standalone`) | **PASS** | Verified in `smart-qr-studio.test.ts` |
| Live Real-Device iOS Safari / Android Chrome / Physical Printer | **NOT EXECUTED** | No physical devices or physical printer attached in workspace |
| Production Deployment & Migration `0018` | **NOT EXECUTED** | Held pending explicit user approval |

---

## 4. Remaining Limitations & Next Steps

1. **Physical Device & Printer Verification:** `NOT EXECUTED` in this environment; verify on iPhone Safari and Android Chrome after preview/production deployment.
2. **Production Release:** Ready for deployment once you approve:
   - Applying `supabase/migrations/0018_fix_enrollment_welcome_stamp_and_idempotency.sql` to production Supabase (`nrirqhxjjrcihrydxxkv`).
   - Deploying the release candidate to Vercel (`recall`).
