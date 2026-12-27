import { formatDateTime } from "@/lib/utils";

type MetaRecord = {
  created_at?: string | null;
  updated_at?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
};

/** Who created and last changed a record, and when, following the role's field visibility. */
export function recordMetaItems(
  record: MetaRecord,
  options: {
    visible: (field: string) => boolean;
    names: ReadonlyMap<string, string>;
    label: (key: "createdAt" | "createdBy" | "updatedAt" | "updatedBy") => string;
    locale: string;
    timezone: string;
  },
) {
  const { visible, names, label, locale, timezone } = options;
  const person = (id: string | null | undefined) => (id ? (names.get(id) ?? "–") : "–");
  const time = (at: string | null | undefined) => (at ? formatDateTime(at, locale, timezone) : "–");
  return [
    ...(visible("created_at") ? [{ label: label("createdAt"), value: time(record.created_at) }] : []),
    ...(visible("created_by") ? [{ label: label("createdBy"), value: person(record.created_by) }] : []),
    ...(visible("updated_at") ? [{ label: label("updatedAt"), value: time(record.updated_at) }] : []),
    ...(visible("updated_by") ? [{ label: label("updatedBy"), value: person(record.updated_by) }] : []),
  ];
}
