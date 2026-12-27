/** Personal date, time and number styles. Kept per browser, like the other appearance preferences. */
export const formatOptions = {
  date: ["auto", "dmy", "mdy", "iso"],
  time: ["auto", "h12", "h24"],
  number: ["auto", "comma", "dot", "space"],
} as const;
export type FormatPreferences = { [K in keyof typeof formatOptions]: (typeof formatOptions)[K][number] };
export const defaultFormats: FormatPreferences = { date: "auto", time: "auto", number: "auto" };
export const formatCookie = "ajix-formats";

export function parseFormats(raw: string | null | undefined): FormatPreferences {
  const parts = (raw ?? "").split(".");
  const pick = <K extends keyof FormatPreferences>(key: K, value: string | undefined) =>
    ((formatOptions[key] as readonly string[]).includes(value ?? "") ? value : "auto") as FormatPreferences[K];
  return { date: pick("date", parts[0]), time: pick("time", parts[1]), number: pick("number", parts[2]) };
}
export const serializeFormats = (value: FormatPreferences) => [value.date, value.time, value.number].join(".");

/** A locale carrying the styles, e.g. "en@iso.h24.dot", so client components can hand both to the formatters. */
export function styledLocale(locale: string, formats: FormatPreferences) {
  const plain = plainLocale(locale);
  const raw = serializeFormats(formats);
  return raw === serializeFormats(defaultFormats) ? plain : plain + "@" + raw;
}
export const plainLocale = (locale: string) => locale.split("@")[0]!;

/** What the workspace chose. The older date setting only counts when someone moved it away from its default. */
export function workspaceFormats(settings: Record<string, unknown> | null | undefined): FormatPreferences {
  const older = { "MM/dd/yyyy": "mdy", "yyyy-MM-dd": "iso" }[String(settings?.date_format)];
  return parseFormats(
    [settings?.display_date ?? older, settings?.display_time, settings?.display_number]
      .map((value) => (typeof value === "string" ? value : "auto"))
      .join("."),
  );
}
/** A personal choice wins; "auto" follows the workspace. */
export const mergeFormats = (personal: FormatPreferences, workspace: FormatPreferences): FormatPreferences => ({
  date: personal.date === "auto" ? workspace.date : personal.date,
  time: personal.time === "auto" ? workspace.time : personal.time,
  number: personal.number === "auto" ? workspace.number : personal.number,
});

let requestFormats: () => FormatPreferences = () => defaultFormats;
/** Server components register a per-request reader; everywhere else the style travels with the locale. */
export function readFormatsFrom(reader: () => FormatPreferences) {
  requestFormats = reader;
}
export function localeFormats(locale: string) {
  const [, raw] = locale.split("@");
  return raw ? parseFormats(raw) : requestFormats();
}

export function dateText(date: Date, style: "dmy" | "mdy" | "iso", timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const { year, month, day } = parts;
  return style === "iso"
    ? `${year}-${month}-${day}`
    : style === "dmy"
      ? `${day}/${month}/${year}`
      : `${month}/${day}/${year}`;
}

const separators = { comma: [",", "."], dot: [".", ","], space: ["\u00a0", "."] } as const;
/** Rewrites only the separators, so digits, currency and sign placement still follow the language. */
export function numberText(format: Intl.NumberFormat, value: number, style: FormatPreferences["number"]) {
  if (style === "auto") return format.format(value);
  const [group, decimal] = separators[style];
  return format
    .formatToParts(value)
    .map((part) => (part.type === "group" ? group : part.type === "decimal" ? decimal : part.value))
    .join("");
}
