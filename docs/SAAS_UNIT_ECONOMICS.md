# RECALL — SaaS Unit Economics & Profitability Model

> **Disclaimer:** Variable cost assumptions below (60 / 100 / 250 EGP) and revenue scenarios are **hypothetical simulations** for pricing validation, not guaranteed forecasts. Replace with measured Supabase/Vercel/labor actuals as pilot data accumulates.

---

## 1. Per-Merchant Unit Economics Model (EGP / Month)

| Plan | Monthly Price | Variable Cost Assumption | Contribution Margin (EGP) | Contribution Margin (%) | Target (>=70%) | Cost Drivers Included |
| --- | --- | --- | --- | --- | --- | --- |
| **Starter** | 300 EGP | 60 EGP | 240 EGP | **80.0%** | Met | Infra/DB share (~15 EGP), InstaPay verification & admin (~15 EGP), light onboarding/support (~30 EGP) |
| **Growth** | 500 EGP | 100 EGP | 400 EGP | **80.0%** | Met | Infra/analytics queries (~25 EGP), payment admin (~15 EGP), periodic CS check-in (~60 EGP) |
| **Partner** | 900 EGP | 250 EGP | 650 EGP | **72.2%** | Met | Infra (~25 EGP), payment admin (~15 EGP), 30-min strategy session + monthly review + priority support (~210 EGP) |

- **Fixed Monthly Operating Costs (Initial Lean Stack):** Supabase Free/Pro (~0–1,250 EGP) + Vercel Hobby/Pro (~0–1,000 EGP) + Zero paid marketing (0 EGP). Assuming **2,250 EGP/mo** fixed baseline once on paid infra tiers:
  - **Break-Even Merchant Count (Conservative Mix, Blended CM = 274.5 EGP):** `ceil(2,250 / 274.5) = 9 merchants`.

---

## 2. Revenue & Profit Scenarios (Conservative / Balanced / Growth-Oriented)

- **Conservative Mix (80% Starter / 15% Growth / 5% Partner):** ARPU = `360 EGP`, Blended Variable Cost = `75.5 EGP`, Blended CM = `284.5 EGP (79.0%)`.
- **Balanced Mix (60% Starter / 30% Growth / 10% Partner):** ARPU = `420 EGP`, Blended Variable Cost = `91.0 EGP`, Blended CM = `329.0 EGP (78.3%)`.
- **Growth-Oriented Mix (40% Starter / 45% Growth / 15% Partner):** ARPU = `480 EGP`, Blended Variable Cost = `106.5 EGP`, Blended CM = `373.5 EGP (77.8%)`.

| Merchants | Conservative MRR / ARR | Balanced MRR / ARR | Growth-Oriented MRR / ARR | Balanced Contribution (pre-fixed) | Est. Weekly Support Hours (~18 min/merchant avg) |
| --- | --- | --- | --- | --- | --- |
| **10** | 3,600 / 43,200 | 4,200 / 50,400 | 4,800 / 57,600 | 3,290 EGP | ~3.0 hrs/wk (Founder solo) |
| **25** | 9,000 / 108,000 | 10,500 / 126,000 | 12,000 / 144,000 | 8,225 EGP | ~7.5 hrs/wk (Founder) |
| **50** | 18,000 / 216,000 | 21,000 / 252,000 | 24,000 / 288,000 | 16,450 EGP | ~15.0 hrs/wk (Founder + PT CS) |
| **100** | 36,000 / 432,000 | 42,000 / 504,000 | 48,000 / 576,000 | 32,900 EGP | ~30.0 hrs/wk (1 FTE CS) |
| **250** | 90,000 / 1.08M | 105,000 / 1.26M | 120,000 / 1.44M | 82,250 EGP | ~75.0 hrs/wk (2 FTE CS) |
| **500** | 180,000 / 2.16M | 210,000 / 2.52M | 240,000 / 2.88M | 164,500 EGP | ~150 hrs/wk (4 FTE CS) |
| **1,000** | 360,000 / 4.32M | 420,000 / 5.04M | 480,000 / 5.76M | 329,000 EGP | ~300 hrs/wk (8 FTE CS) |
