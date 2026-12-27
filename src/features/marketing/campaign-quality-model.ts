export function campaignQualificationRate(visible: number | null, qualified: number | null) {
  if (
    visible === null ||
    qualified === null ||
    !Number.isSafeInteger(visible) ||
    !Number.isSafeInteger(qualified) ||
    visible < 0 ||
    qualified < 0 ||
    qualified > visible
  )
    return { status: "unavailable" } as const;
  if (visible === 0) return { status: "empty" } as const;
  return { status: "value", fraction: qualified / visible } as const;
}
