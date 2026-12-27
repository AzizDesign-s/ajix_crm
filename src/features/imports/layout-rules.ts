import {
  recordLayoutErrors,
  type LayoutMessages,
  type RecordLayout,
} from "@/features/customization/record-layout-model";
import { englishImportWording, IMPORT_FIELDS, type ImportEntity, type ImportWording } from "@/lib/import";

/** Import columns that end up in a field with another name on the form. */
const FORM_FIELD: Partial<Record<ImportEntity, Record<string, string>>> = {
  lead: { status: "status_id", source: "source_id" },
  contact: { company: "company_id" },
  deal: { company: "company_id", contact_email: "contact_id", pipeline: "pipeline_id", stage: "stage_id" },
};

/**
 * The workspace's form rules for one imported record. Only fields a file can fill in are judged, otherwise a
 * required field that has no import column would reject every row.
 */
export function importLayoutErrors(
  layout: RecordLayout | null,
  entity: ImportEntity,
  record: Record<string, unknown>,
  editable: (field: string) => boolean,
  messages: LayoutMessages,
  label: ImportWording["label"] = englishImportWording.label,
) {
  const labels = new Map(
    IMPORT_FIELDS[entity].map((field) => [FORM_FIELD[entity]?.[field.key] ?? field.key, label(field)]),
  );
  return Object.entries(
    recordLayoutErrors(layout, record, (field) => labels.has(field) && editable(field), messages),
  ).map(([field, message]) => `${labels.get(field)}: ${message}`);
}

type Choice = { id: string; key: string; name: string };
/** The status and source an imported lead gets, the same in the check and in the import. */
export function importedLeadPlace(
  row: Record<string, unknown>,
  statuses: (Choice & { category: string; is_default: boolean })[],
  sources: Choice[],
  fileKind: string,
) {
  const match = (choice: Choice, value: unknown) =>
    [choice.name.toLowerCase(), choice.key].includes(String(value ?? "").toLowerCase());
  const status = statuses.find((item) => item.category !== "converted" && match(item, row.status));
  const source =
    sources.find((item) => match(item, row.source)) ??
    sources.find((item) => item.key === (fileKind === "xlsx" ? "excel_import" : "csv_import"));
  return { status_id: status?.id ?? statuses.find((item) => item.is_default)?.id, source_id: source?.id };
}
