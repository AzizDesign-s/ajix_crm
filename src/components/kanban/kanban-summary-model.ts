/** Sum only loaded cards with a known value in the requested currency. */
export function loadedCurrencySubtotal(
  items: readonly { value?: number | null; currency?: string }[],
  currency: string,
): number | null {
  let cents = 0n;
  let hasAmount = false;
  for (const item of items) {
    if (item.currency !== currency || item.value == null || !Number.isFinite(item.value)) continue;
    const amount = Math.round(item.value * 100);
    if (!Number.isSafeInteger(amount)) continue;
    cents += BigInt(amount);
    hasAmount = true;
  }
  return hasAmount ? Number(cents) / 100 : null;
}
