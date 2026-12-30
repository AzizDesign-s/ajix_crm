/** Numbers as people write them in the UAE, stored the way the rest of the CRM stores them: +971501234567. */
export function normalizePhone(value: string) {
  const digits = value.replace(/[\s()\-]/g, "");
  if (/^05\d{8}$/.test(digits)) return "+971" + digits.slice(1);
  if (/^00971\d{8,9}$/.test(digits)) return "+" + digits.slice(2);
  if (/^9715\d{8}$/.test(digits)) return "+" + digits;
  // Excel drops the leading zero of a mobile number.
  if (/^5\d{8}$/.test(digits)) return "+971" + digits;
  if (/^\+971\d{8,9}$/.test(digits)) return digits;
  return value;
}

/**
 * The part of a number that stays the same however it is written: 050 123 4567, +971501234567 and
 * 00971501234567 all give 501234567. Null when the text is not a phone number.
 */
export function phoneSearchDigits(term: string) {
  if (!/^[+0-9 ()./-]+$/.test(term)) return null;
  const digits = term.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length < 5) return null;
  return digits.length > 9 ? digits.slice(-9) : digits;
}
