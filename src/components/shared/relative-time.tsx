import { formatRelative } from "@/lib/utils";

/**
 * "12 seconds ago" is a moment older by the time the browser takes over from the server. Without the marker below React
 * treats that as an error and rebuilds the whole page section, which loses any click made at that moment.
 */
export function RelativeTime({
  value,
  locale,
  title,
}: {
  value: string | null | undefined;
  locale: string;
  title?: string;
}) {
  return (
    <time dateTime={value ?? undefined} title={title} suppressHydrationWarning>
      {formatRelative(value, locale)}
    </time>
  );
}
