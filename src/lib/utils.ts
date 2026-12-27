import { dateText, localeFormats, numberText, plainLocale } from "./format-preferences";
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Our own text sizes, so they are not mistaken for text colours. */
const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["13", "section", "page"] }] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const intlLocale = (locale: string) => (plainLocale(locale) === "ar" ? "ar-AE" : "en-AE");

export function formatCurrency(value: number | string | null | undefined, currency = "AED", locale = "en") {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return "-";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "-";
  try {
    const options = { style: "currency", currency } as const;
    const minorDigits = new Intl.NumberFormat(intlLocale(locale), options).resolvedOptions().maximumFractionDigits ?? 2;
    const format = new Intl.NumberFormat(intlLocale(locale), {
      ...options,
      maximumFractionDigits: minorDigits,
      minimumFractionDigits: n % 1 === 0 ? 0 : minorDigits,
    });
    return numberText(format, n, localeFormats(locale).number);
  } catch {
    return "-";
  }
}

export function formatCompactCurrency(value: number | string | null | undefined, currency = "AED", locale = "en") {
  if (value === null || value === undefined) return "—";
  const n = Number(value);
  const format = new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    notation: "compact",
    // Set explicitly: Node and browsers disagree on the default, which made the page redraw after loading.
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
  // They also disagree on invisible direction marks in Arabic. The surrounding text sets the direction.
  return numberText(format, n, localeFormats(locale).number).replace(/[\u200e\u200f]/g, "");
}

export function formatNumber(value: number | string | null | undefined, locale = "en") {
  if (value === null || value === undefined) return "—";
  return numberText(new Intl.NumberFormat(intlLocale(locale)), Number(value), localeFormats(locale).number);
}

export function formatDate(
  value: string | Date | null | undefined,
  locale = "en",
  timeZone = "Asia/Dubai",
  options?: Intl.DateTimeFormatOptions,
) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value.length === 10 ? `${value}T00:00:00Z` : value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const zone = value.toString().length === 10 ? "UTC" : timeZone;
  const style = localeFormats(locale).date;
  // A caller that asks for specific parts, such as a month heading, keeps them.
  if (!options && style !== "auto") return dateText(date, style, zone);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    ...(options ?? { day: "2-digit", month: "short", year: "numeric" }),
    timeZone: zone,
  }).format(date);
}

export function formatDateTime(value: string | Date | null | undefined, locale = "en", timeZone = "Asia/Dubai") {
  const { date, time } = localeFormats(locale);
  const clock = {
    hour: "2-digit",
    minute: "2-digit",
    ...(time === "h24" ? { hourCycle: "h23" as const } : time === "h12" ? { hour12: true } : {}),
  } as const;
  if (date === "auto" || !value || String(value).length === 10)
    return formatDate(value, locale, timeZone, { day: "2-digit", month: "short", year: "numeric", ...clock });
  const day = formatDate(value, locale, timeZone);
  return day === "—" ? day : day + ", " + formatDate(value, locale, timeZone, clock);
}

export function formatRelative(value: string | Date | null | undefined, locale = "en") {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  const diff = (date.getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, seconds] of units) {
    if (Math.abs(diff) >= seconds) return rtf.format(Math.round(diff / seconds), unit);
  }
  return rtf.format(Math.round(diff), "second");
}

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function initials(name: string | null | undefined) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

/** Returns a WhatsApp click-to-chat URL (manual communication only). */
export function whatsappLink(phone: string | null | undefined, text?: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 7) return null;
  const normalized = digits.startsWith("0") ? `971${digits.slice(1)}` : digits;
  return `https://wa.me/${normalized}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** ISO timestamp for N days before now (used for server-side date windows). */
export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

/** yyyy-MM-dd for today plus N days. */
export function isoDatePlusDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
