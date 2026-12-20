export const subscriptionDeadlineOptions = ["past", "7", "30", "90"] as const;

const deadlineFields = [
  ["active", "current_period_end"],
  ["trialing", "trial_ends_at"],
  ["grace", "grace_ends_at"],
] as const;

export function subscriptionDeadline(value: string | undefined, now: Date) {
  const key = subscriptionDeadlineOptions.find((key) => key === value);
  if (!key) return null;
  const start = now.toISOString();
  const end = key === "past" ? null : new Date(now.getTime() + Number(key) * 86_400_000).toISOString();
  const filter = deadlineFields
    .map(([state, field]) =>
      end
        ? `and(status.eq.${state},${field}.gte.${start},${field}.lt.${end})`
        : `and(status.eq.${state},${field}.lt.${start})`,
    )
    .join(",");
  return { key, filter };
}
