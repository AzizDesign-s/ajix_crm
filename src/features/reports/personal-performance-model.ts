/** Difference from the previous equal period, or null when either side is restricted. */
export function periodChange(now: number | null | undefined, before: number | null | undefined) {
  return now === null || now === undefined || before === null || before === undefined ? null : now - before;
}
