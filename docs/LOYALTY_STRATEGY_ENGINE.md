# RECALL — Loyalty Strategy & Reward Economics Engine

## 1. Purpose
Help merchants design financially sustainable, visit-based loyalty programs that encourage repeat visits without eroding unit margins—using deterministic business rules, simple Egyptian Arabic guidance, and transparent simulation math (zero AI or external API dependencies).

---

## 2. Business Questionnaire ([strategy-questionnaire.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/loyalty/strategy-questionnaire.tsx))
Collects 7 optional/editable inputs with simple Egyptian Arabic explanations:
1. Business category (`coffee_shop`, `restaurant`, `bakery`, `barbershop`, `beauty_salon`, `car_wash`, `clothing_store`, `shoe_store`, `perfume_store`, `gym`, `retail_store`, `other`).
2. Primary business objective (`increase_repeat_visits`, `encourage_retention`, `increase_frequency`, `reward_loyal_customers`).
3. Average customer bill in EGP *(skippable)*.
4. Contribution margin before loyalty rewards in % *(skippable)*.
5. Expected customer revisit interval in days.
6. Estimated reward fulfillment cost in EGP *(skippable)*.
7. Current loyalty program (`none`, `paper_cards`, `manual_discounts`, `other_app`).

---

## 3. Deterministic Recommendation Engine ([strategy-engine.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/loyalty/strategy-engine.ts))
- **Category Baseline:** Selects a starting template, reward example, and visit threshold from [activation-guidance.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/loyalty/activation-guidance.ts).
- **Revisit Cadence Rule:** High-frequency businesses (`≤ 5 days`) clamp to `5–7` visits; low-frequency businesses (`≥ 25 days`) clamp to `3–4` visits so customers reach rewards within a realistic horizon.
- **Objective Rule:** `increase_frequency` reduces threshold by 1 (min 4); `reward_loyal_customers` increases threshold by 1 (max 8).
- **Margin Guardrail:** When financial inputs are provided, ensures reward cost per visit does not exceed 40% of contribution per visit (`minSafeVisits = ceil(rewardCost / (contributionPerVisit * 0.4))`, capped at 12).
- **Non-Overriding:** All recommendations are editable starting suggestions and never override existing loyalty transaction rules or introduce unsupported points-based programs.

---

## 4. Reward Economics Formulas ([roi.ts](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/lib/analytics/roi.ts))

$$\text{Contribution per Purchase} = \text{Avg Bill} \times \frac{\text{Margin \%}}{100}$$

$$\text{Expected Incremental Reward Cost} = \frac{\text{Reward Cost}}{\text{Required Visits}}$$

$$\text{Net Contribution per Additional Purchase} = \text{Contribution per Purchase} - \text{Effective Reward Cost}$$

$$\text{Break-Even Additional Purchases} = \left\lceil \frac{300\text{ EGP}}{\text{Net Contribution per Additional Purchase}} \right\rceil \quad (\text{when } > 0)$$

$$\text{Estimated Monthly Contribution} = (\text{Assumed Additional Purchases} \times \text{Net Contribution}) - 300\text{ EGP}$$

- **Cannibalization Adjustment:** Optional `baselineReturnSharePct` (`0–90%`) accounts for rewards issued to customers who would have returned anyway.
- **Safety Guards:** Skipped/incomplete inputs return `hasCompleteFinancialInputs: false` with a neutral prompt; zero or negative net contribution sets `isNegativeContribution: true`, returns `breakEvenAdditionalPurchases: null`, and displays a clear warning.

---

## 5. Card Builder Integration & Customer Protection
- Integrated into [card-studio.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/components/studio/card-studio.tsx) via the **"Strategy Guide & ROI Simulator"** modal, and displayed on [page.tsx](file:///c:/Users/moham/OneDrive/Desktop/loyalty%20project/src/app/merchant/(owner)/page.tsx).
- Applying a recommendation updates the editable draft in Card Studio; publishing continues to use `publish_loyalty_program` versioning so existing customers keep their progress and earned rewards.
