import { analyticsDateRange } from "./analytics-date-range";
export type AnalyticsShareConfiguration = {
  from: string;
  through: string;
  currency: string;
  metrics: readonly string[];
};
export function analyticsSharePath(locale: string, configuration: AnalyticsShareConfiguration, now?: Date) {
  if (locale !== "en" && locale !== "ar") return null;
  const { from, through, currency, metrics } = configuration;
  const parsed = analyticsDateRange({ from, through, currency, metric: [...metrics] }, now);
  return parsed.state === "valid" ? "/" + locale + "/admin/analytics/range?" + parsed.query : null;
}
export function absoluteAnalyticsShareLink(origin: string, path: string) {
  if (!/^\/(en|ar)\/admin\/analytics\/range\?[^#]+$/.test(path)) return null;
  try {
    const source = new URL(origin);
    if (source.origin !== origin || !["http:", "https:"].includes(source.protocol)) return null;
    const destination = new URL(path, source);
    return destination.origin === source.origin ? destination.href : null;
  } catch {
    return null;
  }
}
