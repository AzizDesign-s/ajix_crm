export function personalConversionRate(total: number | null | undefined, converted: number | null | undefined) {
  if (
    total == null ||
    converted == null ||
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(converted) ||
    total < 0 ||
    converted < 0 ||
    converted > total
  )
    return { kind: "unavailable" } as const;
  if (total === 0) return { kind: "empty" } as const;
  return { kind: "available", rate: converted / total, total, converted } as const;
}

// The same bounded count ratio also applies to due follow-ups.
export const personalFollowupRate = personalConversionRate;
