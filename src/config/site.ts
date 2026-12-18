export const siteConfig = {
  name: "AJIX CRM",
  company: "AJIX Technologies",
  website: "https://ajixtech.com",
  defaultCurrency: "AED",
  defaultTimezone: "Asia/Dubai",
  defaultCountry: "AE",
  defaultVatRate: 5,
} as const;

export const locales = ["en", "ar"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const rtlLocales: readonly Locale[] = ["ar"];

export const ORG_COOKIE = "ajix_org";
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

export const CURRENCIES = ["AED", "SAR", "USD", "EUR", "GBP", "INR", "QAR", "KWD", "BHD", "OMR"] as const;
export const TIMEZONES = [
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Qatar",
  "Asia/Kuwait",
  "Asia/Bahrain",
  "Asia/Muscat",
  "Asia/Kolkata",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "UTC",
] as const;

export const LEAD_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const ACTIVITY_TYPES = ["task", "call", "meeting", "follow_up", "reminder", "email", "whatsapp"] as const;
export const ACTIVITY_STATUSES = ["open", "in_progress", "completed", "cancelled"] as const;
export const TAX_CATEGORIES = ["standard", "zero_rated", "exempt", "out_of_scope"] as const;
