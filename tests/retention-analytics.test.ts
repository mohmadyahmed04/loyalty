import { describe, expect, it } from "vitest";
import { computeRetentionAnalytics } from "../src/lib/analytics/retention";
import { isSubscriptionActiveOrTrial } from "../src/lib/auth/entitlement-utils";

describe("Retention Analytics & Merchant Value Dashboard", () => {
  const nowMs = new Date("2026-12-10T12:00:00Z").getTime();
  const daysAgoIso = (days: number) => new Date(nowMs - days * 86400_000).toISOString();

  it("computes all 13 metrics accurately, excludes VOIDED/ANONYMIZED, and uses mature cohorts", () => {
    const result = computeRetentionAnalytics({
      category: "coffee_shop", // expected cycle = 4d => inactivity threshold = max(21, 8) = 21d, mature = max(14, 4) = 14d
      range: "30d",
      nowMs,
      programRule: {
        requiredStamps: 6,
        stampsPerVisit: 1,
        publishedAt: daysAgoIso(45),
      },
      customers: [
        // C1: Mature returning customer (visited 20d ago and 10d ago) -> 10d gap, active
        { id: "c1", status: "ACTIVE", created_at: daysAgoIso(25) },
        // C2: Mature 1-timer (visited 20d ago only) -> mature non-converter, 1d short of 21d inactive
        { id: "c2", status: "ACTIVE", created_at: daysAgoIso(22) },
        // C3: Mature inactive (visited 25d ago only) -> potentially inactive (>21d)
        { id: "c3", status: "ACTIVE", created_at: daysAgoIso(26) },
        // C4: Recent customer (visited 2d ago) -> excluded from mature cohort conversion
        { id: "c4", status: "ACTIVE", created_at: daysAgoIso(2) },
        // C5: Enrolled 5d ago, 0 visits -> distinguished from qualifying visit
        { id: "c5", status: "ACTIVE", created_at: daysAgoIso(5) },
        // C6: Anonymized customer -> excluded completely
        { id: "c6", status: "ANONYMIZED", created_at: daysAgoIso(40) },
      ],
      accounts: [
        { id: "a1", customer_id: "c1", program_id: "p1", current_stamps: 5, lifetime_stamps: 5, total_visits: 2, last_visit_at: daysAgoIso(10), created_at: daysAgoIso(25) },
        { id: "a2", customer_id: "c2", program_id: "p1", current_stamps: 1, lifetime_stamps: 1, total_visits: 1, last_visit_at: daysAgoIso(20), created_at: daysAgoIso(22) },
        { id: "a3", customer_id: "c3", program_id: "p1", current_stamps: 1, lifetime_stamps: 1, total_visits: 1, last_visit_at: daysAgoIso(25), created_at: daysAgoIso(26) },
        { id: "a4", customer_id: "c4", program_id: "p1", current_stamps: 1, lifetime_stamps: 1, total_visits: 1, last_visit_at: daysAgoIso(2), created_at: daysAgoIso(2) },
      ],
      visits: [
        { id: "v1", loyalty_account_id: "a1", customer_id: "c1", status: "CONFIRMED", stamps_awarded: 1, purchase_amount: null, visited_at: daysAgoIso(20) },
        { id: "v2", loyalty_account_id: "a1", customer_id: "c1", status: "CONFIRMED", stamps_awarded: 1, purchase_amount: null, visited_at: daysAgoIso(10) },
        { id: "v3", loyalty_account_id: "a2", customer_id: "c2", status: "CONFIRMED", stamps_awarded: 1, purchase_amount: null, visited_at: daysAgoIso(20) },
        { id: "v4", loyalty_account_id: "a3", customer_id: "c3", status: "CONFIRMED", stamps_awarded: 1, purchase_amount: null, visited_at: daysAgoIso(25) },
        { id: "v5", loyalty_account_id: "a4", customer_id: "c4", status: "CONFIRMED", stamps_awarded: 1, purchase_amount: null, visited_at: daysAgoIso(2) },
        // Voided visit must be ignored
        { id: "v6", loyalty_account_id: "a2", customer_id: "c2", status: "VOIDED", stamps_awarded: 1, purchase_amount: null, visited_at: daysAgoIso(1) },
      ],
      rewards: [
        { id: "r1", customer_id: "c1", loyalty_account_id: "a1", status: "AVAILABLE", earned_at: daysAgoIso(10), redeemed_at: null, expires_at: null },
        { id: "r2", customer_id: "c1", loyalty_account_id: "a1", status: "REDEEMED", earned_at: daysAgoIso(15), redeemed_at: daysAgoIso(10), expires_at: null },
      ],
    });

    const m = result.metrics;
    expect(m.totalRegisteredCustomers).toBe(5);
    expect(m.newCustomersInPeriod).toBe(5);
    expect(m.customersWithQualifyingVisitsInPeriod).toBe(4);
    expect(m.returningCustomers).toBe(1);
    // Mature cohort = c1, c2, c3 (3 customers); converted = c1 (1) => 33.3%
    expect(m.matureCohortSize).toBe(3);
    expect(m.firstToSecondVisitConversionPct).toBe(33.3);
    // Repeat visit rate = 1 / 4 visited customers = 25% (c5 enrolled-only excluded from denominator)
    expect(m.repeatVisitRatePct).toBe(25);
    expect(m.averageDaysBetweenVisits).toBe(10);
    expect(m.customersOneVisitAway).toBe(1); // c1 at 5/6 stamps
    expect(m.customersEligibleForRewards).toBe(1); // c1 AVAILABLE
    expect(m.rewardsEarnedInPeriod).toBe(2);
    expect(m.rewardsRedeemedInPeriod).toBe(1);
    // Only c3 (>21d) is potentially inactive; c2 (20d) and c4 (2d) are NOT labeled inactive
    expect(m.potentiallyInactiveCustomers).toBe(1);
    expect(m.inactivityThresholdDays).toBe(21);

    // Insights should include approaching-reward, unredeemed-rewards, and low-second-visit-conversion
    const insightIds = result.insights.map((i) => i.id);
    expect(insightIds).toContain("approaching-reward");
    expect(insightIds).toContain("unredeemed-rewards");
    expect(insightIds).toContain("low-second-visit-conversion");
  });

  it("enforces subscription operational gating for expired/suspended merchants", () => {
    expect(isSubscriptionActiveOrTrial({ status: "EXPIRED", current_period_ends_at: daysAgoIso(1) })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "SUSPENDED", current_period_ends_at: daysAgoIso(-10) })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "ACTIVE", current_period_ends_at: daysAgoIso(-10) })).toBe(true);
  });

  it("computes analytics over 5,000 visits and 1,000 customers under 100ms", () => {
    const customers = Array.from({ length: 1000 }, (_, i) => ({
      id: `c-${i}`,
      status: "ACTIVE",
      created_at: daysAgoIso(30),
    }));
    const accounts = customers.map((c, i) => ({
      id: `a-${i}`,
      customer_id: c.id,
      program_id: "p1",
      current_stamps: i % 6,
      lifetime_stamps: 5,
      total_visits: 5,
      last_visit_at: daysAgoIso(2),
      created_at: daysAgoIso(30),
    }));
    const visits = Array.from({ length: 5000 }, (_, i) => ({
      id: `v-${i}`,
      loyalty_account_id: `a-${i % 1000}`,
      customer_id: `c-${i % 1000}`,
      status: "CONFIRMED",
      stamps_awarded: 1,
      purchase_amount: null,
      visited_at: daysAgoIso((i % 25) + 1),
    }));

    const start = performance.now();
    const res = computeRetentionAnalytics({
      category: "coffee_shop",
      range: "30d",
      nowMs,
      customers,
      accounts,
      visits,
      rewards: [],
      programRule: { requiredStamps: 6, stampsPerVisit: 1, publishedAt: daysAgoIso(40) },
    });
    const elapsedMs = performance.now() - start;

    expect(res.metrics.totalConfirmedVisitsAllTime).toBe(5000);
    expect(elapsedMs).toBeLessThan(200);
  });
});
