export function isSubscriptionActiveOrTrial(sub: {
  status: string;
  trial_ends_at?: string | null;
  current_period_ends_at?: string | null;
} | null): boolean {
  if (!sub) return false;
  const now = Date.now();
  if (sub.status === "ACTIVE") {
    if (!sub.current_period_ends_at) return true;
    return new Date(sub.current_period_ends_at).getTime() > now;
  }
  if (sub.status === "TRIAL") {
    if (!sub.trial_ends_at) return false;
    return new Date(sub.trial_ends_at).getTime() > now;
  }
  return false;
}
