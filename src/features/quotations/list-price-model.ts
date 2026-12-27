type PriceLine = { key: string; product_id: string | null; unit_price: string; copiedPriceCurrency?: string };
/** A catalogue price is only usable as it stands when it is in the document's own currency. */
export function cataloguePriceIn(currency: string, item: { price: number; currency: string } | undefined) {
  return item && item.currency === currency ? item.price : null;
}

/** A delayed price lookup must not overwrite a manually edited line or another currency. */
export function canApplyVerifiedListPrice(
  current: PriceLine,
  expected: PriceLine,
  currentCurrency: string,
  quotedCurrency: string,
) {
  return (
    current.key === expected.key &&
    current.product_id !== null &&
    current.product_id === expected.product_id &&
    current.unit_price === expected.unit_price &&
    current.copiedPriceCurrency === expected.copiedPriceCurrency &&
    currentCurrency === quotedCurrency
  );
}
